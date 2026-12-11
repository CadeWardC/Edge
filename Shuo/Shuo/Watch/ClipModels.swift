import Foundation

/// A video in the Watch folder.
struct Clip: Identifiable, Hashable, Sendable {
    /// The file's name in the folder, which is also its name everywhere else (transcripts, watched list).
    let name: String

    var id: String { name }
    var title: String { (name as NSString).deletingPathExtension }
    /// The transcript kept next to the video in the folder, so it travels with it.
    var transcriptName: String { title + ".shuo.json" }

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
    static let currentVersion = 1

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

    var isTranslated: Bool { translatedBy != nil || lines.allSatisfy { $0.en != nil } }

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
