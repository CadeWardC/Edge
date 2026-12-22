import Foundation
import SwiftUI

/// How well one word has stuck, and when it comes back.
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
    case lesson, review, tones, story, talk, spoken, watch
}

/// Everything the learner has done: which sheets they have been through, how well each word has stuck and when it
/// comes back, the words they have seen in sentences, and a daily log.
@MainActor
final class Learner: ObservableObject {
    static let shared = Learner()

    /// "w:" + a word: how well it has stuck and when it is due again.
    @Published private(set) var items: [String: ItemState] = [:]
    /// Times each word was in a sentence the learner got right (pinyin fades as this grows).
    @Published private(set) var words: [String: Int] = [:]
    /// Sheets whose quiz has been finished.
    @Published private(set) var studied: Set<Int> = []
    @Published private(set) var days: [String: [String: Int]] = [:]

    private struct Saved: Codable {
        var items: [String: ItemState]
        var words: [String: Int]
        var studied: [Int]?
        var days: [String: [String: Int]]
    }

    private static var fileURL: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return dir.appendingPathComponent("progress.json")
    }

    private init() {
        guard let data = try? Data(contentsOf: Self.fileURL),
              let saved = try? JSONDecoder().decode(Saved.self, from: data) else { return }
        items = saved.items.filter { $0.key.hasPrefix("w:") }
        words = saved.words
        studied = Set(saved.studied ?? [])
        days = saved.days
    }

    private func save() {
        let saved = Saved(items: items, words: words, studied: Array(studied), days: days)
        let url = Self.fileURL
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(saved) {
            try? data.write(to: url, options: .atomic)
        }
    }

    // MARK: What is known

    /// How many sheets from the start count as covered: up to the furthest one studied.
    var reach: Int { (studied.max() ?? -1) + 1 }

    /// Verbs on the sheets covered so far.
    private var knownVerbs: Set<String> {
        Set(Sheets.shared.all.prefix(reach).flatMap { $0.verbs.map { $0.zh } })
    }

    var knownUses: [Lexicon.Use] {
        let verbs = knownVerbs
        return Generator.shared.uses.filter { verbs.contains($0.verb) }
    }

    /// Sentence patterns that go with the sheets covered so far (the plain "who does what" one is always there).
    var knownPatterns: [Lexicon.Pattern] {
        let sheets = Sheets.shared.all
        if reach > 0, sheets.indices.contains(reach - 1) { return sheets[reach - 1].patterns }
        return Lexicon.shared.patterns.filter { $0.id == "svo" }
    }

    func knows(_ pattern: Lexicon.Pattern) -> Bool { knownPatterns.contains { $0.id == pattern.id } }

    /// Words that have been quizzed at least once.
    var metCount: Int { items.count }
    /// Words answered right at least twice in a row.
    var stuckCount: Int { items.values.filter { $0.reps >= 2 }.count }

    func state(_ word: Word) -> ItemState? { items[word.key] }

    /// How far along the learner is, 0...3. Help fades as this rises: more wrong tiles, faster speech.
    var stage: Int {
        switch reach {
        case ..<2: return 0
        case ..<5: return 1
        case ..<9: return 2
        default: return 3
        }
    }

    func familiarity(_ word: String) -> Int { words[word] ?? 0 }

    // MARK: Learning and reviewing

    /// Puts words into the review schedule the first time they are quizzed.
    func meet(_ new: [Word]) {
        let first = Date().addingTimeInterval(10 * 60)   // a first look back a little later the same day
        var changed = false
        for word in new where items[word.key] == nil {
            items[word.key] = ItemState(due: first, seen: 0)
            changed = true
        }
        if changed { save() }
    }

    /// A sheet's quiz was finished.
    func finish(sheet: Int) {
        studied.insert(sheet)
        log(.lesson)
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

    func startOver() {
        items = [:]
        words = [:]
        studied = []
        days = [:]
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
