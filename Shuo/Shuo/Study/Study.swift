import Foundation
import SwiftUI

/// A phrase in the review deck, with its spaced-repetition schedule.
struct Card: Codable, Equatable, Identifiable {
    var zh: String
    var en: String
    var due: Date
    /// Days until the next review after the last one.
    var interval: Double
    var ease: Double
    /// Successful reviews in a row.
    var reps: Int
    var lapses: Int
    var added: Date

    var id: String { zh }
    var phrase: Phrase { Phrase(zh: zh, en: en) }
}

enum Grade: Int, CaseIterable, Identifiable {
    case again, hard, good, easy

    var id: Int { rawValue }
    var title: String {
        switch self {
        case .again: return "Again"
        case .hard: return "Hard"
        case .good: return "Good"
        case .easy: return "Easy"
        }
    }
}

/// The things counted each day for the plan and the streak.
enum Activity: String, CaseIterable {
    case review, lesson, tones, story, talk, spoken
}

/// Everything the learner has done: the review deck, finished lessons, their own lessons and stories, and a daily log.
@MainActor
final class Study: ObservableObject {
    static let shared = Study()

    /// Tone-drill answers and conversation turns that tick off the day's plan.
    static let tonesGoal = 10
    static let talkGoal = 5
    static let sessionSize = 20

    @Published private(set) var cards: [String: Card] = [:]
    @Published private(set) var finished: Set<String> = []
    @Published private(set) var myLessons: [Lesson] = []
    @Published private(set) var myStories: [Story] = []
    @Published private(set) var days: [String: [String: Int]] = [:]

    private struct Saved: Codable {
        var cards: [Card]
        var finished: [String]
        var myLessons: [Lesson]
        var myStories: [Story]
        var days: [String: [String: Int]]
    }

    private static var fileURL: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return dir.appendingPathComponent("study.json")
    }

    private init() {
        guard let data = try? Data(contentsOf: Self.fileURL),
              let saved = try? JSONDecoder().decode(Saved.self, from: data) else { return }
        cards = Dictionary(saved.cards.map { ($0.zh, $0) }, uniquingKeysWith: { a, _ in a })
        finished = Set(saved.finished)
        myLessons = saved.myLessons
        myStories = saved.myStories
        days = saved.days
    }

    private func save() {
        let saved = Saved(cards: Array(cards.values), finished: Array(finished), myLessons: myLessons,
                          myStories: myStories, days: days)
        let url = Self.fileURL
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(saved) {
            try? data.write(to: url, options: .atomic)
        }
    }

    // TEMPORARY (screenshots in the simulator)
    func debugSet(_ list: [Card], finished id: String) {
        for c in list { cards[c.zh] = c }
        finished.insert(id)
        days[Self.dayKey()] = ["review": 3, "lesson": 1, "tones": 10, "talk": 2]
        if let y = Calendar.current.date(byAdding: .day, value: -1, to: Date()) { days[Self.dayKey(y)] = ["review": 5] }
    }

    // MARK: Review deck

    func has(_ zh: String) -> Bool { cards[zh] != nil }

    /// Adds phrases to the deck (ones already there are left alone). Returns how many were new.
    @discardableResult
    func add(_ phrases: [Phrase]) -> Int {
        var added = 0
        let now = Date()
        for p in phrases where cards[p.zh] == nil && p.zh.contains(where: Pinyin.isHanzi) {
            // first review a little later the same day
            cards[p.zh] = Card(zh: p.zh, en: p.en, due: now.addingTimeInterval(10 * 60), interval: 0, ease: 2.5,
                               reps: 0, lapses: 0, added: now)
            added += 1
        }
        if added > 0 { save() }
        return added
    }

    func remove(_ zh: String) {
        cards[zh] = nil
        save()
    }

    func dueCards(at date: Date = Date()) -> [Card] {
        cards.values.filter { $0.due <= date }.sorted { $0.due < $1.due }
    }

    var dueCount: Int { dueCards().count }

    /// When the next card comes up, if none is due now.
    var nextDue: Date? { cards.values.map { $0.due }.min() }

    /// Days until a card would come back after this answer.
    static func interval(after grade: Grade, for card: Card) -> Double {
        switch grade {
        case .again: return 0
        case .hard: return max(1, card.interval * 1.2)
        case .good:
            if card.reps == 0 { return 1 }
            if card.reps == 1 { return 3 }
            return max(1, card.interval) * card.ease
        case .easy:
            if card.reps == 0 { return 4 }
            return max(1, card.interval) * card.ease * 1.3
        }
    }

    /// "10 min", "1 day", "3 days", "2 months": when the card would come back.
    static func intervalLabel(after grade: Grade, for card: Card) -> String {
        let days = interval(after: grade, for: card)
        if days <= 0 { return "soon" }
        if days < 1.5 { return "1 day" }
        if days < 45 { return "\(Int(days.rounded())) days" }
        return "\(Int((days / 30).rounded())) months"
    }

    /// Records an answer and reschedules the card. Returns the card as it now stands.
    @discardableResult
    func grade(_ zh: String, _ grade: Grade) -> Card? {
        guard var card = cards[zh] else { return nil }
        let days = Self.interval(after: grade, for: card)
        switch grade {
        case .again:
            card.reps = 0
            card.lapses += 1
            card.ease = max(1.3, card.ease - 0.2)
        case .hard:
            card.reps += 1
            card.ease = max(1.3, card.ease - 0.15)
        case .good:
            card.reps += 1
        case .easy:
            card.reps += 1
            card.ease = min(3.0, card.ease + 0.15)
        }
        card.interval = days
        card.due = grade == .again ? Date() : Date().addingTimeInterval(days * 86_400)
        cards[zh] = card
        log(.review)
        return card
    }

    // MARK: Lessons and stories

    /// The next lesson of the course that hasn't been done.
    var nextLesson: Lesson? {
        Course.shared.lessons.first { !finished.contains($0.id) } ?? myLessons.first { !finished.contains($0.id) }
    }

    func finish(_ lesson: Lesson) {
        finished.insert(lesson.id)
        add(lesson.items)
        log(.lesson)
    }

    func keep(_ lesson: Lesson) {
        myLessons.insert(lesson, at: 0)
        save()
    }

    func delete(_ lesson: Lesson) {
        myLessons.removeAll { $0.id == lesson.id }
        finished.remove(lesson.id)
        save()
    }

    func keep(_ story: Story) {
        myStories.insert(story, at: 0)
        save()
    }

    func delete(_ story: Story) {
        myStories.removeAll { $0.id == story.id }
        save()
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
