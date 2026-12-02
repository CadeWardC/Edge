import SwiftUI

/// The course, unit by unit, plus lessons made on request about any topic.
struct LessonsView: View {
    @EnvironmentObject private var study: Study
    @State private var topic = ""
    @State private var making = false
    @State private var error: String?
    @AppStorage("usedTopicIdeas") private var usedIdeasRaw = ""

    private var usedIdeas: Set<String> { Set(usedIdeasRaw.split(separator: "|").map(String.init)) }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    TextField("A topic, e.g. at the gym", text: $topic)
                        .submitLabel(.go)
                        .onSubmit(make)
                    HStack {
                        Button("Make a lesson") { make() }
                            .disabled(topic.trimmingCharacters(in: .whitespaces).isEmpty || making)
                        if making { Spacer(); ProgressView() }
                    }
                    if let error { Text(error).font(.footnote).foregroundStyle(.orange) }
                    FlowLayout(spacing: 6) {
                        ForEach(ideas, id: \.self) { idea in
                            Button(idea) {
                                topic = idea
                                make()
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                            .disabled(making)
                        }
                    }
                    .padding(.vertical, 2)
                } header: {
                    Text("A lesson about anything")
                } footer: {
                    Text("Written for your level by the chat model you set up in Settings.")
                }

                if !study.myLessons.isEmpty {
                    Section("Your lessons") {
                        ForEach(study.myLessons) { lesson in
                            LessonLink(lesson: lesson)
                        }
                        .onDelete { offsets in
                            for lesson in offsets.map({ study.myLessons[$0] }) { study.delete(lesson) }
                        }
                    }
                }

                ForEach(Course.shared.units) { unit in
                    Section(unit.title) {
                        ForEach(unit.lessons) { lesson in
                            LessonLink(lesson: lesson)
                        }
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Lessons")
        }
    }

    /// A few topics not yet made into a lesson.
    private var ideas: [String] {
        let made = Set(study.myLessons.map { $0.title.lowercased() })
        return Array(LearningPath.topicIdeas.filter { !made.contains($0) && !usedIdeas.contains($0) }.prefix(6))
    }

    private func make() {
        let wanted = topic.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !wanted.isEmpty, !making else { return }
        making = true
        error = nil
        Task {
            do {
                let lesson = try await Generator.lesson(about: wanted)
                study.keep(lesson)
                if LearningPath.topicIdeas.contains(wanted) { usedIdeasRaw += (usedIdeasRaw.isEmpty ? "" : "|") + wanted }
                topic = ""
            } catch {
                self.error = error.localizedDescription
            }
            making = false
        }
    }
}

struct LessonLink: View {
    let lesson: Lesson
    @EnvironmentObject private var study: Study

    var body: some View {
        NavigationLink {
            LessonView(lesson: lesson)
        } label: {
            HStack(spacing: 12) {
                Image(systemName: study.finished.contains(lesson.id) ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(study.finished.contains(lesson.id) ? Color.green : Color.secondary)
                VStack(alignment: .leading, spacing: 2) {
                    Text(lesson.title)
                    Text(lesson.goal).font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}

/// One lesson: meet each phrase (hear it, say it), then a short listening quiz. Finishing puts the phrases in review.
struct LessonView: View {
    let lesson: Lesson
    @EnvironmentObject private var study: Study
    @EnvironmentObject private var coach: Coach
    @Environment(\.dismiss) private var dismiss

    /// 0 is the introduction, then one step per phrase, then the quiz questions, then the end.
    @State private var step = 0
    @State private var quiz: [QuizQuestion] = []
    @State private var picked: Int?
    @State private var right = 0
    @State private var added = 0

    struct QuizQuestion {
        let phrase: Phrase
        let options: [Phrase]
    }

    private var phraseCount: Int { lesson.items.count }
    private var lastStep: Int { phraseCount + quiz.count + 1 }

    var body: some View {
        VStack(spacing: 0) {
            ProgressView(value: Double(min(step, lastStep)), total: Double(max(lastStep, 1)))
                .padding(.horizontal)
                .padding(.top, 8)
            ScrollView {
                VStack(spacing: 18) {
                    if step == 0 {
                        intro
                    } else if step <= phraseCount {
                        PhraseCard(phrase: lesson.items[step - 1], autoPlay: true)
                            .padding(.top, 24)
                    } else if step < lastStep, quiz.indices.contains(step - phraseCount - 1) {
                        question(quiz[step - phraseCount - 1])
                    } else {
                        finishedView
                    }
                }
                .padding()
            }
            bottomButton
                .padding(.horizontal)
                .padding(.vertical, 10)
                .background(.bar)
        }
        .navigationTitle(lesson.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .onAppear { if quiz.isEmpty { quiz = Self.makeQuiz(lesson) } }
        .onDisappear { coach.stop() }
    }

    private var intro: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(lesson.title).font(.largeTitle.bold())
            Text(lesson.goal).font(.title3).foregroundStyle(.secondary)
            if !lesson.note.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Label("Pattern", systemImage: "lightbulb").font(.caption.bold()).foregroundStyle(.secondary)
                    Text(lesson.note)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
            }
            Text("\(phraseCount) things to say. Hear each one, say it back, and check your tones. A short listening quiz follows.")
                .font(.footnote)
                .foregroundStyle(.secondary)
            VStack(alignment: .leading, spacing: 8) {
                ForEach(lesson.items) { item in
                    VStack(alignment: .leading, spacing: 1) {
                        Text(item.zh)
                        Text(item.en).font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
            .padding(.top, 4)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func question(_ q: QuizQuestion) -> some View {
        VStack(spacing: 16) {
            Text("Listen. What does it mean?").font(.headline)
            Button {
                Task { await coach.speak(q.phrase.zh) }
            } label: {
                Image(systemName: "speaker.wave.2.fill")
                    .font(.system(size: 34))
                    .frame(width: 96, height: 96)
                    .background(Color.accentColor.opacity(0.15), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Hear it again")
            ForEach(Array(q.options.enumerated()), id: \.offset) { index, option in
                Button {
                    guard picked == nil else { return }
                    picked = index
                    if option == q.phrase { right += 1 }
                } label: {
                    Text(option.en)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .padding(.horizontal, 10)
                        .background(optionColor(index, option == q.phrase), in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
            }
            if picked != nil {
                VStack(spacing: 4) {
                    Text(q.phrase.zh).font(.title2)
                    Text(q.phrase.pinyin).foregroundStyle(.secondary)
                }
                .padding(.top, 6)
            }
        }
        .padding(.top, 12)
        .task(id: q.phrase.zh) { await coach.speak(q.phrase.zh) }
    }

    private func optionColor(_ index: Int, _ isRight: Bool) -> Color {
        guard let picked else { return Color(.secondarySystemBackground) }
        if isRight { return Color.green.opacity(0.3) }
        if index == picked { return Color.red.opacity(0.3) }
        return Color(.secondarySystemBackground)
    }

    private var finishedView: some View {
        VStack(spacing: 14) {
            Image(systemName: "checkmark.seal.fill").font(.system(size: 60)).foregroundStyle(.green)
            Text("Lesson done").font(.largeTitle.bold())
            if !quiz.isEmpty {
                Text("\(right) of \(quiz.count) right in the quiz").foregroundStyle(.secondary)
            }
            Text(added > 0
                 ? "\(added) phrases are now in your review. They come back just before you would forget them."
                 : "These phrases are already in your review.")
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
        }
        .padding(.top, 50)
    }

    @ViewBuilder private var bottomButton: some View {
        if step == 0 {
            BigButton(title: "Start") { advance() }
        } else if step <= phraseCount {
            BigButton(title: step < phraseCount ? "Next" : (quiz.isEmpty ? "Finish" : "Go to the quiz")) { advance() }
        } else if step < lastStep {
            BigButton(title: "Next") { advance() }
                .disabled(picked == nil)
        } else {
            BigButton(title: "Done") { dismiss() }
        }
    }

    private func advance() {
        coach.stop()
        coach.clearAttempt()
        picked = nil
        step += 1
        if step == lastStep {
            let before = study.cards.count
            study.finish(lesson)
            added = study.cards.count - before
        }
    }

    /// Up to four listening questions, each with the other phrases of the lesson as wrong answers.
    static func makeQuiz(_ lesson: Lesson) -> [QuizQuestion] {
        guard lesson.items.count >= 3 else { return [] }
        return lesson.items.shuffled().prefix(4).map { phrase in
            let others = lesson.items.filter { $0 != phrase }.shuffled().prefix(3)
            return QuizQuestion(phrase: phrase, options: (others + [phrase]).shuffled())
        }
    }
}
