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

/// A lesson, a review session or a practice round, made on the spot.
struct LessonPlan: Identifiable {
    enum Kind { case verb, pattern, catchUp, review, practice }

    let id = UUID()
    var kind: Kind
    var title: String
    var subtitle: String
    var verb: Lexicon.Verb?
    var newUses: [Lexicon.Use] = []
    var pattern: Lexicon.Pattern?
    var newNouns: [String] = []
    /// One example per new use (or a few of the new pattern), for the opening card.
    var examples: [Sentence] = []
    var exercises: [Exercise] = []
    var trackEntry: String?
}

/// Decides what comes next and writes it: lessons from the teaching order, reviews of what is due, extra practice.
@MainActor
struct LessonBuilder {
    typealias Use = Lexicon.Use
    typealias Pattern = Lexicon.Pattern

    let gen = Generator.shared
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

    /// Uses of verbs already met that had to wait for a pattern (吃完 waits for result complements) and can be taught now.
    func leftovers() -> [Use] {
        let known = learner.knownUses
        let patterns = learner.knownPatterns
        var out: [Use] = []
        for entry in gen.lex.track where entry.hasPrefix("v:") && learner.visited.contains(entry) {
            guard let verb = gen.verbByZh[String(entry.dropFirst(2))] else { continue }
            out += verb.uses.filter { !learner.knows($0) && teachable($0, known: known, patterns: patterns) }
        }
        return out
    }

    /// The first entry of the teaching order that hasn't had its lesson.
    var nextEntry: String? { gen.lex.track.first { !learner.visited.contains($0) } }

    var finishedTrack: Bool { nextEntry == nil && leftovers().isEmpty }

    // MARK: The next lesson

    func nextLesson() -> LessonPlan {
        let waiting = leftovers()
        let track = gen.lex.track.filter { !learner.visited.contains($0) }
        if !waiting.isEmpty, (waiting.count >= 3 && !learner.lastWasCatchUp) || track.isEmpty {
            return usesLesson(Array(waiting.prefix(4)), verb: nil, entry: nil)
        }
        let known = learner.knownUses
        let patterns = learner.knownPatterns
        for entry in track {
            let name = String(entry.dropFirst(2))
            if entry.hasPrefix("v:"), let verb = gen.verbByZh[name] {
                let uses = verb.uses.filter { !learner.knows($0) && teachable($0, known: known + verb.uses, patterns: patterns) }
                if uses.isEmpty { continue }   // nothing sayable yet: its lesson comes once a pattern opens it up
                return usesLesson(Array(uses.prefix(4)), verb: verb, entry: entry)
            }
            if let pattern = gen.patternByID[name] {
                if learner.knows(pattern) { continue }
                if known.contains(where: { gen.fits(pattern, $0) }), let plan = patternLesson(pattern, entry: entry) {
                    return plan
                }
            }
        }
        if !waiting.isEmpty { return usesLesson(Array(waiting.prefix(4)), verb: nil, entry: nil) }
        return practice()
    }

    /// A short line about the next lesson, for the home screen.
    func nextLessonPreview() -> (title: String, subtitle: String) {
        let plan = nextLesson()
        return (plan.title, plan.subtitle)
    }

    // MARK: A lesson on new uses of a verb

    private func usesLesson(_ uses: [Use], verb: Lexicon.Verb?, entry: String?) -> LessonPlan {
        let known = learner.knownUses
        let allowed = known + uses
        let patterns = learner.knownPatterns
        // a few new nouns per lesson: up to two objects of each new use
        var newNouns: [String] = []
        for use in uses {
            let fresh = use.objects.map { $0.key }.filter { !learner.nouns.contains($0) && !newNouns.contains($0) }
            newNouns += fresh.shuffled().prefix(use.objects.contains { learner.nouns.contains($0.key) } ? 1 : 2)
        }
        let nouns = learner.nouns.union(newNouns)

        var plan = LessonPlan(kind: verb == nil ? .catchUp : .verb, title: "", subtitle: "")
        plan.verb = verb
        plan.newUses = uses
        plan.newNouns = newNouns
        plan.trackEntry = entry
        if let verb {
            plan.title = verb.zh
            plan.subtitle = verb.gloss
        } else {
            plan.title = "More uses"
            plan.subtitle = uses.map { $0.phrase }.joined(separator: " · ")
        }

        // meet each use in the plainest pattern it fits
        let plainOrder = ["svo", "res_le", "le_time", "le_done"]
        let plain = plainOrder.compactMap { gen.patternByID[$0] }.filter { learner.knows($0) }
        var pool: [Sentence] = []
        for use in uses {
            let first = plain.first { gen.fits($0, use) }.map { [$0] } ?? patterns
            guard let s = gen.sentence(for: use, patterns: first, allowed: allowed, nouns: nouns)
                    ?? gen.sentence(for: use, patterns: patterns, allowed: allowed, nouns: nouns) else { continue }
            plan.examples.append(s)
            pool.append(s)
            var meet = Exercise(kind: .meet, sentence: s, credit: credit(s))
            meet.isNew = true
            plan.exercises.append(meet)
        }

        // then practise each in other patterns, in different ways
        var practice: [Exercise] = []
        var sentences: [Sentence] = []
        for use in uses {
            for _ in 0..<2 {
                if let s = gen.sentence(for: use, patterns: patterns, allowed: allowed, nouns: nouns) { sentences.append(s) }
            }
        }
        pool += sentences
        let extras = distractors(8, allowed: allowed, patterns: patterns, nouns: nouns)
        var askedUse = 0
        var askedVerb = 0
        var spoken = 0
        for (i, s) in sentences.enumerated() {
            if askedUse < 2, let e = whichUse(s, among: allowed) {
                practice.append(e)
                askedUse += 1
            } else if askedVerb < 1, let e = cloze(s, among: allowed) {
                practice.append(e)
                askedVerb += 1
            } else if learner.stage >= 1, spoken < learner.stage, i % 3 == 2 {
                practice.append(speak(s, pool: pool + extras))
                spoken += 1
            } else if i % 2 == 0 {
                practice.append(listen(s, pool: pool + extras))
            } else {
                practice.append(tiles(s, pool: pool + extras))
            }
        }
        // and bring back a few older things
        practice += reviewExercises(limit: 3, allowed: known, patterns: patterns)
        plan.exercises += practice.shuffled()
        return plan
    }

    // MARK: A lesson on a new pattern

    private func patternLesson(_ pattern: Pattern, entry: String) -> LessonPlan? {
        let known = learner.knownUses
        let patterns = learner.knownPatterns + [pattern]
        let nouns = learner.nouns
        var sentences: [Sentence] = []
        var seen = Set<String>()
        for _ in 0..<40 where sentences.count < 9 {
            guard let s = gen.sentence(in: pattern, uses: known, allowed: known, nouns: nouns), !seen.contains(s.zh) else { continue }
            seen.insert(s.zh)
            sentences.append(s)
        }
        guard sentences.count >= 3 else { return nil }
        var plan = LessonPlan(kind: .pattern, title: pattern.title, subtitle: "A new pattern")
        plan.pattern = pattern
        plan.trackEntry = entry
        plan.examples = Array(sentences.prefix(3))
        for s in sentences.prefix(3) {
            var meet = Exercise(kind: .meet, sentence: s, credit: credit(s))
            meet.isNew = true
            plan.exercises.append(meet)
        }
        let extras = distractors(8, allowed: known, patterns: patterns, nouns: nouns)
        var practice: [Exercise] = []
        for (i, s) in sentences.dropFirst(3).enumerated() {
            if learner.stage >= 1, i == 4 {
                practice.append(speak(s, pool: sentences + extras))
            } else if i % 2 == 0 {
                practice.append(tiles(s, pool: sentences + extras))
            } else {
                practice.append(listen(s, pool: sentences + extras))
            }
        }
        practice += reviewExercises(limit: 2, allowed: known, patterns: learner.knownPatterns)
        plan.exercises += practice.shuffled()
        return plan
    }

    // MARK: Review and practice

    /// A session on what is due, oldest first.
    func review(limit: Int = 12) -> LessonPlan {
        var plan = LessonPlan(kind: .review, title: "Review", subtitle: "What is due, in new sentences")
        plan.exercises = exercises(for: Array(learner.dueKeys().prefix(limit)))
        return plan
    }

    /// A round on what has stuck least, whether or not it is due.
    func practice(limit: Int = 10) -> LessonPlan {
        var plan = LessonPlan(kind: .practice, title: "Practice", subtitle: "A mix of what you know, weakest first")
        let weak = Array(learner.weakestKeys.prefix(limit * 2)).shuffled().prefix(limit)
        plan.exercises = exercises(for: Array(weak))
        return plan
    }

    private func reviewExercises(limit: Int, allowed: [Use], patterns: [Pattern]) -> [Exercise] {
        var keys = Array(learner.dueKeys().prefix(limit))
        if keys.count < limit {
            keys += learner.weakestKeys.filter { !keys.contains($0) }.prefix(limit - keys.count)
        }
        return exercises(for: keys)
    }

    /// One exercise per item, each in a sentence made now. The kind gets harder as the item sticks.
    private func exercises(for keys: [String]) -> [Exercise] {
        let known = learner.knownUses
        let patterns = learner.knownPatterns
        let nouns = learner.nouns
        guard !known.isEmpty else { return [] }
        let extras = distractors(8, allowed: known, patterns: patterns, nouns: nouns)
        var out: [Exercise] = []
        for (i, key) in keys.enumerated() {
            let name = String(key.dropFirst(2))
            var sentence: Sentence?
            if key.hasPrefix("u:"), let use = gen.useByID[name] {
                sentence = gen.sentence(for: use, patterns: patterns, allowed: known, nouns: nouns)
            } else if let pattern = gen.patternByID[name] {
                sentence = gen.sentence(in: pattern, uses: known, allowed: known, nouns: nouns)
            }
            guard let s = sentence else { continue }
            let reps = learner.items[key]?.reps ?? 0
            let hard = reps + learner.stage
            if hard <= 1 {
                out.append(i % 3 == 0 ? (whichUse(s, among: known) ?? listen(s, pool: extras)) : listen(s, pool: extras))
            } else if hard <= 3 {
                out.append(i % 3 == 0 ? (cloze(s, among: known) ?? tiles(s, pool: extras)) : tiles(s, pool: extras))
            } else if hard <= 5 {
                out.append(i % 2 == 0 ? tiles(s, pool: extras, dictation: true) : tiles(s, pool: extras))
            } else {
                out.append(i % 2 == 0 ? speak(s, pool: extras) : tiles(s, pool: extras, dictation: true))
            }
            // the item asked about always counts, even when the sentence came out with another verb in front
            if !out[out.count - 1].credit.contains(key) { out[out.count - 1].credit.append(key) }
        }
        return out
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

    // MARK: Placement

    /// How many entries of the teaching order one step of the placement check covers.
    static let placementStep = 10

    var placementSteps: Int { (gen.lex.track.count + Self.placementStep - 1) / Self.placementStep }

    /// Three reading questions on step `step` of the teaching order, using only what has been taught by its end.
    func placementQuestions(step: Int) -> [Exercise] {
        let track = gen.lex.track
        let start = step * Self.placementStep
        let end = min(track.count, start + Self.placementStep)
        guard start < end else { return [] }
        func uses(_ entries: ArraySlice<String>) -> [Use] {
            entries.filter { $0.hasPrefix("v:") }.compactMap { gen.verbByZh[String($0.dropFirst(2))] }.flatMap { $0.uses }
        }
        func patterns(_ entries: ArraySlice<String>) -> [Pattern] {
            entries.filter { $0.hasPrefix("p:") }.compactMap { gen.patternByID[String($0.dropFirst(2))] }
        }
        let allowed = uses(track[..<end])
        let svo = gen.patternByID["svo"].map { [$0] } ?? []
        let allPatterns = svo + patterns(track[..<end])
        let newUses = uses(track[start..<end])
        let newPatterns = patterns(track[start..<end])
        var sentences: [Sentence] = []
        for p in newPatterns.shuffled().prefix(1) {
            if let s = gen.sentence(in: p, uses: allowed, allowed: allowed, nouns: nil) { sentences.append(s) }
        }
        var tries = 0
        while sentences.count < 3, tries < 30 {
            tries += 1
            guard let use = (newUses.isEmpty ? allowed : newUses).randomElement(),
                  let s = gen.sentence(for: use, patterns: allPatterns, allowed: allowed, nouns: nil),
                  !sentences.contains(where: { $0.zh == s.zh }) else { continue }
            sentences.append(s)
        }
        let extras = distractors(9, allowed: allowed, patterns: allPatterns, nouns: nil)
        return sentences.map { listen($0, pool: extras, kind: .read) }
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
            guard let phrase = gen.phrase(use, taken: taken, allowed: known, nouns: learner.nouns) else { continue }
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
            guard let use = gen.useByID[line.useID], let p = gen.phrase(use, taken: taken, allowed: known, nouns: learner.nouns) else { return nil }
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
