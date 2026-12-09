import Foundation

/// What the learner is asked to do with one sentence.
enum ExerciseKind: String {
    /// A new sentence shown in full: hear it and say it aloud.
    case meet
    /// Hear it, pick what it means.
    case listen
    /// Read it (no pinyin), pick what it means. Used by the placement check.
    case read
    /// See the English, build the Chinese from word tiles.
    case tiles
    /// Hear it, build it from word tiles. No English.
    case dictation
    /// The verb is marked: which of its meanings does it have here?
    case whichUse
    /// The verb is missing: which verb belongs there?
    case cloze
    /// See the English, say the Chinese.
    case speak
}

struct Exercise: Identifiable {
    let id = UUID()
    var kind: ExerciseKind
    let sentence: Sentence
    /// Choices for the multiple-choice kinds.
    var options: [String] = []
    var answer = 0
    /// Word tiles, shuffled, with a few that don't belong.
    var tiles: [Token] = []
    /// The learned items an answer counts for ("u:…", "p:…").
    var credit: [String] = []
    /// Index (among the sentence's tokens) of the verb that is asked about.
    var verbIndex: Int?
    /// Part of the lesson's new material: shown with all its pinyin.
    var isNew = false
}

/// A round of sentence practice, made on the spot.
struct LessonPlan: Identifiable {
    let id = UUID()
    var title: String
    var subtitle: String
    var exercises: [Exercise] = []
}

/// Writes sentence practice for a sheet.
@MainActor
struct LessonBuilder {
    typealias Use = Lexicon.Use
    typealias Pattern = Lexicon.Pattern

    var gen = Generator.shared
    let learner = Learner.shared

    /// Verbs that take almost any object, so they can't be wrong answers in "which verb belongs here".
    private static let anyObject: Set<String> = ["是", "有", "要", "喜欢", "买", "看", "找", "用", "带", "拿", "需要", "知道",
                                                 "想", "爱", "换", "借", "卖", "丢", "送", "给", "等", "试", "选", "担心"]

    // MARK: What can be taught now

    /// Whether a sentence can be made for `use` with what is known (`known` uses, `patterns`).
    func teachable(_ use: Use, known: [Use], patterns: [Pattern]) -> Bool {
        guard patterns.contains(where: { gen.fits($0, use) }) else { return false }
        if use.has("vp"), !known.contains(where: { gen.innerOK(use, $0) }) { return false }
        return true
    }

    // MARK: Sentences for a sheet

    /// Optional practice after a sheet: its verbs in sentences, using the verbs of every sheet up to it and the
    /// patterns that go with them. Later sheets bring longer sentences and harder patterns.
    /// The only people in these sentences are pronouns, and objects are the nouns of these sheets where a verb takes one.
    func practice(sheet: Sheet, limit: Int = 10) -> LessonPlan {
        var builder = self
        builder.gen.pronounsOnly = true
        return builder.sentences(sheet: sheet, limit: limit)
    }

    private func sentences(sheet: Sheet, limit: Int) -> LessonPlan {
        var plan = LessonPlan(title: "Sheet \(sheet.number) in sentences", subtitle: "")
        let verbs = Set(Sheets.shared.all.prefix(sheet.id + 1).flatMap { $0.verbs.map { $0.zh } })
        let allowed = gen.uses.filter { verbs.contains($0.verb) }
        let patterns = sheet.patterns
        let nouns = Set(Sheets.shared.all.prefix(sheet.id + 1).flatMap { $0.nouns.map { $0.zh } })
        let own = Set(sheet.verbs.map { $0.zh })
        let targets = allowed.filter { own.contains($0.verb) && teachable($0, known: allowed, patterns: patterns) }
        guard !targets.isEmpty else { return plan }
        var picked: [Use] = []
        for verb in sheet.verbs.shuffled() {
            picked += targets.filter { $0.verb == verb.zh }.shuffled().prefix(2)
        }
        picked = Array(picked.shuffled().prefix(limit))
        let extras = distractors(8, allowed: allowed, patterns: patterns, nouns: nouns)
        for (i, use) in picked.enumerated() {
            guard let s = gen.sentence(for: use, patterns: patterns, allowed: allowed, nouns: nouns) else { continue }
            var e: Exercise
            switch i % 5 {
            case 0: e = listen(s, pool: extras)
            case 1: e = tiles(s, pool: extras)
            case 2: e = whichUse(s, among: allowed) ?? listen(s, pool: extras)
            case 3: e = speak(s, pool: extras)
            default: e = cloze(s, among: allowed) ?? tiles(s, pool: extras, dictation: true)
            }
            e.credit = ["w:" + use.verb]
            plan.exercises.append(e)
        }
        return plan
    }

    // MARK: Exercises

    private func credit(_ s: Sentence) -> [String] {
        ["u:" + s.useID, "p:" + s.patternID] + s.otherUseIDs.map { "u:" + $0 }
    }

    /// Other sentences to take wrong answers and wrong tiles from.
    private func distractors(_ count: Int, allowed: [Use], patterns: [Pattern], nouns: Set<String>?) -> [Sentence] {
        var out: [Sentence] = []
        guard !allowed.isEmpty else { return out }
        for _ in 0..<(count * 3) where out.count < count {
            if let use = allowed.randomElement(), let s = gen.sentence(for: use, patterns: patterns, allowed: allowed, nouns: nouns) {
                out.append(s)
            }
        }
        return out
    }

    func listen(_ s: Sentence, pool: [Sentence], kind: ExerciseKind = .listen) -> Exercise {
        var wrong: [String] = []
        for other in pool.shuffled() where other.en != s.en && !wrong.contains(other.en) {
            wrong.append(other.en)
            if wrong.count == 3 { break }
        }
        var e = Exercise(kind: kind, sentence: s, credit: credit(s))
        let options = (wrong + [s.en]).shuffled()
        e.options = options
        e.answer = options.firstIndex(of: s.en) ?? 0
        return e
    }

    func tiles(_ s: Sentence, pool: [Sentence], dictation: Bool = false) -> Exercise {
        let own = Set(s.words.map { $0.zh })
        var extra: [Token] = []
        for t in pool.flatMap({ $0.words }).shuffled() where !own.contains(t.zh) && !extra.contains(where: { $0.zh == t.zh }) {
            extra.append(t)
            if extra.count == 2 + learner.stage { break }
        }
        var e = Exercise(kind: dictation ? .dictation : .tiles, sentence: s, credit: credit(s))
        e.tiles = (s.words + extra).shuffled()
        return e
    }

    /// Say it from the English. It carries tiles too, for when the learner can't talk.
    func speak(_ s: Sentence, pool: [Sentence]) -> Exercise {
        var e = tiles(s, pool: pool)
        e.kind = .speak
        return e
    }

    /// "Which meaning does this verb have here?", when the learner knows at least two.
    func whichUse(_ s: Sentence, among uses: [Use]) -> Exercise? {
        guard let use = gen.useByID[s.useID], let index = s.tokens.firstIndex(where: { $0.isVerb && $0.zh == use.surface }) else { return nil }
        var glosses: [String] = []
        for u in uses where u.verb == use.verb && u.gloss != use.gloss && !glosses.contains(u.gloss) {
            glosses.append(u.gloss)
        }
        guard !glosses.isEmpty else { return nil }
        let options = (Array(glosses.shuffled().prefix(3)) + [use.gloss]).shuffled()
        var e = Exercise(kind: .whichUse, sentence: s, credit: credit(s))
        e.options = options
        e.answer = options.firstIndex(of: use.gloss) ?? 0
        e.verbIndex = index
        return e
    }

    /// "Which verb belongs here?", for set phrases like 打电话 and 上班 where only one verb is right.
    func cloze(_ s: Sentence, among uses: [Use]) -> Exercise? {
        guard let use = gen.useByID[s.useID], !use.rest.isEmpty, !use.rest.contains(where: { $0.hasPrefix("{") }),
              let index = s.tokens.firstIndex(where: { $0.isVerb && $0.zh == use.surface }) else { return nil }
        // a verb is a fair wrong answer only if it never takes these words itself
        let taken = Set(gen.uses.filter { $0.rest == use.rest }.map { $0.verb })
        var wrong: [String] = []
        for u in uses.shuffled() {
            let surface = u.surface
            if taken.contains(u.verb) || Self.anyObject.contains(u.verb) || u.has("vp") || surface == use.surface || wrong.contains(surface) { continue }
            wrong.append(surface)
            if wrong.count == 3 { break }
        }
        guard wrong.count >= 2 else { return nil }
        let options = (wrong + [use.surface]).shuffled()
        var e = Exercise(kind: .cloze, sentence: s, credit: credit(s))
        e.options = options
        e.answer = options.firstIndex(of: use.surface) ?? 0
        e.verbIndex = index
        return e
    }
}

// MARK: - Stories

struct StoryQuestion: Hashable {
    let q: String
    let options: [String]
    let answer: Int
}

/// A short text to listen to, written from the verbs the learner knows.
struct Story: Identifiable {
    let id = UUID()
    let title: String
    let lines: [Sentence]
    let questions: [StoryQuestion]
}

@MainActor
struct StoryMaker {
    let gen = Generator.shared
    let learner = Learner.shared

    /// The least it takes to tell a story.
    var ready: Bool { candidates().count >= 4 }

    private func candidates() -> [Lexicon.Use] {
        learner.knownUses.filter { $0.has("act") && !$0.has("res") && !$0.has("inv") && !$0.has("vp") }
    }

    private static func time(for day: Int) -> (zh: String, en: String)? {
        switch day {
        case 1...3: return ("早上", "In the morning")
        case 4...5: return ("上午", "Later in the morning")
        case 6: return ("中午", "At noon")
        case 7...9: return ("下午", "In the afternoon")
        case 10...12: return ("晚上", "In the evening")
        default: return nil
        }
    }

    /// Someone's day, one action per line, in the order of the day where the verbs have one.
    func make() -> Story? {
        let lex = gen.lex
        let known = learner.knownUses
        var pool = candidates()
        guard pool.count >= 4 else { return nil }
        guard let hero = lex.subjects.filter({ $0.agr == 1 && $0.key != "他" && $0.key != "她" }).randomElement(),
              let pronoun = lex.subjects.first(where: { $0.en == hero.pron }) else { return nil }
        // one use per verb, ordinary-day ones first, then in the order of the day
        pool.shuffle()
        var picked: [Lexicon.Use] = []
        for use in pool.sorted(by: { ($0.day > 0 ? 0 : 1) < ($1.day > 0 ? 0 : 1) }) where !picked.contains(where: { $0.verb == use.verb }) {
            picked.append(use)
            if picked.count == 6 { break }
        }
        picked.sort { ($0.day == 0 ? 100 : $0.day) < ($1.day == 0 ? 100 : $1.day) }

        let canPlace = lex.patterns.first { $0.id == "place" }.map { learner.knows($0) } ?? false
        let canWith = lex.patterns.first { $0.id == "with" }.map { learner.knows($0) } ?? false
        let taken = Generator.clash(hero.key).union(Generator.clash(pronoun.key))
        var lines: [Sentence] = []
        var facts: [(when: String, did: String)] = []
        var lastTime = ""
        for (i, use) in picked.enumerated() {
            guard let phrase = gen.phrase(use, taken: taken, allowed: known, nouns: nil) else { continue }
            var tokens: [Token] = []
            var opening = ""
            var when = ""
            if let t = Self.time(for: use.day), t.zh != lastTime {
                tokens.append(gen.plain(t.zh))
                opening = t.en + ", "
                when = t.en.prefix(1).lowercased() + t.en.dropFirst()
                lastTime = t.zh
            } else if i > 0 {
                tokens.append(gen.plain("然后"))
                opening = "Then "
            }
            let who = i % 3 == 0 ? hero : pronoun
            tokens += who.zh.map { gen.plain($0) }
            var tail = ""
            if canPlace, i % 2 == 1, let place = lex.places.filter({ use.places.contains($0.key) }).randomElement() {
                tokens.append(gen.plain("在"))
                tokens += place.zh.map { gen.plain($0) }
                tail = " " + place.at
            } else if canWith, use.has("with"), let friend = lex.companions.filter({ !taken.contains($0.key) }).randomElement() {
                tokens.append(gen.plain("跟"))
                tokens += friend.zh.map { gen.plain($0) }
                tokens.append(gen.plain("一起"))
                tail = " with " + friend.en
            }
            tokens.append(phrase.verb)
            tokens += phrase.rest
            tokens.append(Token(zh: "。", gloss: "", isPunct: true))
            let subject = opening.isEmpty ? who.en.prefix(1).uppercased() + who.en.dropFirst() : who.en
            let did = Generator.substitute(phrase.pres3, ["my": hero.poss])
            let en = Generator.substitute(opening + subject + " " + did + tail + ".", ["my": hero.poss])
            lines.append(Sentence(tokens: tokens, en: en, patternID: "story", useID: use.id, verb: use.verb,
                                  otherUseIDs: [], nouns: phrase.nouns))
            if !when.isEmpty { facts.append((when, did)) }
        }
        guard lines.count >= 4 else { return nil }

        var questions: [StoryQuestion] = []
        let everything = lines.compactMap { line -> String? in
            guard let use = gen.useByID[line.useID], let p = gen.phrase(use, taken: taken, allowed: known, nouns: nil) else { return nil }
            return Generator.substitute(p.pres3, ["my": hero.poss])
        }
        for fact in facts.shuffled().prefix(3) {
            var wrong: [String] = []
            for other in (facts.map { $0.did } + everything).shuffled() where other != fact.did && !wrong.contains(other) {
                wrong.append(other)
                if wrong.count == 2 { break }
            }
            guard wrong.count == 2 else { continue }
            let options = (wrong + [fact.did]).shuffled().map { $0.prefix(1).uppercased() + $0.dropFirst() }
            let right = fact.did.prefix(1).uppercased() + fact.did.dropFirst()
            questions.append(StoryQuestion(q: "What does \(hero.en) do \(fact.when)?", options: options,
                                           answer: options.firstIndex(of: right) ?? 0))
        }
        let name = hero.en.prefix(1).uppercased() + hero.en.dropFirst()
        return Story(title: "\(name)'s day", lines: lines, questions: questions)
    }
}
