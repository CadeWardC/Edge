import AVFoundation
import Foundation
import Vision

/// Makes a video's transcript, in this order of preference:
/// 1. a subtitle file next to it (`name.srt`, `name.zh.srt`, `.vtt`; `name.en.srt` adds the English),
/// 2. Chinese subtitles burned into the picture, read with the iPhone's text recognition,
/// 3. the speech itself, cut at pauses and recognized with SenseVoice (or the iPhone's recognizer).
/// Then each line is cut into words with pinyin, and translated by the chat model when there is a key.
enum Transcriber {
    /// A subtitle line before it is cut into words.
    struct Raw: Sendable {
        var start: Double
        var end: Double
        var zh: String
        var en: String?
    }

    typealias Progress = @Sendable (String, Double) -> Void
    /// The lines made so far, so a long video shows subtitles while the rest is still being made.
    typealias Partial = @Sendable (ClipTranscript) -> Void

    /// `subtitles`: subtitle files next to the video that may hold its Chinese, most likely first.
    /// The transcript from subtitle files alone (no video needed), or nil when none of them has Chinese.
    static func fromFiles(subtitles: [URL], english: URL?) -> ClipTranscript? {
        ChineseDictionary.shared.load()
        var raws: [Raw] = []
        for file in subtitles where raws.isEmpty {
            guard let text = readText(file) else { continue }
            raws = parseSubtitles(text).filter { $0.zh.contains(where: Pinyin.isHanzi) }
        }
        guard !raws.isEmpty else { return nil }
        if let english, let text = readText(english) {
            raws = addEnglish(parseSubtitles(text), to: raws)
        }
        return ClipTranscript(source: .subtitleFile, lines: raws.map { line(from: $0, words: nil) })
    }

    static func make(video: URL, subtitles: [URL], english: URL?, progress: @escaping Progress,
                     partial: @escaping Partial = { _ in }) async throws -> ClipTranscript {
        if let found = fromFiles(subtitles: subtitles, english: english) { return found }
        var source = ClipTranscript.Source.onScreen
        let asset = AVURLAsset(url: video)
        var raws = try await OnScreenSubtitles.read(asset, progress: progress) { so in
            partial(ClipTranscript(source: .onScreen, lines: so.map { line(from: $0, words: nil) }))
        } ?? []
        if raws.isEmpty {
            source = .speech
            raws = try await SpokenLines.read(asset, progress: progress) { so in
                partial(ClipTranscript(source: .speech, lines: so.map { line(from: $0, words: nil) }))
            }
        }
        guard !raws.isEmpty else {
            throw AppError("No Mandarin was found in this video: no subtitle file, no Chinese subtitles on screen, and no speech the recognizer understood.")
        }
        if let english, let text = readText(english) {
            raws = addEnglish(parseSubtitles(text), to: raws)
        }
        let lines = raws.map { line(from: $0, words: nil) }
        return ClipTranscript(source: source, lines: lines)
    }

    // MARK: Words and pinyin

    /// A line cut into words with their pinyin. `words` is the chat model's split with a meaning for each word; it is
    /// used when it covers the line's characters exactly, otherwise the dictionary splits the line.
    static func line(from raw: Raw, words: [(String, String)]?) -> ClipLine {
        let pieces: [String]
        var glosses: [String: String] = [:]
        if let words {
            for (w, g) in words where !g.isEmpty { glosses[w] = g }
        }
        let hanzi = String(raw.zh.filter(Pinyin.isHanzi))
        if let words, words.map({ $0.0 }).joined() == hanzi, !hanzi.isEmpty {
            // keep the punctuation of the line between the model's words
            var out: [String] = []
            var queue = words.map { $0.0 }[...]
            var other = ""
            var chars = Array(raw.zh)[...]
            while let c = chars.first {
                if Pinyin.isHanzi(c), let w = queue.first {
                    if !other.isEmpty { out.append(other); other = "" }
                    out.append(w)
                    chars = chars.dropFirst(w.count)
                    queue = queue.dropFirst()
                } else {
                    other.append(c)
                    chars = chars.dropFirst()
                }
            }
            if !other.isEmpty { out.append(other) }
            pieces = out
        } else {
            pieces = ChineseDictionary.shared.split(raw.zh)
        }
        let syllables = Pinyin.syllables(words: pieces.map { (zh: $0, py: nil) })
        var tokens: [ClipToken] = []
        for (piece, sylls) in zip(pieces, syllables) {
            let isWord = piece.contains(where: Pinyin.isHanzi)
            var py = isWord ? Pinyin.written(sylls) : ""
            if isWord, sylls.count < piece.filter(Pinyin.isHanzi).count,
               let entry = ChineseDictionary.shared.lookup(piece).first {
                py = entry.marked
            }
            tokens.append(ClipToken(zh: piece, py: py, gloss: isWord ? glosses[piece] : nil))
        }
        return ClipLine(start: raw.start, end: raw.end, zh: raw.zh, en: raw.en, tokens: tokens)
    }

    // MARK: Translation

    /// Adds an English translation to every line, and the chat model's word split with each word's meaning in that
    /// line. Lines go in batches; a batch that fails keeps its lines as they were.
    static func translate(_ transcript: ClipTranscript, provider: Provider, progress: @escaping Progress,
                          partial: @escaping Partial = { _ in }) async throws -> ClipTranscript {
        var out = transcript
        let batch = 20
        var firstError: Error?
        var translatedAny = false
        for from in stride(from: 0, to: out.lines.count, by: batch) {
            try Task.checkCancellation()
            progress("Translating with \(provider.title)", Double(from) / Double(max(1, out.lines.count)))
            let slice = Array(out.lines[from..<min(from + batch, out.lines.count)])
            do {
                let results = try await translateBatch(slice, provider: provider)
                for (i, result) in results.enumerated() where i < slice.count {
                    let old = slice[i]
                    var raw = Raw(start: old.start, end: old.end, zh: old.zh, en: old.en)
                    if raw.en == nil || raw.en?.isEmpty == true { raw.en = result.en }
                    out.lines[from + i] = line(from: raw, words: result.words)
                }
                translatedAny = true
                partial(out)
            } catch {
                if firstError == nil { firstError = error }
                if !translatedAny, from == 0 { throw error }   // a bad key or empty balance: stop at once
            }
        }
        if translatedAny { out.translatedBy = provider.title }
        if !translatedAny, let firstError { throw firstError }
        return out
    }

    private struct Translated {
        let en: String?
        let words: [(String, String)]?
    }

    private static func translateBatch(_ lines: [ClipLine], provider: Provider) async throws -> [Translated] {
        let system = """
        You help an English speaker who is learning Mandarin understand the subtitle lines of a video. The lines are \
        in order; they may come from a speech recognizer, so a line can be slightly wrong: translate what it most \
        likely means. Reply with JSON only, in this shape:
        {"lines":[{"en":"natural English translation","words":[["词","meaning here"],["词","meaning here"]]}]}
        Give one entry per input line, in the same order. In "words", cut the line's Chinese into the words a learner \
        would look up in a dictionary: copy its Chinese characters exactly, in order, each character exactly once, and \
        leave out punctuation, Latin letters and digits. Give each word a short English meaning (1 to 4 words) that \
        fits this line; for particles say what they do, e.g. "(question)" or "(completed action)".
        """
        let user = lines.enumerated().map { "\($0.offset + 1). \($0.element.zh)" }.joined(separator: "\n")
        let raw = try await ChatClient(provider: provider).complete(
            [.init(role: "system", content: system), .init(role: "user", content: user)],
            model: provider.model, json: true, temperature: 0.2, maxTokens: 4_000)
        struct Reply: Decodable {
            struct Line: Decodable {
                let en: String?
                let words: [[String]]?
            }
            let lines: [Line]
        }
        guard let data = jsonObject(in: raw).data(using: .utf8),
              let reply = try? JSONDecoder().decode(Reply.self, from: data) else {
            throw AppError("\(provider.title) didn't send back translations Shuō could read. Try again.")
        }
        return reply.lines.map { line in
            let words = line.words?.compactMap { pair -> (String, String)? in
                guard let w = pair.first, !w.isEmpty else { return nil }
                return (w, pair.count > 1 ? pair[1] : "")
            }
            return Translated(en: line.en?.trimmingCharacters(in: .whitespacesAndNewlines), words: words)
        }
    }

    /// The JSON object in a reply, even if the model wrapped it in a code block.
    private static func jsonObject(in text: String) -> String {
        guard let a = text.firstIndex(of: "{"), let b = text.lastIndex(of: "}"), a < b else { return text }
        return String(text[a...b])
    }

    // MARK: Subtitle files

    static func readText(_ url: URL) -> String? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        if let s = String(data: data, encoding: .utf8) { return s }
        if let s = String(data: data, encoding: .utf16) { return s }
        // GB18030, common for Chinese subtitle files
        let gb = CFStringConvertEncodingToNSStringEncoding(CFStringEncoding(CFStringEncodings.GB_18030_2000.rawValue))
        return String(data: data, encoding: String.Encoding(rawValue: gb))
    }

    /// SRT or WebVTT cues. A cue with a Chinese and an English line (bilingual subtitles) keeps both; a pinyin line
    /// between them (Chinese / pinyin / English) is left out, since the app gives every word its own pinyin.
    /// Read line by line, so it doesn't matter whether cues are separated by empty lines, lines of spaces, or
    /// nothing at all: every timing line ("00:00:01,000 --> 00:00:02,500") starts a new cue.
    static func parseSubtitles(_ text: String) -> [Raw] {
        let normalized = text.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
        var out: [Raw] = []
        var cue: (start: Double, end: Double)?
        var zh: [String] = []
        var other: [String] = []

        func close() {
            defer { cue = nil; zh = []; other = [] }
            guard let cue else { return }
            // Chinese / pinyin / English: with two lines after the Chinese, the first is the pinyin; with one, it
            // is pinyin if it has tone marks
            var en = other
            if !zh.isEmpty {
                if other.count >= 2 {
                    en = Array(other.dropFirst())
                } else if let only = other.first, isPinyin(only) {
                    en = []
                }
            }
            out.append(Raw(start: cue.start, end: cue.end, zh: zh.joined(separator: " "),
                           en: en.isEmpty ? nil : en.joined(separator: " ")))
        }

        for raw in normalized.split(separator: "\n", omittingEmptySubsequences: false) {
            let line = raw.trimmingCharacters(in: .whitespaces.union(CharacterSet(charactersIn: "\u{FEFF}\u{3000}")))
            if line.contains("-->") {
                close()
                let times = line.components(separatedBy: "-->")
                if times.count == 2, let start = time(times[0]), let end = time(times[1]) { cue = (start, end) }
                continue
            }
            // empty lines, and the cue numbers that come before the next timing line
            guard cue != nil, !line.isEmpty, !line.allSatisfy(\.isNumber) else { continue }
            let clean = line
                .replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
                .replacingOccurrences(of: "\\{[^}]*\\}", with: "", options: .regularExpression)
                .trimmingCharacters(in: .whitespaces)
            guard !clean.isEmpty else { continue }
            if clean.contains(where: Pinyin.isHanzi) { zh.append(clean) } else { other.append(clean) }
        }
        close()
        return out.sorted { $0.start < $1.start }
    }

    private static let toneMarks = Set("āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ")

    /// A line of pinyin: it has tone marks.
    static func isPinyin(_ line: String) -> Bool {
        line.contains { toneMarks.contains(Character($0.lowercased())) }
    }

    /// "00:01:02,345", "01:02.345" or "62.3" -> seconds.
    private static func time(_ s: String) -> Double? {
        guard let first = s.trimmingCharacters(in: .whitespaces).split(separator: " ").first else { return nil }
        let parts = first.replacingOccurrences(of: ",", with: ".").split(separator: ":")
        var total = 0.0
        for p in parts {
            guard let v = Double(p) else { return nil }
            total = total * 60 + v
        }
        return total
    }

    /// Puts each English cue on the Chinese line it overlaps most.
    private static func addEnglish(_ english: [Raw], to lines: [Raw]) -> [Raw] {
        var out = lines
        for i in out.indices where out[i].en == nil {
            let a = out[i].start, b = out[i].end
            let overlapping = english.filter { min(b, $0.end) - max(a, $0.start) > 0.2 }
            let text = overlapping.compactMap { $0.en ?? ($0.zh.isEmpty ? nil : $0.zh) }.joined(separator: " ")
            if !text.isEmpty { out[i].en = text }
        }
        return out
    }
}

// MARK: - Subtitles in the picture

/// Reads Chinese subtitles burned into the video: a few frames first to see whether there are any, then two frames a
/// second across the whole video. Frames showing the same text become one line.
enum OnScreenSubtitles {
    static let step = 0.5

    static func read(_ asset: AVURLAsset, progress: @escaping Transcriber.Progress,
                     partial: @escaping ([Transcriber.Raw]) -> Void) async throws -> [Transcriber.Raw]? {
        let videoTracks = try await asset.loadTracks(withMediaType: .video)
        guard !videoTracks.isEmpty else { return nil }
        let duration = try await asset.load(.duration).seconds
        guard duration.isFinite, duration > 1 else { return nil }
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 1280, height: 1280)
        let tolerance = CMTime(seconds: 0.1, preferredTimescale: 600)
        generator.requestedTimeToleranceBefore = tolerance
        generator.requestedTimeToleranceAfter = tolerance

        // a quick look: are there Chinese subtitles at all?
        progress("Looking for subtitles in the picture", 0)
        let probes = (1...8).map { duration * Double($0) / 9 }
        var found = 0
        for t in probes {
            try Task.checkCancellation()
            if let seen = try? await readFrame(at: t, generator), !seen.isEmpty { found += 1 }
        }
        guard found >= 3 else { return nil }

        var samples: [(Double, String)] = []
        var t = 0.0
        while t < duration {
            try Task.checkCancellation()
            let seen = (try? await readFrame(at: t, generator)) ?? ""
            samples.append((t, seen))
            progress("Reading the subtitles in the picture", t / duration)
            // every 20 seconds of video, hand over what is done (the last line may still be on screen)
            if samples.count % 40 == 0 { partial(Array(group(samples, duration: duration).dropLast())) }
            t += step
        }
        return group(samples, duration: duration)
    }

    private static func readFrame(at seconds: Double, _ generator: AVAssetImageGenerator) async throws -> String {
        let (image, _) = try await generator.image(at: CMTime(seconds: seconds, preferredTimescale: 600))
        return try recognize(image)
    }

    /// Chinese text in the lower part of a frame, top line first.
    static func recognize(_ image: CGImage) throws -> String {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US"]
        request.usesLanguageCorrection = false
        // normalized, origin at the bottom left: the lower 40% of the picture
        request.regionOfInterest = CGRect(x: 0.03, y: 0.0, width: 0.94, height: 0.4)
        try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
        let observations = (request.results ?? []).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
        let lines = observations.compactMap { $0.topCandidates(1).first }
            .filter { $0.confidence >= 0.3 }
            .map { clean($0.string) }
            .filter { $0.filter(Pinyin.isHanzi).count >= 2 }
        return lines.joined(separator: " ")
    }

    private static let keep = Set("，。？！、：；“”‘’…—《》（）0123456789 ")

    private static func clean(_ s: String) -> String {
        String(s.filter { Pinyin.isHanzi($0) || keep.contains($0) || ($0.isLetter && $0.isASCII) })
            .trimmingCharacters(in: .whitespaces)
    }

    /// Runs of frames with the same text become lines. Text that is on screen most of the time (a channel name or
    /// logo) is left out.
    private static func group(_ samples: [(Double, String)], duration: Double) -> [Transcriber.Raw] {
        var counts: [String: Int] = [:]
        for (_, text) in samples where !text.isEmpty { counts[text, default: 0] += 1 }
        let banner = Set(counts.filter { Double($0.value) > Double(samples.count) * 0.35 }.map(\.key))

        var out: [Transcriber.Raw] = []
        var start = 0.0
        var end = 0.0
        var texts: [String] = []
        func close() {
            defer { texts = [] }
            guard !texts.isEmpty, end - start <= 20 else { return }
            // the version of the text seen most often (single frames are often misread)
            var tally: [String: Int] = [:]
            for t in texts { tally[t, default: 0] += 1 }
            guard let best = tally.max(by: { $0.value < $1.value || ($0.value == $1.value && $0.key.count < $1.key.count) })?.key
            else { return }
            out.append(Transcriber.Raw(start: start, end: min(end, duration), zh: best, en: nil))
        }
        for (t, text) in samples {
            guard !text.isEmpty, !banner.contains(text) else {
                close()
                continue
            }
            if let last = texts.last, similar(last, text) {
                end = t + step
                texts.append(text)
            } else {
                close()
                start = t
                end = t + step
                texts = [text]
            }
        }
        close()
        return out
    }

    /// Whether two readings are of the same subtitle (text recognition misreads a character now and then).
    static func similar(_ a: String, _ b: String) -> Bool {
        if a == b { return true }
        let x = Array(a.filter(Pinyin.isHanzi)), y = Array(b.filter(Pinyin.isHanzi))
        guard !x.isEmpty, !y.isEmpty else { return false }
        var previous = Array(0...y.count)
        for i in 1...x.count {
            var row = [i] + Array(repeating: 0, count: y.count)
            for j in 1...y.count {
                row[j] = min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (x[i - 1] == y[j - 1] ? 0 : 1))
            }
            previous = row
        }
        let distance = Double(previous[y.count])
        return 1 - distance / Double(max(x.count, y.count)) >= 0.6
    }
}

// MARK: - Speech

/// Recognizes the speech of a video: the sound is cut at pauses into lines of up to 12 seconds, and each line is
/// recognized on its own.
enum SpokenLines {
    static let rate = 16_000.0

    static func read(_ asset: AVURLAsset, progress: @escaping Transcriber.Progress,
                     partial: @escaping ([Transcriber.Raw]) -> Void) async throws -> [Transcriber.Raw] {
        progress("Getting the sound", 0)
        let samples = try await audio(asset)
        let spans = segments(samples)
        var out: [Transcriber.Raw] = []
        for (n, span) in spans.enumerated() {
            try Task.checkCancellation()
            progress("Recognizing speech", Double(n) / Double(max(1, spans.count)))
            let piece = Array(samples[span.0..<span.1])
            let text = (try? await SpeechEngines.shared.transcribe(piece, sampleRate: rate)) ?? ""
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard trimmed.filter(Pinyin.isHanzi).count >= 1 else { continue }
            out.append(Transcriber.Raw(start: Double(span.0) / rate, end: Double(span.1) / rate, zh: trimmed, en: nil))
            if out.count % 5 == 0 { partial(out) }
        }
        return out
    }

    /// The video's sound as 16 kHz mono samples.
    static func audio(_ asset: AVURLAsset) async throws -> [Float] {
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else {
            throw AppError("This video has no sound to recognize, and no Chinese subtitles were found in it.")
        }
        let reader = try AVAssetReader(asset: asset)
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: rate,
            AVNumberOfChannelsKey: 1,
            AVLinearPCMBitDepthKey: 32,
            AVLinearPCMIsFloatKey: true,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
        ]
        let output = AVAssetReaderTrackOutput(track: track, outputSettings: settings)
        output.alwaysCopiesSampleData = false
        reader.add(output)
        guard reader.startReading() else {
            throw reader.error ?? AppError("The video's sound couldn't be read.")
        }
        var samples: [Float] = []
        while let buffer = output.copyNextSampleBuffer() {
            try Task.checkCancellation()
            guard let block = CMSampleBufferGetDataBuffer(buffer) else { continue }
            let length = CMBlockBufferGetDataLength(block)
            guard length >= 4 else { continue }
            let count = length / 4
            var chunk = [Float](repeating: 0, count: count)
            let status = chunk.withUnsafeMutableBytes { bytes in
                CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: count * 4, destination: bytes.baseAddress!)
            }
            if status == kCMBlockBufferNoErr { samples.append(contentsOf: chunk) }
        }
        if reader.status == .failed {
            throw reader.error ?? AppError("The video's sound couldn't be read.")
        }
        return samples
    }

    /// Stretches of speech as sample ranges: louder than the quiet parts of the video, joined across short pauses,
    /// split when longer than 12 seconds.
    static func segments(_ x: [Float]) -> [(Int, Int)] {
        let frame = Int(rate * 0.03)
        guard x.count > frame * 10 else { return x.isEmpty ? [] : [(0, x.count)] }
        var level: [Float] = []
        level.reserveCapacity(x.count / frame)
        var i = 0
        while i + frame <= x.count {
            var sum: Float = 0
            for k in i..<(i + frame) { sum += x[k] * x[k] }
            level.append(10 * log10(sum / Float(frame) + 1e-10))
            i += frame
        }
        let sorted = level.sorted()
        let quiet = sorted[Int(Double(sorted.count) * 0.15)]
        let loud = sorted[min(sorted.count - 1, Int(Double(sorted.count) * 0.95))]
        let threshold = quiet + max(6, (loud - quiet) * 0.35)

        var runs: [(Int, Int)] = []
        var start: Int?
        for (f, db) in level.enumerated() {
            if db > threshold {
                if start == nil { start = f }
            } else if let s = start {
                runs.append((s, f))
                start = nil
            }
        }
        if let s = start { runs.append((s, level.count)) }

        // join across pauses shorter than 0.4 s, then drop blips shorter than 0.3 s
        var joined: [(Int, Int)] = []
        for run in runs {
            if let last = joined.last, run.0 - last.1 < 13 {
                joined[joined.count - 1].1 = run.1
            } else {
                joined.append(run)
            }
        }
        joined = joined.filter { $0.1 - $0.0 >= 10 }

        // split long stretches at their quietest moment
        let longest = 400   // 12 s of 30 ms frames
        func cut(_ run: (Int, Int)) -> [(Int, Int)] {
            let length = run.1 - run.0
            guard length > longest else { return [run] }
            let from = run.0 + length / 4, to = run.1 - length / 4
            var best = from
            for f in from..<to where level[f] < level[best] { best = f }
            return cut((run.0, best)) + cut((best, run.1))
        }
        let pad = 7   // about 0.2 s either side
        return joined.flatMap(cut).map { run in
            (max(0, (run.0 - pad) * frame), min(x.count, (run.1 + pad) * frame))
        }
    }
}
