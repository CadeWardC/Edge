import Foundation

/// One word of a generated sentence.
struct Token: Hashable {
    var zh: String
    var gloss: String
    /// Its reading where it stands, when the dictionary alone would get it wrong.
    var py: String?
    var isVerb = false
    var isPunct = false
}

/// A sentence the app has put together: one use of a verb said in one pattern.
struct Sentence: Identifiable, Hashable {
    let id = UUID()
    let tokens: [Token]
    let en: String
    let patternID: String
    let useID: String
    /// The verb of the use, for "which meaning" questions.
    let verb: String
    /// Other uses that appear in it (the verb after 想, the second half of 先…然后…).
    let otherUseIDs: [String]
    let nouns: [String]

    var zh: String { tokens.map { $0.zh }.joined() }
    var words: [Token] { tokens.filter { !$0.isPunct } }
    /// What the word tiles must spell.
    var spoken: String { words.map { $0.zh }.joined() }

    static func == (a: Sentence, b: Sentence) -> Bool { a.id == b.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

/// Builds sentences from the lexicon. scripts/build-lexicon.py has the same steps in Python (Maker.make), where
/// they can be run and read; keep the two in step.
struct Generator {
    typealias Use = Lexicon.Use
    typealias Pattern = Lexicon.Pattern

    let lex: Lexicon
    let uses: [Use]
    let useByID: [String: Use]
    let patternByID: [String: Pattern]
    let verbByZh: [String: Lexicon.Verb]

    static let shared = Generator(Lexicon.shared)

    /// When set, every person in a sentence is a pronoun (我 你 他 她 我们 他们): no 我妈妈, 小王 or 老师.
    var pronounsOnly = false
    private static let pronouns: Set<String> = ["我", "你", "他", "她", "我们", "他们"]
    private func person(_ key: String) -> Bool { !pronounsOnly || Self.pronouns.contains(key) }

    init(_ lex: Lexicon) {
        self.lex = lex
        uses = lex.verbs.flatMap { $0.uses }
        useByID = Dictionary(uses.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        patternByID = Dictionary(lex.patterns.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        verbByZh = Dictionary(lex.verbs.map { ($0.zh, $0) }, uniquingKeysWith: { a, _ in a })
    }

    // MARK: What goes with what

    /// Whether `use` can be said in `pattern` at all.
    func fits(_ pattern: Pattern, _ use: Use) -> Bool {
        let flags = Set(use.flags)
        if pattern.need.contains(where: { !flags.contains($0) }) { return false }
        if pattern.not.contains(where: { flags.contains($0) }) { return false }
        if flags.contains("inv"), pattern.opts["inv"] != "ok" { return false }
        if flags.contains("res"), Set(pattern.need).isDisjoint(with: ["res", "ba", "pot", "bei"]), pattern.opts["res"] != "ok" {
            return false
        }
        if pattern.zh.contains(use.head) { return false }   // 请请…, 要要…
        if pattern.opts["obj"] == "def", !flags.contains("o") { return false }
        if pattern.zh.contains("P"), pattern.opts["P"] == "to", places(use, needTo: true).isEmpty { return false }
        if pattern.zh.contains("OALT"), use.objects.count < 2 { return false }
        return true
    }

    private func places(_ use: Use, needTo: Bool) -> [Lexicon.Place] {
        lex.places.filter { use.places.contains($0.key) && (!needTo || !$0.to.isEmpty) }
    }

    /// Whether `inner` can be the verb after `outer` (想 + 吃饭).
    func innerOK(_ outer: Use, _ inner: Use) -> Bool {
        if !inner.has("act") || inner.has("res") || inner.has("vp") || inner.has("inv") || inner.verb == outer.verb {
            return false
        }
        if outer.need == "skill", !inner.has("skill") { return false }
        if outer.has("nonp"), inner.has("np") { return false }
        return true
    }

    /// The people who can't appear again beside this one (我 and 我们, the same person twice).
    static func clash(_ key: String) -> Set<String> {
        switch key {
        case "我", "我们": return ["我", "我们"]
        case "他": return ["他", "他们"]
        case "她": return ["她", "他们"]
        case "他们": return ["他", "她", "他们"]
        default: return [key]
        }
    }

    static func put(_ form: String, _ en: [String: String]) -> String {
        var out = form
        for slot in ["O", "R", "VP"] {
            out = out.replacingOccurrences(of: "{\(slot)}", with: en[slot] ?? "")
        }
        return squeeze(out)
    }

    static func squeeze(_ text: String) -> String {
        text.split(separator: " ", omittingEmptySubsequences: true).joined(separator: " ")
    }

    // MARK: Filling a use

    private struct Filled {
        var tokens: [Token] = []
        var en: [String: String] = [:]
        var nouns: [String] = []
        var object: Lexicon.Object?
        var inner: Use?
    }

    private func word(_ zh: String, py: String? = nil) -> Token {
        Token(zh: zh, gloss: lex.glosses[zh] ?? "", py: py)
    }

    /// The words after the verb, and what {O} {R} {VP} stand for in English. Nil if nothing can fill a slot.
    /// `nouns`, when given, are the objects the learner has met; others are used only if none of those fit.
    private func fill(_ use: Use, objform: String, taken: Set<String>, allowed: [Use], nouns: Set<String>?) -> Filled? {
        var out = Filled()
        var taken = taken
        for w in use.rest {
            switch w {
            case "{O}":
                var options = use.objects.filter { objform != "qty" || !$0.mw.isEmpty }
                if let nouns {
                    let met = options.filter { nouns.contains($0.key) }
                    if !met.isEmpty { options = met }
                }
                guard let chosen = options.randomElement() else { return nil }
                out.object = chosen
                if objform == "qty" {
                    guard let n = lex.numbers.randomElement() else { return nil }
                    out.tokens.append(Token(zh: n.zh + chosen.mw, gloss: "\(n.en) (\(chosen.mw) counts these)"))
                    out.en["O"] = n.en + " " + chosen.plural
                } else if objform == "def" {
                    out.en["O"] = Self.definite(chosen.en)
                } else {
                    out.en["O"] = chosen.en
                }
                out.tokens += chosen.zh.map { word($0) }
                out.nouns.append(chosen.key)
            case "{R}":
                guard let person = lex.people.filter({ !taken.contains($0.key) && person($0.key) }).randomElement() else { return nil }
                taken.formUnion(Self.clash(person.key))
                out.tokens += person.zh.map { word($0) }
                out.en["R"] = person.en
            case "{VP}":
                guard let inner = allowed.filter({ innerOK(use, $0) }).randomElement(),
                      let got = fill(inner, objform: "", taken: taken, allowed: allowed, nouns: nouns) else { return nil }
                out.inner = inner
                out.tokens.append(Token(zh: inner.head, gloss: inner.gloss, py: inner.py[inner.head], isVerb: true))
                out.tokens += got.tokens
                out.nouns += got.nouns
                out.en["VP"] = Self.put(inner.f.base, got.en)
            default:
                out.tokens.append(word(w, py: use.py[w]))
            }
        }
        return out
    }

    /// "a book" -> "the book"; anything else stays as it is.
    static func definite(_ en: String) -> String {
        if en.hasPrefix("a ") { return "the " + en.dropFirst(2) }
        if en.hasPrefix("an ") { return "the " + en.dropFirst(3) }
        return en
    }

    // MARK: Making a sentence

    /// One sentence: `use` said in `pattern`. `allowed` are the uses the other slots may draw on (the verb after 想,
    /// the second action); `nouns` the objects to prefer. Nil when the two don't go together or a slot stays empty.
    func make(_ pattern: Pattern, _ use: Use, allowed: [Use]? = nil, nouns: Set<String>? = nil) -> Sentence? {
        guard fits(pattern, use) else { return nil }
        let allowed = allowed ?? uses
        let opts = pattern.opts
        let words = pattern.zh

        var subject: Lexicon.Subject?
        var taken = Set<String>()
        if opts["S"] != "none" {
            let options = lex.subjects.filter { s in
                if opts["S"] == "q", s.agr == 0 { return false }
                if opts["S"] == "i", s.agr != 0 { return false }
                if use.has("sg"), s.plural { return false }
                return person(s.key)
            }
            guard let s = options.randomElement() else { return nil }
            subject = s
            taken = Self.clash(s.key)
        }
        let objform = words.contains("Q") ? "qty" : (opts["obj"] ?? "")
        guard let got = fill(use, objform: objform, taken: taken, allowed: allowed, nouns: nouns) else { return nil }

        var other: Lexicon.Person?
        if words.contains("S2") {
            guard let p = lex.people.filter({ !taken.contains($0.key) && person($0.key) }).randomElement() else { return nil }
            other = p
        }
        var second: Use?
        var got2: Filled?
        if words.contains("V2") {
            let want = opts["2"] ?? ""
            let options = allowed.filter { u in
                if u.verb == use.verb || !u.has("act") || u.has("res") || u.has("inv") || u.has("vp") { return false }
                if want == "day<", !(u.day > use.day && use.day > 0) { return false }
                if want == "day>", !(u.day > 0 && u.day < use.day) { return false }
                if want == "sim" || want == "skill", !u.has(want) { return false }
                return true
            }
            guard let u = options.randomElement(),
                  let g = fill(u, objform: "", taken: taken, allowed: allowed, nouns: nouns) else { return nil }
            second = u
            got2 = g
        }
        var alt: Lexicon.Object?
        if words.contains("OALT") {
            guard let o = use.objects.filter({ $0.key != got.object?.key }).randomElement() else { return nil }
            alt = o
        }

        let verb = Token(zh: use.surface, gloss: use.gloss,
                         py: ([use.head] + use.comps).compactMap { use.py[$0] }.joined(separator: " "), isVerb: true)
        var values: [String: String] = [:]
        var tokens: [Token] = []
        for w in words {
            switch w {
            case "S":
                tokens += (subject?.zh ?? []).map { word($0) }
            case "S2":
                tokens += (other?.zh ?? []).map { word($0) }
            case "V":
                tokens.append(verb)
            case "Vh":
                tokens.append(Token(zh: use.head, gloss: lex.glosses[use.head] ?? use.gloss, py: use.py[use.head], isVerb: true))
            case "Vc":
                guard let c = use.comps.first else { return nil }
                tokens.append(Token(zh: c, gloss: lex.comps[c] ?? "", py: use.py[c]))
            case "O", "Q":
                tokens += got.tokens
            case "VV":
                tokens.append(verb)
                if !got.tokens.isEmpty {
                    tokens += got.tokens
                    tokens.append(verb)
                }
            case "NEG":
                tokens.append(word(use.has("mei") ? "没" : "不"))
            case "T":
                guard let t = lex.times.filter({ $0.kind == opts["T"] }).randomElement() else { return nil }
                tokens += t.zh.map { word($0) }
                values["T"] = t.en
            case "P":
                guard let p = places(use, needTo: opts["P"] == "to").randomElement() else { return nil }
                tokens += p.zh.map { word($0) }
                values["P"] = p.at
                values["Pto"] = p.to
            case "W":
                guard let c = lex.companions.filter({ !taken.contains($0.key) && person($0.key) }).randomElement() else { return nil }
                tokens += c.zh.map { word($0) }
                values["W"] = c.en
            case "D":
                guard let d = lex.durations.filter({ $0.kind == use.dur }).randomElement() else { return nil }
                tokens += d.zh.map { word($0) }
                values["D"] = d.en
            case "A":
                guard let pick = use.adverbs.randomElement(), let a = lex.adverbs.first(where: { $0.zh == pick }) else { return nil }
                tokens.append(word(a.zh))
                values["A"] = a.very
                values["Aer"] = a.more
            case "X", "Y", "K":
                let list = w == "X" ? lex.reasons : (w == "Y" ? lex.conditions : lex.counts)
                guard let c = list.randomElement() else { return nil }
                tokens += c.zh.map { word($0) }
                values[w] = c.en
            case "OALT":
                tokens += (alt?.zh ?? []).map { word($0) }
                values["Oalt"] = alt?.en ?? ""
            case "V2":
                guard let second else { return nil }
                tokens.append(Token(zh: second.head, gloss: second.gloss, py: second.py[second.head], isVerb: true))
            case "O2":
                tokens += got2?.tokens ?? []
            case "。", "？", "，":
                tokens.append(Token(zh: w, gloss: "", isPunct: true))
            default:
                tokens.append(word(w))
            }
        }

        let f = use.f
        let agr = subject?.agr ?? 2
        if let subject {
            values["s"] = subject.en
            values["so"] = subject.obj
            values["he"] = subject.pron
            values["do"] = ["do", "does", "do"][agr]
            values["be"] = ["am", "is", "are"][agr]
            values["have"] = ["have", "has", "have"][agr]
        }
        values["my"] = subject?.poss ?? (opts["my"] ?? "your")
        values["base"] = Self.put(f.base, got.en)
        values["past"] = Self.put(f.past, got.en)
        values["pp"] = Self.put(f.pp, got.en)
        values["ing"] = Self.put(f.ing, got.en)
        values["pres"] = Self.put(f.pres[agr], got.en)
        values["neg"] = Self.put(f.neg[agr], got.en)
        values["q"] = Self.put(f.q[agr], got.en)
        values["pres3"] = Self.put(f.pres[1], got.en)
        values["bare"] = Self.put(f.base, [:])
        values["passive"] = Self.put(f.pp, [:])
        values["Odef"] = got.en["O"] ?? ""
        values["prep"] = use.ben
        if let other { values["o2"] = other.en }
        if let second, let got2 {
            values["base2"] = Self.put(second.f.base, got2.en)
            values["ing2"] = Self.put(second.f.ing, got2.en)
            values["pres2"] = Self.put(second.f.pres[agr], got2.en)
        }
        var en = pattern.en
        for _ in 0..<2 {   // {q} holds {s}, and objects can hold {my}
            en = Self.substitute(en, values)
        }
        en = Self.squeeze(en)
        guard !en.isEmpty, !en.contains("{") else { return nil }
        en = en.prefix(1).uppercased() + en.dropFirst()

        var others: [String] = []
        if let inner = got.inner { others.append(inner.id) }
        if let second { others.append(second.id) }
        if let inner = got2?.inner { others.append(inner.id) }
        return Sentence(tokens: tokens, en: en, patternID: pattern.id, useID: use.id, verb: use.verb,
                        otherUseIDs: others, nouns: got.nouns + (got2?.nouns ?? []))
    }

    /// Replaces every {name} that has a value.
    static func substitute(_ template: String, _ values: [String: String]) -> String {
        var out = ""
        var rest = Substring(template)
        while let open = rest.firstIndex(of: "{") {
            out += rest[..<open]
            guard let close = rest[open...].firstIndex(of: "}") else {
                out += rest[open...]
                return out
            }
            let name = String(rest[rest.index(after: open)..<close])
            out += values[name] ?? "{\(name)}"
            rest = rest[rest.index(after: close)...]
        }
        out += rest
        return out
    }

    // MARK: Phrases

    /// A use with its slots filled, outside any pattern (for stories).
    struct Phrase {
        let verb: Token
        let rest: [Token]
        /// "drinks coffee"
        let pres3: String
        let nouns: [String]
        let innerID: String?
    }

    func phrase(_ use: Use, taken: Set<String>, allowed: [Use], nouns: Set<String>?) -> Phrase? {
        guard let got = fill(use, objform: "", taken: taken, allowed: allowed, nouns: nouns) else { return nil }
        let verb = Token(zh: use.surface, gloss: use.gloss,
                         py: ([use.head] + use.comps).compactMap { use.py[$0] }.joined(separator: " "), isVerb: true)
        return Phrase(verb: verb, rest: got.tokens, pres3: Self.put(use.f.pres[1], got.en), nouns: got.nouns,
                      innerID: got.inner?.id)
    }

    func plain(_ zh: String) -> Token { word(zh) }

    // MARK: Picking

    /// A sentence for `use` in one of `patterns` (tried in a shuffled order).
    func sentence(for use: Use, patterns: [Pattern], allowed: [Use], nouns: Set<String>?) -> Sentence? {
        for p in patterns.shuffled() where fits(p, use) {
            for _ in 0..<4 {
                if let s = make(p, use, allowed: allowed, nouns: nouns) { return s }
            }
        }
        return nil
    }

    /// A sentence in `pattern` with one of `uses`.
    func sentence(in pattern: Pattern, uses: [Use], allowed: [Use], nouns: Set<String>?) -> Sentence? {
        for u in uses.shuffled() where fits(pattern, u) {
            for _ in 0..<3 {
                if let s = make(pattern, u, allowed: allowed, nouns: nouns) { return s }
            }
        }
        return nil
    }
}
