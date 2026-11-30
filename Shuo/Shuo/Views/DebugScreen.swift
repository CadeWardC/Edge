import SwiftUI

// TEMPORARY (screenshots in the simulator): removed again before this branch is finished
struct DebugScreen: View {
    let name: String
    private var step: Int { UserDefaults.standard.integer(forKey: "debugStep") }

    var body: some View {
        NavigationStack {
            switch name {
            case "lesson": LessonView(lesson: Course.shared.lessons[0], debugStep: step)
            case "tones": ToneTrainerView()
            case "stories": StoriesView()
            case "story": StoryView(story: Course.shared.stories[0], debugShowText: step > 0)
            case "deck": DeckView()
            case "review": ReviewView(debugStart: true)
            default: Text("?")
            }
        }
        .onAppear { DebugScreen.seedIfAsked() }
    }

    static func seedIfAsked() {
        let seed = UserDefaults.standard.integer(forKey: "debugSeed")
        guard seed > 0 else { return }
        Study.shared.debugSeed(reps: seed - 1)
        Conversation.shared.debugSeed()
    }
}

extension Study {
    func debugSeed(reps: Int) {
        guard let lesson = Course.shared.lessons.first else { return }
        debugSet(lesson.items.map {
            Card(zh: $0.zh, en: $0.en, due: Date().addingTimeInterval(-60), interval: 1, ease: 2.5, reps: reps, lapses: 0, added: Date())
        }, finished: lesson.id)
    }
}

extension Coach {
    func debugAttempt(_ target: String) {
        let tones = Pinyin.spokenSyllables(in: target).enumerated().map { i, s in
            ToneCheck(id: i, syllable: s, verdict: i % 3 == 1 ? .wrong(heard: 4) : .good)
        }
        debugSet(Attempt(target: target, heard: String(target.dropLast()), tones: tones, audio: [], match: 0.7))
    }
}
