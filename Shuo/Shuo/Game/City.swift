import Foundation
import SwiftUI

/// One exchange in an errand: the person says something (or nothing), and the player answers aloud or acts on it.
struct Beat: Codable, Hashable {
    enum Kind: String, Codable { case say, act }

    /// What the person says first, aloud.
    let says: Phrase?
    let kind: Kind
    /// For `say`: what the player has to get across, in English.
    let goal: String
    /// For `say`: everything that is understood. The first is the answer the game teaches.
    let accept: [Phrase]
    /// For `act`: three things to do. The first is the right one.
    let options: [String]
}

/// An errand: a short scene with one person, played by listening and speaking.
struct Errand: Codable, Hashable, Identifiable {
    let id: String
    let title: String
    let place: String
    let placeEmoji: String
    let personEmoji: String
    let person: String
    let situation: String
    let beats: [Beat]
    /// The person's last words, after everything is done.
    let farewell: Phrase?

    /// The phrases this errand needs from the player, in order, each once.
    var taught: [Phrase] {
        var seen = Set<String>()
        return beats.compactMap { $0.kind == .say ? $0.accept.first : nil }.filter { seen.insert($0.zh).inserted }
    }

    /// The person's voice: one of the voice model's speakers, always the same one for the same person.
    var voice: Int {
        let men: Set<String> = ["👨‍🍳", "🧑‍💼", "👨‍🦳", "🧔", "👮", "👨‍✈️", "🧑‍🎤", "🧑‍💻", "💂", "👴"]
        let n = Int(person.unicodeScalars.reduce(UInt32(0)) { $0 &+ $1.value } % 10)
        return (men.contains(personEmoji) ? 58 : 3) + n
    }
}

struct District: Codable, Hashable, Identifiable {
    let id: String
    let zh: String
    let name: String
    let emoji: String
    /// 元 to open it.
    let cost: Int
    let blurb: String
    let scenes: [Errand]
}

/// The city that ships with the app (Resources/city.json, built by scripts/build-course.py from scripts/city.txt).
struct CityMap: Codable {
    let districts: [District]

    var scenes: [Errand] { districts.flatMap { $0.scenes } }

    static let shared: CityMap = {
        guard let url = Bundle.main.url(forResource: "city", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let map = try? JSONDecoder().decode(CityMap.self, from: data) else {
            return CityMap(districts: [])
        }
        return map
    }()

    /// Errands of the district before must be done this many times over before the next one opens.
    static let scenesToMoveOn = 3
}

/// Decides whether what the recognizer heard is one of the answers a person would understand.
enum Ear {
    /// The syllables of a sentence without their tones: what the recognizer can be trusted on.
    static func keys(_ text: String) -> [String] {
        Pinyin.spokenSyllables(in: text).map { String($0.numbered.dropLast()) }
    }

    /// Length of the longest run of syllables the two share, in order.
    static func common(_ a: [String], _ b: [String]) -> Int {
        guard !a.isEmpty, !b.isEmpty else { return 0 }
        var row = [Int](repeating: 0, count: b.count + 1)
        for x in a {
            var diagonal = 0
            for j in 0..<b.count {
                let above = row[j + 1]
                row[j + 1] = x == b[j] ? diagonal + 1 : max(row[j + 1], row[j])
                diagonal = above
            }
        }
        return row[b.count]
    }

    /// An answer with … in it is open: only the written part has to be heard, with something of the player's own.
    static func isOpen(_ answer: String) -> Bool { answer.contains("…") }

    /// How well `heard` gets `answer` across, 0...1. Extra words around the answer are forgiven up to a point.
    static func score(heard: String, answer: String) -> Double {
        let h = keys(heard)
        let a = keys(answer.replacingOccurrences(of: "…", with: "，"))
        guard !h.isEmpty, !a.isEmpty else { return 0 }
        let hit = Double(common(a, h)) / Double(a.count)
        if isOpen(answer) {
            return h.count > a.count ? hit : hit * 0.6
        }
        let extra = h.count - a.count
        let allowed = max(2, a.count)
        let penalty = extra > allowed ? Double(extra - allowed) / Double(h.count) : 0
        return max(0, hit - penalty)
    }

    /// The accepted answer that fits best (the longer one when two fit equally).
    static func best(heard: String, among accept: [Phrase]) -> (index: Int, score: Double) {
        var best = (index: 0, score: 0.0)
        var bestLength = 0
        for (i, phrase) in accept.enumerated() {
            let s = score(heard: heard, answer: phrase.zh)
            let length = keys(phrase.zh).count
            if s > best.score + 0.001 || (abs(s - best.score) <= 0.001 && s > 0 && length > bestLength) {
                best = (i, s)
                bestLength = length
            }
        }
        return best
    }
}

/// The player's life in the city: money, which districts are open, how each errand went, and today's errands.
@MainActor
final class City: ObservableObject {
    static let shared = City()

    static let errandsPerDay = 3
    /// What help costs, in 元.
    static let wordsCost = 1
    static let meaningCost = 1
    static let hintCost = 2

    @Published private(set) var coins = 10
    /// Best result of each errand done, 1...3 stars.
    @Published private(set) var stars: [String: Int] = [:]
    @Published private(set) var opened: Set<String> = []
    /// The day today's errands were drawn for.
    @Published private(set) var day = ""
    @Published private(set) var errands: [String] = []
    @Published private(set) var doneToday: Set<String> = []
    @Published private(set) var daysPlayed = 0
    /// Red envelopes picked up in the street today.
    @Published private(set) var collected: Set<String> = []

    private struct Saved: Codable {
        var coins: Int
        var stars: [String: Int]
        var opened: [String]
        var day: String
        var errands: [String]
        var doneToday: [String]
        var daysPlayed: Int
        var collected: [String]?
    }

    private static var fileURL: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return dir.appendingPathComponent("city.json")
    }

    private init() {
        if let data = try? Data(contentsOf: Self.fileURL),
           let saved = try? JSONDecoder().decode(Saved.self, from: data) {
            coins = saved.coins
            stars = saved.stars
            opened = Set(saved.opened)
            day = saved.day
            errands = saved.errands
            doneToday = Set(saved.doneToday)
            daysPlayed = saved.daysPlayed
            collected = Set(saved.collected ?? [])
        }
        if let first = CityMap.shared.districts.first { opened.insert(first.id) }
    }

    private func save() {
        let saved = Saved(coins: coins, stars: stars, opened: Array(opened), day: day, errands: errands,
                          doneToday: Array(doneToday), daysPlayed: daysPlayed, collected: Array(collected))
        let url = Self.fileURL
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(saved) {
            try? data.write(to: url, options: .atomic)
        }
    }

    // MARK: The day

    func scene(_ id: String) -> Errand? { CityMap.shared.scenes.first { $0.id == id } }

    var todaysErrands: [Errand] { errands.compactMap { scene($0) } }

    /// Draws the day's errands when a new day has begun.
    func beginDayIfNeeded() {
        let today = Study.dayKey()
        guard day != today || errands.isEmpty else { return }
        if day != today { daysPlayed += 1 }
        day = today
        doneToday = []
        collected = []
        errands = draw(Self.errandsPerDay, excluding: [])
        save()
    }

    /// One more errand for today, when the player wants to keep going.
    func addErrand() {
        let more = draw(1, excluding: Set(errands))
        if let id = more.first {
            errands.append(id)
        } else if let again = playable.filter({ doneToday.contains($0.id) }).randomElement() {
            // everything open has been played today: play one again
            doneToday.remove(again.id)
            errands.removeAll { $0 == again.id }
            errands.append(again.id)
        }
        save()
    }

    private var playable: [Errand] {
        CityMap.shared.districts.filter { opened.contains($0.id) }.flatMap { $0.scenes }
    }

    /// The next errand never done, then the ones whose phrases are due for review, so no day is the same.
    private func draw(_ count: Int, excluding: Set<String>) -> [String] {
        let pool = playable.filter { !excluding.contains($0.id) }
        var fresh = pool.filter { stars[$0.id] == nil }
        let due = Set(Study.shared.dueCards().map { $0.zh })
        var played = pool.filter { stars[$0.id] != nil }.shuffled().sorted { a, b in
            a.taught.filter { due.contains($0.zh) }.count > b.taught.filter { due.contains($0.zh) }.count
        }
        var picked: [String] = []
        if !fresh.isEmpty { picked.append(fresh.removeFirst().id) }
        while picked.count < count, !played.isEmpty { picked.append(played.removeFirst().id) }
        while picked.count < count, !fresh.isEmpty { picked.append(fresh.removeFirst().id) }
        return Array(picked.prefix(count))
    }

    // MARK: Money and results

    func earn(_ amount: Int) {
        guard amount > 0 else { return }
        coins += amount
        save()
    }

    /// A red envelope found in the street: 1 元, once.
    func collect(_ id: String) {
        guard collected.insert(id).inserted else { return }
        coins += 1
        save()
    }

    /// Pays for help. False (and nothing is paid) when there isn't enough.
    func spend(_ amount: Int) -> Bool {
        guard coins >= amount else { return false }
        coins -= amount
        save()
        return true
    }

    /// Records an errand that was seen through to the end.
    func finish(_ scene: Errand, stars earnedStars: Int, coins earned: Int) {
        stars[scene.id] = max(stars[scene.id] ?? 0, earnedStars)
        coins += earned
        if errands.contains(scene.id) { doneToday.insert(scene.id) }
        save()
        Study.shared.log(.errand)
    }

    var totalStars: Int { stars.values.reduce(0, +) }

    func starsEarned(in district: District) -> Int {
        district.scenes.reduce(0) { $0 + (stars[$1.id] ?? 0) }
    }

    func scenesDone(in district: District) -> Int {
        district.scenes.filter { stars[$0.id] != nil }.count
    }

    // MARK: Districts

    func isOpen(_ district: District) -> Bool { opened.contains(district.id) }

    /// The district that has to be known well enough before this one opens.
    func districtBefore(_ district: District) -> District? {
        let all = CityMap.shared.districts
        guard let i = all.firstIndex(of: district), i > 0 else { return nil }
        return all[i - 1]
    }

    /// Errands still to do in the district before, before this one can open.
    func errandsMissing(for district: District) -> Int {
        guard let before = districtBefore(district) else { return 0 }
        guard isOpen(before) else { return CityMap.scenesToMoveOn }
        return max(0, min(CityMap.scenesToMoveOn, before.scenes.count) - scenesDone(in: before))
    }

    func canOpen(_ district: District) -> Bool {
        !isOpen(district) && errandsMissing(for: district) == 0 && coins >= district.cost
    }

    func open(_ district: District) {
        guard canOpen(district), spend(district.cost) else { return }
        opened.insert(district.id)
        save()
    }

    /// How the city sees you, from the stars you have earned.
    var standing: String {
        switch totalStars {
        case ..<6: return "Newcomer"
        case ..<15: return "Familiar face"
        case ..<30: return "Regular"
        case ..<45: return "Neighbour"
        case ..<60: return "Local"
        default: return "One of us"
        }
    }

    /// TEMPORARY, for screenshots: a city some way in.
    func seedForScreenshots() {
        coins = 46
        let all = CityMap.shared.districts
        for d in all.prefix(2) { opened.insert(d.id) }
        for (i, s) in (all.first?.scenes ?? []).enumerated() where i != 2 { stars[s.id] = 3 - i % 2 }
        daysPlayed = 4
        day = Study.dayKey()
        errands = ["numbers", "hello", "shopping"]
        doneToday = ["hello"]
    }
}
