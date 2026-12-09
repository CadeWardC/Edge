import Foundation

/// One line of a vocab sheet.
struct Word: Identifiable, Hashable {
    let zh: String
    let pinyin: String
    let en: String
    let isVerb: Bool

    var id: String { zh }
    /// Its name in the review schedule.
    var key: String { "w:" + zh }
}

/// A vocab sheet: a handful of verbs and a few nouns that go with them.
struct Sheet: Identifiable {
    /// 0 for the first sheet.
    let id: Int
    let verbs: [Word]
    let nouns: [Word]
    /// Every sentence pattern reached by the end of this sheet, for the optional sentence practice.
    let patterns: [Lexicon.Pattern]

    var number: Int { id + 1 }
    var words: [Word] { verbs + nouns }
}

/// The whole word list cut into sheets, most common verbs first.
struct Sheets {
    static let verbsPerSheet = 8
    static let nounsPerSheet = 5
    static let shared = Sheets(Lexicon.shared)

    let all: [Sheet]
    let byZh: [String: Word]

    init(_ lex: Lexicon) {
        let verbByZh = Dictionary(lex.verbs.map { ($0.zh, $0) }, uniquingKeysWith: { a, _ in a })
        let patternByID = Dictionary(lex.patterns.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var sheets: [Sheet] = []
        var words: [String: Word] = [:]
        var usedNouns: Set<String> = []
        var patterns: [Lexicon.Pattern] = patternByID["svo"].map { [$0] } ?? []
        var verbs: [Lexicon.Verb] = []

        func close() {
            guard !verbs.isEmpty else { return }
            let verbWords = verbs.map { verb -> Word in
                let reading = verb.uses.first?.py[verb.zh]
                return Word(zh: verb.zh, pinyin: Self.pinyin(verb.zh, reading), en: verb.gloss, isVerb: true)
            }
            var nounWords: [Word] = []
            // one noun from each verb in turn, so the nouns belong to the verbs on the sheet
            var round = 0
            while nounWords.count < Self.nounsPerSheet, round < 6 {
                for verb in verbs where nounWords.count < Self.nounsPerSheet {
                    let keys = verb.uses.flatMap { $0.objects.map { $0.key } }
                    guard let key = keys.first(where: { !usedNouns.contains($0) && lex.nouns[$0] != nil && verbByZh[$0] == nil }),
                          let noun = lex.nouns[key] else { continue }
                    usedNouns.insert(key)
                    nounWords.append(Word(zh: key, pinyin: Self.pinyin(key, nil), en: noun.gloss, isVerb: false))
                }
                round += 1
            }
            let sheet = Sheet(id: sheets.count, verbs: verbWords, nouns: nounWords, patterns: patterns)
            for word in sheet.words where words[word.zh] == nil { words[word.zh] = word }
            sheets.append(sheet)
            verbs = []
        }

        for entry in lex.track {
            let name = String(entry.dropFirst(2))
            if entry.hasPrefix("v:"), let verb = verbByZh[name] {
                if verbs.count == Self.verbsPerSheet { close() }
                verbs.append(verb)
            } else if let pattern = patternByID[name], !patterns.contains(where: { $0.id == pattern.id }) {
                patterns.append(pattern)
            }
        }
        close()
        all = sheets
        byZh = words
    }

    private static func pinyin(_ zh: String, _ reading: String?) -> String {
        Pinyin.syllables(words: [(zh: zh, py: reading)]).map { Pinyin.written($0) }.joined(separator: " ")
    }

    /// Wrong answers for a question about `word`: the same kind of word, from its own sheet first.
    func others(than word: Word, near sheet: Int?, count: Int = 3) -> [Word] {
        var pool: [Word] = []
        if let sheet, all.indices.contains(sheet) { pool = all[sheet].words.shuffled() }
        pool += all.flatMap { $0.words }.shuffled()
        var out: [Word] = []
        for other in pool where other.isVerb == word.isVerb && other.zh != word.zh && other.en != word.en
            && !out.contains(where: { $0.zh == other.zh || $0.en == other.en }) {
            out.append(other)
            if out.count == count { break }
        }
        return out
    }

    func sheet(of word: Word) -> Int? {
        all.first { $0.words.contains(word) }?.id
    }
}
