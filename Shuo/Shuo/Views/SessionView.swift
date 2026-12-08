import SwiftUI

/// Plays a lesson, a review or a practice round: an opening card, then one exercise at a time, then a summary.
struct SessionView: View {
    let plan: LessonPlan
    @EnvironmentObject private var learner: Learner
    @EnvironmentObject private var coach: Coach
    @Environment(\.dismiss) private var dismiss

    @State private var queue: [Exercise] = []
    /// -1 is the opening card; past the end is the summary.
    @State private var index = -1
    @State private var answered = false
    @State private var wasRight = false
    @State private var picked: Int?
    /// Indices into the current exercise's tiles, in the order they were tapped.
    @State private var chosen: [Int] = []
    @State private var right = 0
    @State private var asked = 0
    @State private var repeated: Set<UUID> = []
    @State private var saved = false
    /// Set when the learner says they can't talk now: speaking exercises become tile exercises.
    @State private var quiet = false

    private var hasIntro: Bool { plan.kind == .verb || plan.kind == .pattern || plan.kind == .catchUp }
    private var current: Exercise? { queue.indices.contains(index) ? queue[index] : nil }
    private var done: Bool { index >= queue.count && !queue.isEmpty }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ProgressView(value: Double(min(max(index, 0), queue.count)), total: Double(max(queue.count, 1)))
                    .padding(.horizontal)
                    .padding(.top, 8)
                ScrollView {
                    VStack(spacing: 18) {
                        if queue.isEmpty {
                            empty
                        } else if index < 0 {
                            intro
                        } else if let exercise = current {
                            ExerciseView(exercise: exercise, answered: $answered, wasRight: $wasRight, picked: $picked,
                                         chosen: $chosen, quiet: quiet, onAnswer: answer, onQuiet: goQuiet)
                                .id(exercise.id)
                        } else {
                            summary
                        }
                    }
                    .padding()
                }
                bottom
                    .padding(.horizontal)
                    .padding(.vertical, 10)
                    .background(.bar)
            }
            .navigationTitle(plan.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { close() } label: { Image(systemName: "xmark") }
                        .accessibilityLabel("Close")
                }
            }
        }
        .onAppear {
            guard queue.isEmpty else { return }
            queue = plan.exercises
            index = hasIntro ? -1 : 0
        }
        .onDisappear { coach.stop() }
        .interactiveDismissDisabled()
    }

    // MARK: Opening card

    private var empty: some View {
        VStack(spacing: 12) {
            Image(systemName: "checkmark.circle").font(.system(size: 50)).foregroundStyle(.green)
            Text("Nothing to do here yet").font(.title2.bold())
            Text("Finish a lesson first; what you learn comes back here.")
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(.top, 50)
    }

    @ViewBuilder private var intro: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let verb = plan.verb {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(verb.zh).font(.system(size: 60, weight: .bold))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Pinyin.romanize(verb.zh)).font(.title3).foregroundStyle(.secondary)
                        Text(verb.gloss).font(.title3)
                    }
                    Spacer(minLength: 0)
                    Button { Task { await coach.speak(verb.zh) } } label: {
                        Image(systemName: "speaker.wave.2.fill")
                            .frame(width: 44, height: 44)
                            .background(Color(.secondarySystemBackground), in: Circle())
                    }
                    .buttonStyle(.plain)
                }
                if plan.newUses.count > 1 {
                    Text("One verb, \(plan.newUses.count) uses. Watch what comes after it: that tells you which meaning it has.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            } else if let pattern = plan.pattern {
                Text(pattern.title).font(.largeTitle.bold())
                note(pattern.note)
            } else {
                Text("More uses of verbs you know").font(.title.bold())
                Text("These needed a pattern you have now learned.").foregroundStyle(.secondary)
            }
            if learner.lessons == 0, plan.pattern == nil, let svo = Lexicon.shared.patterns.first(where: { $0.id == "svo" }) {
                note(svo.note)
            }
            ForEach(Array(plan.examples.enumerated()), id: \.offset) { i, example in
                exampleCard(example, use: plan.newUses.indices.contains(i) ? plan.newUses[i] : nil)
            }
            if !plan.newNouns.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Label("New words", systemImage: "plus.circle").font(.caption.bold()).foregroundStyle(.secondary)
                    ForEach(plan.newNouns, id: \.self) { noun in
                        HStack(spacing: 8) {
                            Text(noun).font(.title3)
                            Text(Pinyin.romanize(noun)).foregroundStyle(.secondary)
                            Text(Lexicon.shared.nouns[noun]?.gloss ?? Lexicon.shared.glosses[noun] ?? "")
                            Spacer(minLength: 0)
                        }
                        .contentShape(Rectangle())
                        .onTapGesture { Task { await coach.speak(noun) } }
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func note(_ text: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Label("How it works", systemImage: "lightbulb").font(.caption.bold()).foregroundStyle(.secondary)
            Text(text)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.yellow.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
    }

    private func exampleCard(_ example: Sentence, use: Lexicon.Use?) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let use {
                HStack(spacing: 8) {
                    Text(use.phrase).font(.headline)
                    Text(use.gloss).font(.subheadline).foregroundStyle(.secondary)
                }
            }
            HStack(alignment: .center, spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(example.zh).font(.title3)
                    Text(example.pinyin).font(.footnote).foregroundStyle(.secondary)
                    Text(example.en).font(.subheadline)
                }
                Spacer(minLength: 4)
                Button { Task { await coach.speak(example.zh) } } label: {
                    Image(systemName: "speaker.wave.2.fill")
                }
                .buttonStyle(.borderless)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
    }

    // MARK: Summary

    private var summary: some View {
        VStack(spacing: 14) {
            Image(systemName: "checkmark.seal.fill").font(.system(size: 60)).foregroundStyle(.green)
            Text(plan.kind == .review ? "Review done" : (plan.kind == .practice ? "Practice done" : "Lesson done"))
                .font(.largeTitle.bold())
            if asked > 0 {
                Text("\(right) of \(asked) right").foregroundStyle(.secondary)
            }
            if !plan.newUses.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(plan.newUses) { use in
                        HStack(spacing: 8) {
                            Text(use.phrase).font(.headline)
                            Text(use.gloss).font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                Text("These come back in review, each time in a sentence you haven't seen.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            } else if let pattern = plan.pattern {
                Text("\(pattern.title) is now part of your sentences.")
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        .padding(.top, 40)
    }

    // MARK: Moving on

    @ViewBuilder private var bottom: some View {
        if queue.isEmpty {
            BigButton(title: "Close") { close() }
        } else if index < 0 {
            BigButton(title: "Start") { advance() }
        } else if let exercise = current {
            if exercise.kind == .meet {
                BigButton(title: "Next") {
                    learner.sawWords(exercise.sentence)
                    advance()
                }
            } else if !answered, exercise.kind == .tiles || exercise.kind == .dictation || (exercise.kind == .speak && quiet) {
                BigButton(title: "Check") { checkTiles(exercise) }
                    .disabled(chosen.isEmpty)
            } else {
                BigButton(title: answered ? (wasRight ? "Next" : "Got it") : "Next") { advance() }
                    .disabled(!answered)
            }
        } else {
            BigButton(title: "Done") { close() }
        }
    }

    private func checkTiles(_ exercise: Exercise) {
        let built = chosen.compactMap { exercise.tiles.indices.contains($0) ? exercise.tiles[$0].zh : nil }.joined()
        answer(built == exercise.sentence.spoken)
        Task { await coach.speak(exercise.sentence.zh) }
    }

    /// Records an answer. Nil means the exercise was skipped and counts for nothing.
    private func answer(_ isRight: Bool?) {
        guard let exercise = current, !answered else { return }
        answered = true
        guard let isRight else {
            wasRight = true
            return
        }
        wasRight = isRight
        asked += 1
        if isRight {
            right += 1
            learner.sawWords(exercise.sentence)
        } else if !repeated.contains(exercise.id) {
            // a miss comes round once more at the end
            let copy = Exercise(kind: exercise.kind, sentence: exercise.sentence, options: exercise.options,
                                answer: exercise.answer, tiles: exercise.tiles.shuffled(), credit: [],
                                verbIndex: exercise.verbIndex)
            repeated.insert(copy.id)
            queue.append(copy)
        }
        learner.record(exercise.credit, right: isRight)
    }

    private func goQuiet() {
        quiet = true
        chosen = []
    }

    private func advance() {
        coach.stop()
        coach.clearAttempt()
        answered = false
        wasRight = false
        picked = nil
        chosen = []
        index += 1
        if index >= queue.count { finish() }
    }

    private func finish() {
        guard !saved else { return }
        saved = true
        switch plan.kind {
        case .verb, .pattern, .catchUp:
            learner.learn(uses: plan.newUses, pattern: plan.pattern, nouns: plan.newNouns, trackEntry: plan.trackEntry,
                          catchUp: plan.kind == .catchUp)
        case .review, .practice:
            learner.log(.review, max(1, asked))
        }
    }

    private func close() {
        coach.stop()
        dismiss()
    }
}

/// One exercise. The session owns the answer state so its bottom button can act on it.
private struct ExerciseView: View {
    let exercise: Exercise
    @Binding var answered: Bool
    @Binding var wasRight: Bool
    @Binding var picked: Int?
    @Binding var chosen: [Int]
    let quiet: Bool
    let onAnswer: (Bool?) -> Void
    let onQuiet: () -> Void
    @EnvironmentObject private var coach: Coach

    private var sentence: Sentence { exercise.sentence }
    /// Speaking turns into tiles when the learner can't talk.
    private var kind: ExerciseKind { exercise.kind == .speak && quiet ? .tiles : exercise.kind }

    var body: some View {
        VStack(spacing: 16) {
            switch kind {
            case .meet: meet
            case .listen: listen
            case .read: read
            case .tiles: tiles(showEnglish: true)
            case .dictation: tiles(showEnglish: false)
            case .whichUse: whichUse
            case .cloze: cloze
            case .speak: speak
            }
        }
        .padding(.top, 8)
        .task(id: exercise.id) {
            if kind == .meet || kind == .listen || kind == .dictation { await coach.speak(sentence.zh) }
        }
        .onChange(of: coach.attempt) {
            // a spoken answer: right when most of the sentence was heard
            guard kind == .speak, !answered, let attempt = coach.attempt, attempt.target == sentence.zh else { return }
            onAnswer(attempt.match >= 0.75)
        }
    }

    private func heading(_ text: String) -> some View {
        Text(text).font(.headline).multilineTextAlignment(.center)
    }

    private var answerCard: some View {
        VStack(spacing: 6) {
            Label(wasRight ? "Right" : "Not quite", systemImage: wasRight ? "checkmark.circle.fill" : "xmark.circle.fill")
                .font(.headline)
                .foregroundStyle(wasRight ? Color.green : Color.red)
            SentenceText(sentence: sentence, pinyin: .all, size: 26)
            Text(sentence.en).font(.subheadline).multilineTextAlignment(.center)
            Button { Task { await coach.speak(sentence.zh) } } label: {
                Label("Hear it", systemImage: "speaker.wave.2").font(.footnote)
            }
            .buttonStyle(.borderless)
        }
        .padding(12)
        .frame(maxWidth: .infinity)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
    }

    // MARK: Meet

    private var meet: some View {
        VStack(spacing: 14) {
            Label("New", systemImage: "sparkles").font(.caption.bold()).foregroundStyle(.secondary)
            SentenceText(sentence: sentence, pinyin: exercise.isNew ? .all : .byFamiliarity, size: sentence.spoken.count > 9 ? 30 : 38)
            Text(sentence.en).font(.title3).multilineTextAlignment(.center)
            Text("Tap a word to see what it means.").font(.caption).foregroundStyle(.tertiary)
            PracticeControls(text: sentence.zh, syllables: sentence.syllables)
                .padding(.top, 4)
        }
    }

    // MARK: Pick the meaning

    private var listen: some View {
        VStack(spacing: 16) {
            heading("Listen. What does it mean?")
            HearButton(text: sentence.zh)
            ChoiceList(options: exercise.options, answer: exercise.answer, picked: $picked) { onAnswer($0 == exercise.answer) }
            if answered { answerCard }
        }
    }

    private var read: some View {
        VStack(spacing: 16) {
            heading("What does it mean?")
            SentenceText(sentence: sentence, pinyin: .none, size: 32)
            HearButton(text: sentence.zh, size: 60)
            ChoiceList(options: exercise.options, answer: exercise.answer, picked: $picked) { onAnswer($0 == exercise.answer) }
        }
    }

    // MARK: Tiles

    private func tiles(showEnglish: Bool) -> some View {
        VStack(spacing: 16) {
            if showEnglish {
                heading("Say it in Chinese")
                Text(sentence.en).font(.title3).multilineTextAlignment(.center)
            } else {
                heading("Listen and build the sentence")
                HearButton(text: sentence.zh)
            }
            FlowLayout(spacing: 8) {
                ForEach(chosen, id: \.self) { i in
                    if exercise.tiles.indices.contains(i) {
                        tile(exercise.tiles[i].zh, filled: true) {
                            guard !answered else { return }
                            chosen.removeAll { $0 == i }
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .padding(10)
            .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
            if !answered {
                FlowLayout(spacing: 8) {
                    ForEach(Array(exercise.tiles.enumerated()), id: \.offset) { i, t in
                        tile(t.zh, filled: false) {
                            if !chosen.contains(i) { chosen.append(i) }
                        }
                        .opacity(chosen.contains(i) ? 0.2 : 1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                answerCard
            }
        }
    }

    private func tile(_ text: String, filled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(text)
                .font(.title3)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(filled ? Color.accentColor.opacity(0.18) : Color(.tertiarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Color.secondary.opacity(0.3)))
        }
        .buttonStyle(.plain)
    }

    // MARK: The verb

    private var verbText: String {
        guard let i = exercise.verbIndex, sentence.tokens.indices.contains(i) else { return sentence.verb }
        return sentence.tokens[i].zh
    }

    private var whichUse: some View {
        VStack(spacing: 16) {
            heading("What does \(verbText) mean here?")
            SentenceText(sentence: sentence, highlight: exercise.verbIndex, size: 32)
            HearButton(text: sentence.zh, size: 56)
            ChoiceList(options: exercise.options, answer: exercise.answer, picked: $picked) { onAnswer($0 == exercise.answer) }
            if answered { answerCard }
        }
    }

    private var cloze: some View {
        VStack(spacing: 16) {
            heading("Which verb belongs here?")
            SentenceText(sentence: sentence, blank: answered ? nil : exercise.verbIndex, size: 32)
            Text(sentence.en).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
            ChoiceList(options: exercise.options, answer: exercise.answer, picked: $picked, large: true) { i in
                onAnswer(i == exercise.answer)
                Task { await coach.speak(sentence.zh) }
            }
        }
    }

    // MARK: Speak

    private var speak: some View {
        VStack(spacing: 16) {
            heading("Say it in Chinese")
            Text(sentence.en).font(.title3).multilineTextAlignment(.center)
            if !answered {
                SayButton(text: sentence.zh, syllables: sentence.syllables, size: 84)
                CoachStatus()
                HStack(spacing: 24) {
                    Button("Show the answer") { onAnswer(false) }
                    Button("I can't talk now") { onQuiet() }
                }
                .font(.footnote)
            } else {
                if let attempt = coach.attempt, attempt.target == sentence.zh { AttemptView(attempt: attempt) }
                answerCard
            }
        }
    }
}
