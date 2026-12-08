import Foundation
import SwiftUI

/// How well one use of a verb, or one pattern, has stuck, and when it comes back.
struct ItemState: Codable, Equatable {
    /// Right answers in a row.
    var reps = 0
    /// Days until the next review after the last one.
    var interval: Double = 0
    var ease: Double = 2.5
    var due = Date()
    var lapses = 0
    var seen = 0
    var right = 0
}

/// The things counted each day for the streak.
enum Activity: String, CaseIterable {
    case lesson, review, tones, story, talk, spoken
}

/// Everything the learner has done: which uses and patterns they have learned and how well, the words they have
/// seen, where they are in the teaching order, and a daily log.
@MainActor
final class Learner: ObservableObject {
    static let shared = Learner()

    /// "u:" + a use's id, or "p:" + a pattern's id.
    @Published private(set) var items: [String: ItemState] = [:]
    /// Times each word was in a sentence the learner got right (pinyin fades as this grows).
    @Published private(set) var words: [String: Int] = [:]
    /// Nouns that have come up in a finished lesson.
    @Published private(set) var nouns: Set<String> = []
    /// Entries of the teaching order that have had their lesson.
    @Published private(set) var visited: Set<String> = []
    @Published private(set) var days: [String: [String: Int]] = [:]
    /// Whether the placement check has been taken or skipped.
    @Published private(set) var placed = false
    @Published private(set) var lessons = 0
    /// Whether the last lesson was a round-up of leftover uses (so the next one moves on).
    @Published private(set) var lastWasCatchUp = false

    private struct Saved: Codable {
        var items: [String: ItemState]
        var words: [String: Int]
        var nouns: [String]
        var visited: [String]
        var days: [String: [String: Int]]
        var placed: Bool
        var lessons: Int
        var lastWasCatchUp: Bool
    }

    private static var fileURL: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return dir.appendingPathComponent("progress.json")
    }

    private init() {
        guard let data = try? Data(contentsOf: Self.fileURL),
              let saved = try? JSONDecoder().decode(Saved.self, from: data) else { return }
        items = saved.items
        words = saved.words
        nouns = Set(saved.nouns)
        visited = Set(saved.visited)
        days = saved.days
        placed = saved.placed
        lessons = saved.lessons
        lastWasCatchUp = saved.lastWasCatchUp
    }

    private func save() {
        let saved = Saved(items: items, words: words, nouns: Array(nouns), visited: Array(visited), days: days,
                          placed: placed, lessons: lessons, lastWasCatchUp: lastWasCatchUp)
        let url = Self.fileURL
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(saved) {
            try? data.write(to: url, options: .atomic)
        }
    }

    // MARK: What is known

    static func key(_ use: Lexicon.Use) -> String { "u:" + use.id }
    static func key(_ pattern: Lexicon.Pattern) -> String { "p:" + pattern.id }

    func knows(_ use: Lexicon.Use) -> Bool { items[Self.key(use)] != nil }
    /// The plain "who does what" pattern needs no lesson of its own.
    func knows(_ pattern: Lexicon.Pattern) -> Bool { pattern.id == "svo" || items[Self.key(pattern)] != nil }

    var knownUses: [Lexicon.Use] { Generator.shared.uses.filter { knows($0) } }
    var knownPatterns: [Lexicon.Pattern] { Lexicon.shared.patterns.filter { knows($0) } }

    /// Verbs with at least one use learned.
    var knownVerbCount: Int { Set(knownUses.map { $0.verb }).count }

    /// How far along the learner is, 0...3. Help fades as this rises: more wrong tiles, faster speech, more speaking
    /// from memory.
    var stage: Int {
        switch visited.count {
        case ..<12: return 0
        case ..<40: return 1
        case ..<90: return 2
        default: return 3
        }
    }

    func familiarity(_ word: String) -> Int { words[word] ?? 0 }

    // MARK: Learning and reviewing

    /// Puts the new things of a finished lesson into the review schedule.
    func learn(uses: [Lexicon.Use], pattern: Lexicon.Pattern?, nouns newNouns: [String], trackEntry: String?, catchUp: Bool) {
        let first = Date().addingTimeInterval(10 * 60)   // a first look back a little later the same day
        for use in uses where items[Self.key(use)] == nil {
            items[Self.key(use)] = ItemState(due: first, seen: 1)
        }
        if let pattern, pattern.id != "svo", items[Self.key(pattern)] == nil {
            items[Self.key(pattern)] = ItemState(due: first, seen: 1)
        }
        nouns.formUnion(newNouns)
        if let trackEntry { visited.insert(trackEntry) }
        lastWasCatchUp = catchUp
        lessons += 1
        log(.lesson)
    }

    /// Marks an entry of the teaching order as passed over (nothing in it could be taught).
    func skip(_ trackEntry: String) {
        visited.insert(trackEntry)
        save()
    }

    /// An answer to an exercise: reschedules every learned item the sentence was about.
    func record(_ keys: [String], right: Bool) {
        let now = Date()
        for key in Set(keys) {
            guard var item = items[key] else { continue }
            item.seen += 1
            if right {
                item.right += 1
                item.reps += 1
                switch item.reps {
                case 1: item.interval = 1
                case 2: item.interval = 3
                default: item.interval = max(1, item.interval) * item.ease
                }
                item.due = now.addingTimeInterval(item.interval * 86_400)
            } else {
                item.reps = 0
                item.lapses += 1
                item.ease = max(1.3, item.ease - 0.2)
                item.interval = 0
                item.due = now.addingTimeInterval(5 * 60)
            }
            items[key] = item
        }
        save()
    }

    /// Counts the words of a sentence the learner got right.
    func sawWords(_ sentence: Sentence) {
        for t in sentence.words {
            words[t.zh, default: 0] += 1
        }
        nouns.formUnion(sentence.nouns)
        save()
    }

    func dueKeys(at date: Date = Date()) -> [String] {
        items.filter { $0.value.due <= date }.sorted { $0.value.due < $1.value.due }.map { $0.key }
    }

    var dueCount: Int { dueKeys().count }
    var nextDue: Date? { items.values.map { $0.due }.min() }

    /// Items the learner gets wrong most, for extra practice.
    var weakestKeys: [String] {
        items.sorted { a, b in
            if a.value.reps != b.value.reps { return a.value.reps < b.value.reps }
            return a.value.lapses > b.value.lapses
        }.map { $0.key }
    }

    // MARK: Placement

    /// Starts the learner after the first `count` entries of the teaching order: everything before is taken as known
    /// and comes back in review over the next days, where a wrong answer brings it back properly.
    func place(after count: Int) {
        let lex = Lexicon.shared
        let gen = Generator.shared
        for entry in lex.track.prefix(count) {
            visited.insert(entry)
            let name = String(entry.dropFirst(2))
            if entry.hasPrefix("v:"), let verb = gen.verbByZh[name] {
                for use in verb.uses where items[Self.key(use)] == nil {
                    let days = Double.random(in: 0...4)
                    items[Self.key(use)] = ItemState(reps: 2, interval: 3, due: Date().addingTimeInterval(days * 86_400), seen: 1, right: 1)
                    nouns.formUnion(use.objects.map { $0.key })
                    for w in [use.surface] + use.rest where !w.hasPrefix("{") { words[w, default: 0] += 3 }
                }
            } else if let pattern = gen.patternByID[name], pattern.id != "svo", items[Self.key(pattern)] == nil {
                let days = Double.random(in: 0...4)
                items[Self.key(pattern)] = ItemState(reps: 2, interval: 3, due: Date().addingTimeInterval(days * 86_400), seen: 1, right: 1)
            }
        }
        placed = true
        save()
    }

    func startOver() {
        items = [:]
        words = [:]
        nouns = []
        visited = []
        days = [:]
        placed = false
        lessons = 0
        lastWasCatchUp = false
        save()
    }

    /// A line for the conversation partner's instructions, so Talk leans on what has been learned.
    var talkHint: String {
        let verbs = Array(Set(knownUses.map { $0.verb })).prefix(60)
        guard verbs.count >= 5 else { return "" }
        return "The learner has studied these verbs; build your replies around them where it is natural: "
            + verbs.joined(separator: " ") + "."
    }

    // MARK: Daily log

    static func dayKey(_ date: Date = Date()) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    func log(_ activity: Activity, _ amount: Int = 1) {
        let key = Self.dayKey()
        var day = days[key] ?? [:]
        day[activity.rawValue, default: 0] += amount
        days[key] = day
        save()
    }

    func count(_ activity: Activity, on date: Date = Date()) -> Int {
        days[Self.dayKey(date)]?[activity.rawValue] ?? 0
    }

    func practised(on date: Date) -> Bool {
        (days[Self.dayKey(date)] ?? [:]).values.contains { $0 > 0 }
    }

    /// Days in a row with some practice, counting today if there has been any (and not breaking before it has).
    var streak: Int {
        let calendar = Calendar.current
        var day = Date()
        if !practised(on: day) {
            guard let yesterday = calendar.date(byAdding: .day, value: -1, to: day) else { return 0 }
            day = yesterday
        }
        var n = 0
        while practised(on: day), n < 10_000 {
            n += 1
            guard let before = calendar.date(byAdding: .day, value: -1, to: day) else { break }
            day = before
        }
        return n
    }
}
