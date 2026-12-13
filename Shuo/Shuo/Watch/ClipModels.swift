import Foundation

/// A video in the Watch folder, or in a folder inside it (any depth up to four).
struct Clip: Identifiable, Hashable, Sendable {
    /// The file's path inside the chosen folder ("P01_1 小葵/cab711d3-full.mp4"), which is also its name everywhere
    /// else (transcripts, watched list).
    let name: String

    var id: String { name }
    /// The path without the extension: other files of the same video start with it.
    var base: String { (name as NSString).deletingPathExtension }
    /// The folder the video is in, inside the chosen folder ("" when it is at the top).
    var folder: String { (name as NSString).deletingLastPathComponent }
    /// What to call it: the folder's name when each video has a folder of its own (its file name is often just an
    /// id), otherwise the file name.
    var title: String {
        folder.isEmpty ? (base as NSString).lastPathComponent : (folder as NSString).lastPathComponent
    }
    /// The file name without its extension, shown under the title when the folder gives the title.
    var fileTitle: String { (base as NSString).lastPathComponent }
    /// The transcript kept next to the video, so it travels with it.
    var transcriptName: String { base + ".shuo.json" }

    static let videoExtensions: Set<String> = ["mp4", "m4v", "mov"]
}

/// One word (or a run of punctuation) of a subtitle line.
struct ClipToken: Codable, Hashable, Sendable {
    /// As it appears in the line.
    var zh: String
    /// Written pinyin ("" when there is none).
    var py: String
    /// Its meaning in this line, from the chat model (nil when the line wasn't translated).
    var gloss: String?

    /// Something to tap: it has Chinese characters.
    var isWord: Bool { zh.contains(where: Pinyin.isHanzi) }
}

/// One subtitle line, timed to the video.
struct ClipLine: Codable, Hashable, Identifiable, Sendable {
    var start: Double
    var end: Double
    var zh: String
    var en: String?
    var tokens: [ClipToken]

    var id: Double { start }
}

/// Everything the Watch tab shows over a video. Saved on the phone and as `<video name>.shuo.json` next to the video.
struct ClipTranscript: Codable, Sendable {
    /// 2: subtitle files read line by line (version 1 could join every cue after the first into it).
    static let currentVersion = 2

    enum Source: String, Codable, Sendable {
        case subtitleFile, onScreen, speech

        var title: String {
            switch self {
            case .subtitleFile: return "subtitle file"
            case .onScreen: return "on-screen subtitles"
            case .speech: return "speech recognition"
            }
        }
    }

    var version = ClipTranscript.currentVersion
    var source: Source
    var lines: [ClipLine]
    /// The chat model that translated the lines, if any.
    var translatedBy: String?
    var made = Date()

    /// Whether the chat model has been through it (each word's meaning in its line). English from a subtitle file
    /// is kept; the model then only adds the word meanings and any missing lines.
    var isTranslated: Bool { translatedBy != nil }

    /// The line on screen at `time` (a line stays up through short gaps after it).
    func line(at time: Double) -> ClipLine? {
        guard let i = lines.lastIndex(where: { $0.start <= time + 0.05 }) else { return nil }
        let line = lines[i]
        let next = i + 1 < lines.count ? lines[i + 1].start : .infinity
        return time < max(line.end, min(line.end + 0.6, next)) ? line : nil
    }

    func index(at time: Double) -> Int? {
        lines.lastIndex(where: { $0.start <= time + 0.05 })
    }

    /// The same subtitles with long lines cut at commas and full stops into pieces of about `maxChars` characters,
    /// each shown for its share of the line's time.
    func shortened(maxChars: Int = 12) -> ClipTranscript {
        var out = self
        out.lines = lines.flatMap { $0.pieces(maxChars: maxChars) }
        return out
    }
}

extension ClipLine {
    private static let breaks = Set("，。？！；：、,.?!;:…—")

    /// This line cut into shorter pieces at its punctuation (itself when it is short, or has nowhere to cut).
    func pieces(maxChars: Int) -> [ClipLine] {
        let count = { (tokens: [ClipToken]) in tokens.reduce(0) { $0 + $1.zh.filter(Pinyin.isHanzi).count } }
        let total = count(tokens)
        guard total > maxChars else { return [self] }

        // clauses: runs of words ending at a punctuation mark
        var clauses: [[ClipToken]] = [[]]
        for token in tokens {
            clauses[clauses.count - 1].append(token)
            if !token.isWord, token.zh.contains(where: { Self.breaks.contains($0) }) { clauses.append([]) }
        }
        clauses = clauses.filter { !$0.isEmpty }
        // punctuation alone (e.g. a closing quote) joins the clause before it
        var merged: [[ClipToken]] = []
        for clause in clauses {
            if count(clause) == 0, !merged.isEmpty { merged[merged.count - 1] += clause } else { merged.append(clause) }
        }
        // a clause still too long is cut between words, into pieces that fit
        var fitted: [[ClipToken]] = []
        for clause in merged {
            guard count(clause) > maxChars else { fitted.append(clause); continue }
            var piece: [ClipToken] = []
            for token in clause {
                if !piece.isEmpty, token.isWord, count(piece) + count([token]) > maxChars {
                    fitted.append(piece)
                    piece = []
                }
                piece.append(token)
            }
            if !piece.isEmpty { fitted.append(piece) }
        }
        // put clauses together while they fit
        var groups: [[ClipToken]] = []
        for clause in fitted {
            if let last = groups.last, count(last) + count(clause) <= maxChars {
                groups[groups.count - 1] += clause
            } else {
                groups.append(clause)
            }
        }
        guard groups.count > 1 else { return [self] }

        // the English, cut the same way when it has as many clauses; otherwise the whole of it under each piece
        var english: [String?] = Array(repeating: en, count: groups.count)
        if let en {
            let parts = en.replacingOccurrences(of: "([,.;?!—])\\s+", with: "$1\u{1}", options: .regularExpression)
                .split(separator: "\u{1}").map { $0.trimmingCharacters(in: .whitespaces) }
            if parts.count == groups.count { english = parts }
        }

        var out: [ClipLine] = []
        var at = start
        let length = max(0.1, end - start)
        for (i, group) in groups.enumerated() {
            let share = length * Double(max(1, count(group))) / Double(total)
            let pieceEnd = i == groups.count - 1 ? end : at + share
            out.append(ClipLine(start: at, end: pieceEnd, zh: group.map(\.zh).joined(), en: english[i], tokens: group))
            at = pieceEnd
        }
        return out
    }
}

/// A word saved from a video. It joins the review schedule like a word from the sheets.
struct SavedWord: Codable, Identifiable, Hashable, Sendable {
    var zh: String
    var pinyin: String
    var meaning: String
    /// The line it was saved from, and that line in English.
    var line: String?
    var lineEn: String?
    var clip: String?
    var saved = Date()

    var id: String { zh }
    var word: Word { Word(zh: zh, pinyin: pinyin, en: meaning, isVerb: false) }
}

/// Words saved while watching (Application Support/watch-words.json).
@MainActor
final class SavedWords: ObservableObject {
    static let shared = SavedWords()

    @Published private(set) var all: [SavedWord] = []

    private static var fileURL: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("watch-words.json")
    }

    private init() {
        if let data = try? Data(contentsOf: Self.fileURL),
           let saved = try? JSONDecoder().decode([SavedWord].self, from: data) {
            all = saved
        }
    }

    func contains(_ zh: String) -> Bool { all.contains { $0.zh == zh } }
    func word(_ zh: String) -> SavedWord? { all.first { $0.zh == zh } }

    func save(_ word: SavedWord) {
        guard !contains(word.zh) else { return }
        all.insert(word, at: 0)
        write()
        Learner.shared.meet([word.word])
    }

    func remove(_ zh: String) {
        all.removeAll { $0.zh == zh }
        write()
    }

    private func write() {
        let url = Self.fileURL
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(all) { try? data.write(to: url, options: .atomic) }
    }
}
