import SwiftUI

/// One question about one word.
struct WordQuestion: Identifiable {
    enum Kind { case meaning, word, say }

    let id = UUID()
    let kind: Kind
    let word: Word
    var options: [String] = []
    var answer = 0
    /// A second go at a word that was missed; it doesn't count for the schedule again.
    var isRepeat = false
}

/// A short quiz on a list of words: pick the meaning, pick the word, say it aloud.
struct WordQuiz: Identifiable {
    let id = UUID()
    let title: String
    /// The sheet this quiz finishes, if it is a sheet's own quiz.
    let sheet: Int?
    let words: [Word]
    let questions: [WordQuestion]

    private static func label(_ word: Word) -> String { word.zh + "   " + word.pinyin }

    static func question(_ kind: WordQuestion.Kind, _ word: Word, sheet: Int?) -> WordQuestion {
        var q = WordQuestion(kind: kind, word: word)
        guard kind != .say else { return q }
        let wrong = Sheets.shared.others(than: word, near: sheet ?? Sheets.shared.sheet(of: word))
        let right = kind == .meaning ? word.en : label(word)
        let options = (wrong.map { kind == .meaning ? $0.en : label($0) } + [right]).shuffled()
        q.options = options
        q.answer = options.firstIndex(of: right) ?? 0
        return q
    }

    /// A sheet's quiz: every word both ways round, and a few to say aloud.
    static func forSheet(_ sheet: Sheet) -> WordQuiz {
        let words = sheet.words
        var questions = words.shuffled().map { question(.meaning, $0, sheet: sheet.id) }
        questions += words.shuffled().map { question(.word, $0, sheet: sheet.id) }
        // one-syllable words are too short for the recognizer to be fair about
        let sayable = words.filter { $0.zh.count >= 2 }.shuffled().prefix(4)
        questions += sayable.map { question(.say, $0, sheet: sheet.id) }
        return WordQuiz(title: "Sheet \(sheet.number) quiz", sheet: sheet.id, words: words, questions: questions)
    }

    /// A review of words that are due: one question each.
    static func review(_ words: [Word]) -> WordQuiz {
        let questions = words.shuffled().enumerated().map { i, word in
            question(i % 2 == 0 ? .word : .meaning, word, sheet: nil)
        }
        return WordQuiz(title: "Review", sheet: nil, words: words, questions: questions)
    }
}

struct WordQuizView: View {
    let quiz: WordQuiz
    @EnvironmentObject private var learner: Learner
    @EnvironmentObject private var coach: Coach
    @Environment(\.dismiss) private var dismiss

    @State private var queue: [WordQuestion] = []
    @State private var index = 0
    @State private var picked: Int?
    @State private var answered = false
    @State private var right = 0
    @State private var asked = 0
    @State private var missed: [Word] = []
    /// The best go at the word being said, 0...1.
    @State private var best: Double = 0
    @State private var saved = false

    private var current: WordQuestion? { queue.indices.contains(index) ? queue[index] : nil }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ProgressView(value: Double(min(index, queue.count)), total: Double(max(queue.count, 1)))
                    .padding(.horizontal)
                    .padding(.top, 8)
                ScrollView {
                    VStack(spacing: 20) {
                        if let question = current {
                            questionView(question).id(question.id)
                        } else if !queue.isEmpty {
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
            .navigationTitle(quiz.title)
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
            queue = quiz.questions
            learner.meet(quiz.words)
            hearIfNeeded()
        }
        .onChange(of: coach.attempt) {
            guard let attempt = coach.attempt, let question = current, question.kind == .say,
                  attempt.target == question.word.zh else { return }
            best = max(best, attempt.match)
            answered = true
        }
        .onDisappear { coach.stop() }
        .interactiveDismissDisabled()
    }

    // MARK: Questions

    @ViewBuilder private func questionView(_ question: WordQuestion) -> some View {
        let word = question.word
        switch question.kind {
        case .meaning:
            Text("What does it mean?").font(.subheadline).foregroundStyle(.secondary)
            wordCard(word)
            ChoiceList(options: question.options, answer: question.answer, picked: $picked) { choice in
                answer(choice == question.answer)
            }
        case .word:
            Text("Which word is it?").font(.subheadline).foregroundStyle(.secondary)
            Text(word.en)
                .font(.title.bold())
                .multilineTextAlignment(.center)
                .padding(.vertical, 12)
            ChoiceList(options: question.options, answer: question.answer, picked: $picked, large: true) { choice in
                answer(choice == question.answer)
                Task { await coach.speak(word.zh) }
            }
        case .say:
            Text("Say it aloud").font(.subheadline).foregroundStyle(.secondary)
            wordCard(word)
            Text(word.en).font(.title3)
            SayButton(text: word.zh)
            CoachStatus()
            if let attempt = coach.attempt, attempt.target == word.zh {
                AttemptView(attempt: attempt)
            }
        }
    }

    private func wordCard(_ word: Word) -> some View {
        VStack(spacing: 6) {
            Text(word.zh).font(.system(size: 56, weight: .bold))
            Text(word.pinyin).font(.title3).foregroundStyle(.secondary)
            Button { Task { await coach.speak(word.zh) } } label: {
                Image(systemName: "speaker.wave.2.fill")
                    .frame(width: 44, height: 44)
                    .background(Color(.secondarySystemBackground), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Hear it")
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
    }

    private var summary: some View {
        VStack(spacing: 14) {
            Image(systemName: "checkmark.seal.fill").font(.system(size: 60)).foregroundStyle(.green)
            Text(quiz.sheet == nil ? "Review done" : "Sheet done").font(.largeTitle.bold())
            if asked > 0 {
                Text("\(right) of \(asked) right").foregroundStyle(.secondary)
            }
            if !missed.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("WORTH ANOTHER LOOK").font(.caption.bold()).foregroundStyle(.secondary)
                    ForEach(missed) { word in
                        HStack(spacing: 10) {
                            Text(word.zh).font(.title3)
                            Text(word.pinyin).foregroundStyle(.secondary)
                            Spacer(minLength: 4)
                            Text(word.en).multilineTextAlignment(.trailing)
                        }
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
            }
            Text("These words come back for a quick review over the next days.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(.top, 40)
    }

    // MARK: Moving on

    @ViewBuilder private var bottom: some View {
        if let question = current {
            if question.kind == .say && !answered {
                BigButton(title: "Skip", prominent: false) { advance() }
            } else {
                BigButton(title: "Next") { advance() }
                    .disabled(!answered)
            }
        } else {
            BigButton(title: "Done") { close() }
        }
    }

    private func answer(_ isRight: Bool) {
        guard let question = current, !answered else { return }
        answered = true
        asked += 1
        if isRight {
            right += 1
        } else {
            if !missed.contains(question.word) { missed.append(question.word) }
            if !question.isRepeat {
                // a miss comes round once more at the end
                var again = WordQuiz.question(question.kind, question.word, sheet: quiz.sheet)
                again.isRepeat = true
                queue.append(again)
            }
        }
        if !question.isRepeat { learner.record([question.word.key], right: isRight) }
    }

    private func advance() {
        if let question = current, question.kind == .say, answered {
            // saying it only ever counts in the learner's favour: the recognizer can be wrong about a short word
            asked += 1
            if best >= 0.8 {
                right += 1
                learner.record([question.word.key], right: true)
            }
        }
        coach.stop()
        coach.clearAttempt()
        answered = false
        picked = nil
        best = 0
        index += 1
        if index >= queue.count { finish() } else { hearIfNeeded() }
    }

    /// A word shown in Chinese is also said, so the sound goes with the characters.
    private func hearIfNeeded() {
        guard let question = current, question.kind == .meaning else { return }
        let text = question.word.zh
        Task { await coach.speak(text) }
    }

    private func finish() {
        guard !saved else { return }
        saved = true
        if let sheet = quiz.sheet {
            learner.finish(sheet: sheet)
        } else {
            learner.log(.review, max(1, asked))
        }
    }

    private func close() {
        coach.stop()
        dismiss()
    }
}
