import SwiftUI

/// Finds where to start: a few sentences from each stretch of the teaching order, going on until they get too hard.
struct PlacementView: View {
    @EnvironmentObject private var learner: Learner
    @EnvironmentObject private var coach: Coach
    @Environment(\.dismiss) private var dismiss

    private enum Phase { case welcome, asking, result }

    @State private var phase: Phase = .welcome
    @State private var step = 0
    @State private var questions: [Exercise] = []
    @State private var index = 0
    @State private var picked: Int?
    @State private var unsure = false
    @State private var rightInStep = 0
    /// Entries of the teaching order the learner already knows.
    @State private var placedAfter = 0

    private var builder: LessonBuilder { LessonBuilder() }
    private var current: Exercise? { questions.indices.contains(index) ? questions[index] : nil }
    private var answered: Bool { picked != nil || unsure }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollView {
                    VStack(spacing: 18) {
                        switch phase {
                        case .welcome: welcome
                        case .asking: asking
                        case .result: result
                        }
                    }
                    .padding()
                }
                bottom
                    .padding(.horizontal)
                    .padding(.vertical, 10)
                    .background(.bar)
            }
            .navigationTitle("Where to start")
            .navigationBarTitleDisplayMode(.inline)
        }
        .interactiveDismissDisabled()
        .onDisappear { coach.stop() }
    }

    private var welcome: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("你好！").font(.system(size: 44, weight: .bold))
            Text("Shuō teaches Mandarin through its most useful verbs: one verb at a time, every way it is used, in sentences made fresh each time.")
            Text("If you already know some Chinese, a quick check finds where to start. It shows sentences that get harder and stops when they get too hard. Otherwise start from the first verb.")
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 20)
    }

    @ViewBuilder private var asking: some View {
        if let exercise = current {
            VStack(spacing: 16) {
                Text("Part \(step + 1) · question \(index + 1) of \(questions.count)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text("What does it mean?").font(.headline)
                SentenceText(sentence: exercise.sentence, pinyin: answered ? .all : .none, size: 32)
                HearButton(text: exercise.sentence.zh, size: 60)
                ChoiceList(options: exercise.options, answer: exercise.answer, picked: $picked) { choice in
                    if choice == exercise.answer { rightInStep += 1 }
                }
                .disabled(unsure)
                if !answered {
                    Button("I don't know") { unsure = true }
                        .font(.subheadline)
                } else if unsure {
                    Text(exercise.sentence.en).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
            }
            .id(exercise.id)
        }
    }

    private var result: some View {
        let track = Lexicon.shared.track
        let nextVerb = track.dropFirst(placedAfter).first { $0.hasPrefix("v:") }.map { String($0.dropFirst(2)) }
        return VStack(spacing: 14) {
            Image(systemName: "flag.checkered").font(.system(size: 50)).foregroundStyle(Color.accentColor)
            Text(placedAfter == 0 ? "You start at the beginning" : "You start \(placedAfter) steps in")
                .font(.title.bold())
                .multilineTextAlignment(.center)
            if placedAfter > 0 {
                Text("Everything before that counts as known. It will come up in review over the next few days, and anything you miss there gets taught properly.")
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
            if let nextVerb {
                Text("Your first new verb: \(nextVerb)").font(.headline)
            }
        }
        .padding(.top, 40)
    }

    @ViewBuilder private var bottom: some View {
        switch phase {
        case .welcome:
            VStack(spacing: 8) {
                BigButton(title: "Check what I know") { begin() }
                BigButton(title: "I'm new to Mandarin", prominent: false) { finish(after: 0) }
            }
        case .asking:
            BigButton(title: "Next") { advance() }
                .disabled(!answered)
        case .result:
            BigButton(title: "Start learning") { dismiss() }
        }
    }

    private func begin() {
        step = 0
        placedAfter = 0
        load()
    }

    private func load() {
        questions = builder.placementQuestions(step: step)
        index = 0
        rightInStep = 0
        picked = nil
        unsure = false
        if questions.isEmpty {
            finish(after: placedAfter)
        } else {
            phase = .asking
        }
    }

    private func advance() {
        coach.stop()
        picked = nil
        unsure = false
        index += 1
        guard index >= questions.count else { return }
        // a part is passed with at most one miss
        if rightInStep >= max(1, questions.count - 1) {
            placedAfter = min(Lexicon.shared.track.count, (step + 1) * LessonBuilder.placementStep)
            step += 1
            if step < builder.placementSteps {
                load()
                return
            }
        }
        finish(after: placedAfter)
    }

    private func finish(after count: Int) {
        placedAfter = count
        learner.place(after: count)
        phase = .result
    }
}
