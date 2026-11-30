import Foundation

/// A word or sentence to learn.
struct Phrase: Codable, Hashable, Identifiable {
    let zh: String
    let en: String

    var id: String { zh }
    var pinyin: String { Pinyin.romanize(zh) }
}

struct Lesson: Codable, Hashable, Identifiable {
    let id: String
    let title: String
    /// What the learner will be able to do after it.
    let goal: String
    /// One pattern or word explained in English.
    let note: String
    let items: [Phrase]
}

struct CourseUnit: Codable, Hashable, Identifiable {
    let title: String
    let lessons: [Lesson]

    var id: String { title }
}

struct StoryQuestion: Codable, Hashable {
    let q: String
    let options: [String]
    /// Index of the right option.
    let answer: Int
}

/// A short text to listen to, with questions about it.
struct Story: Codable, Hashable, Identifiable {
    let id: String
    let title: String
    let english: String
    let lines: [Phrase]
    let questions: [StoryQuestion]
}

/// The course that ships with the app (Resources/course.json, built by scripts/build-course.py).
struct Course: Codable {
    let units: [CourseUnit]
    let stories: [Story]
    /// Two-syllable words for the tone drills.
    let toneWords: [Phrase]

    var lessons: [Lesson] { units.flatMap { $0.lessons } }

    static let shared: Course = {
        guard let url = Bundle.main.url(forResource: "course", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let course = try? JSONDecoder().decode(Course.self, from: data) else {
            return Course(units: [], stories: [], toneWords: [])
        }
        return course
    }()
}
