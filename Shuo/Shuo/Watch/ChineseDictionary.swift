import Foundation

/// CC-CEDICT, shortened (Resources/cedict.tsv, built by scripts/build-cedict.py): word look-ups and word splitting
/// for the Watch tab. Loaded once, the first time it is needed (about a second; call `load()` off the main thread).
final class ChineseDictionary: @unchecked Sendable {
    struct Entry: Hashable, Sendable {
        /// Numbered pinyin, one syllable per character: "ni3 hao3"
        let reading: String
        /// A few senses, separated by "; "
        let meaning: String

        /// "nǐhǎo"
        var marked: String { reading.split(separator: " ").map { Pinyin.marked(String($0)) }.joined() }
        /// The first sense only, for a word's line under the subtitle.
        var short: String { String(meaning.split(separator: ";").first ?? Substring(meaning)).trimmingCharacters(in: .whitespaces) }
    }

    static let shared = ChineseDictionary()

    private let lock = NSLock()
    private var loaded = false
    private var entries: [String: [Entry]] = [:]
    /// Traditional form -> simplified form, where they differ.
    private var traditional: [String: String] = [:]
    /// The longest word worth trying when splitting a sentence.
    private var longest = 4

    func load() {
        lock.lock()
        defer { lock.unlock() }
        guard !loaded else { return }
        loaded = true
        guard let url = Bundle.main.url(forResource: "cedict", withExtension: "tsv"),
              let data = try? Data(contentsOf: url) else { return }
        var e = [String: [Entry]](minimumCapacity: 130_000)
        var t = [String: String](minimumCapacity: 80_000)
        var maxLength = 1
        let tab = UInt8(ascii: "\t")
        for line in data.split(separator: UInt8(ascii: "\n")) {
            let parts = line.split(separator: tab, maxSplits: 2, omittingEmptySubsequences: false)
            guard parts.count == 3 else { continue }
            let word = String(decoding: parts[0], as: UTF8.self)
            let reading = String(decoding: parts[1], as: UTF8.self)
            let meaning = String(decoding: parts[2], as: UTF8.self)
            if reading == "=" {
                t[word] = meaning
            } else {
                e[word, default: []].append(Entry(reading: reading, meaning: meaning))
                maxLength = max(maxLength, word.count)
            }
        }
        entries = e
        traditional = t
        longest = min(maxLength, 8)
    }

    /// What a word means, most useful reading first. Traditional characters are looked up as simplified ones.
    func lookup(_ word: String) -> [Entry] {
        load()
        if let found = entries[word] { return found }
        if let simplified = traditional[word], let found = entries[simplified] { return found }
        return []
    }

    func contains(_ word: String) -> Bool {
        load()
        return entries[word] != nil || traditional[word] != nil
    }

    /// The simplified form of a word (itself when it already is, or isn't known).
    func simplified(_ word: String) -> String {
        load()
        return entries[word] != nil ? word : (traditional[word] ?? word)
    }

    /// Cuts a stretch of Chinese into words, longest dictionary word first. Anything that isn't a Chinese character
    /// (punctuation, Latin letters, digits) comes out as its own piece.
    func split(_ text: String) -> [String] {
        load()
        let chars = Array(text)
        var out: [String] = []
        var i = 0
        var other = ""
        while i < chars.count {
            guard Pinyin.isHanzi(chars[i]) else {
                other.append(chars[i])
                i += 1
                continue
            }
            if !other.isEmpty { out.append(other); other = "" }
            var length = 1
            for len in stride(from: min(longest, chars.count - i), through: 2, by: -1) {
                let piece = chars[i..<(i + len)]
                guard piece.allSatisfy(Pinyin.isHanzi) else { continue }
                let word = String(piece)
                if entries[word] != nil || traditional[word] != nil {
                    length = len
                    break
                }
            }
            out.append(String(chars[i..<(i + length)]))
            i += length
        }
        if !other.isEmpty { out.append(other) }
        return out
    }
}
