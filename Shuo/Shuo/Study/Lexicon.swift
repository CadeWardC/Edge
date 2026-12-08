import Foundation

/// Everything Shuō teaches, read from Resources/lexicon.json (built by scripts/build-lexicon.py from scripts/lexicon.txt).
struct Lexicon: Decodable {
    struct Subject: Decodable {
        let zh: [String]
        let key: String
        let en: String
        let obj: String
        /// 0 "I", 1 "he/she", 2 "you/we/they": which English verb form goes with it.
        let agr: Int
        let pron: String
        let poss: String
        let plural: Bool
    }

    struct Person: Decodable {
        let zh: [String]
        let key: String
        let en: String
    }

    struct Timed: Decodable {
        let kind: String
        let zh: [String]
        let en: String
    }

    struct Place: Decodable {
        let zh: [String]
        let key: String
        let at: String
        let to: String
    }

    struct Adverb: Decodable {
        let zh: String
        let very: String
        let more: String
    }

    struct Clause: Decodable {
        let zh: [String]
        let en: String
    }

    struct Number: Decodable {
        let zh: String
        let en: String
    }

    struct Noun: Decodable {
        let gloss: String
        let mw: String
    }

    struct Object: Decodable {
        let key: String
        let en: String
        let zh: [String]
        let mw: String
        let plural: String
    }

    /// The English of a use in every shape a pattern can ask for. pres, neg and q are [I, he/she, you/we/they].
    struct Forms: Decodable {
        let base: String
        let past: String
        let pp: String
        let ing: String
        let pres: [String]
        let neg: [String]
        let q: [String]
    }

    /// One thing a verb can mean, with the words that go with it.
    struct Use: Decodable, Identifiable {
        let id: String
        let verb: String
        let head: String
        let comps: [String]
        let rest: [String]
        let flags: [String]
        let objects: [Object]
        let places: [String]
        let adverbs: [String]
        let dur: String
        let ben: String
        let need: String
        let day: Int
        let gloss: String
        let f: Forms
        /// How each of its words is read where it stands (假 is jià in 放假).
        let py: [String: String]

        /// The verb as it is written in a sentence: 吃, 吃完, 拿出来.
        var surface: String { head + comps.joined() }
        func has(_ flag: String) -> Bool { flags.contains(flag) }
        /// The whole phrase with its slots shown: 给…打电话.
        var phrase: String {
            surface + rest.map { $0.hasPrefix("{") ? "…" : $0 }.joined()
        }
    }

    struct Verb: Decodable, Identifiable {
        let zh: String
        let gloss: String
        let uses: [Use]
        var id: String { zh }
    }

    struct Pattern: Decodable, Identifiable {
        let id: String
        let title: String
        let zh: [String]
        let en: String
        let need: [String]
        let not: [String]
        let opts: [String: String]
        let note: String
    }

    struct ToneWord: Decodable, Hashable {
        let zh: String
        let en: String
    }

    let subjects: [Subject]
    let people: [Person]
    let times: [Timed]
    let places: [Place]
    let companions: [Person]
    let durations: [Timed]
    let adverbs: [Adverb]
    let reasons: [Clause]
    let conditions: [Clause]
    let counts: [Clause]
    let numbers: [Number]
    let nouns: [String: Noun]
    let verbs: [Verb]
    let patterns: [Pattern]
    /// The teaching order: "v:吃" for a verb, "p:neg" for a pattern.
    let track: [String]
    let comps: [String: String]
    let glosses: [String: String]
    let toneWords: [ToneWord]

    static let shared: Lexicon = {
        guard let url = Bundle.main.url(forResource: "lexicon", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let lexicon = try? JSONDecoder().decode(Lexicon.self, from: data) else {
            return Lexicon(subjects: [], people: [], times: [], places: [], companions: [], durations: [], adverbs: [],
                           reasons: [], conditions: [], counts: [], numbers: [], nouns: [:], verbs: [], patterns: [],
                           track: [], comps: [:], glosses: [:], toneWords: [])
        }
        return lexicon
    }()
}
