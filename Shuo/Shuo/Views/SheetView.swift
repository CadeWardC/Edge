import SwiftUI

/// One vocab sheet: Chinese on the left, English on the right. Either side can be covered and shown again row by
/// row, like folding a paper sheet. From here: a quiz on its words, or its verbs in sentences.
struct SheetView: View {
    enum Cover: String, CaseIterable, Identifiable {
        case none = "Show all"
        case english = "Hide English"
        case chinese = "Hide Chinese"
        var id: String { rawValue }
    }

    let sheet: Sheet
    @EnvironmentObject private var learner: Learner
    @EnvironmentObject private var coach: Coach
    @State private var cover: Cover = .none
    @State private var revealed: Set<String> = []
    @State private var quiz: WordQuiz?
    @State private var session: LessonPlan?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Picker("Cover", selection: $cover) {
                    ForEach(Cover.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                Text(hint)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                section("Verbs", sheet.verbs)
                if !sheet.nouns.isEmpty { section("Nouns", sheet.nouns) }
            }
            .padding()
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 8) {
                BigButton(title: "Quiz these words") { quiz = WordQuiz.forSheet(sheet) }
                BigButton(title: "Practise in sentences", prominent: false) {
                    session = LessonBuilder().practice(sheet: sheet)
                }
            }
            .padding(.horizontal)
            .padding(.vertical, 10)
            .background(.bar)
        }
        .navigationTitle("Sheet \(sheet.number)")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: cover) { revealed = [] }
        .onDisappear { coach.stop() }
        .fullScreenCover(item: $quiz) { WordQuizView(quiz: $0) }
        .fullScreenCover(item: $session) { SessionView(plan: $0) }
    }

    private var hint: String {
        switch cover {
        case .none: return "Tap a word to hear it."
        case .english: return "Say what each word means, then tap the row to check."
        case .chinese: return "Say each word in Chinese, then tap the row to check and hear it."
        }
    }

    private func section(_ title: String, _ words: [Word]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title.uppercased())
                .font(.caption.bold())
                .foregroundStyle(.secondary)
                .padding(.bottom, 6)
            VStack(spacing: 0) {
                ForEach(Array(words.enumerated()), id: \.element.id) { index, word in
                    row(word)
                    if index < words.count - 1 { Divider().padding(.leading, 12) }
                }
            }
            .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
        }
    }

    private func row(_ word: Word) -> some View {
        let shown = revealed.contains(word.zh)
        let hideChinese = cover == .chinese && !shown
        let hideEnglish = cover == .english && !shown
        return HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(word.zh).font(.title2.weight(.medium))
                Text(word.pinyin).font(.subheadline).foregroundStyle(.secondary)
            }
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .frame(width: 118, alignment: .leading)
            .covered(hideChinese)
            Text(word.en)
                .frame(maxWidth: .infinity, alignment: .leading)
                .covered(hideEnglish)
            if (learner.state(word)?.reps ?? 0) >= 2 {
                Image(systemName: "checkmark").font(.caption.bold()).foregroundStyle(.green)
            }
            Image(systemName: "speaker.wave.2")
                .font(.footnote)
                .foregroundStyle(.tertiary)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .contentShape(Rectangle())
        .onTapGesture { tap(word, hidden: hideChinese || hideEnglish) }
        .accessibilityElement(children: .combine)
    }

    private func tap(_ word: Word, hidden: Bool) {
        if hidden {
            revealed.insert(word.zh)
            // hearing it is part of the answer when the Chinese was covered
            if cover == .chinese { Task { await coach.speak(word.zh) } }
        } else {
            Task { await coach.speak(word.zh) }
        }
    }
}

private extension View {
    /// Hides the content behind a grey bar of the same size.
    func covered(_ hidden: Bool) -> some View {
        self
            .opacity(hidden ? 0 : 1)
            .overlay {
                if hidden {
                    RoundedRectangle(cornerRadius: 6).fill(Color(.systemGray4))
                }
            }
            .accessibilityHidden(hidden)
    }
}
