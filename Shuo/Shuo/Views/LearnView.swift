import SwiftUI

struct RootView: View {
    var body: some View {
        TabView {
            LearnView()
                .tabItem { Label("Words", systemImage: "list.bullet.rectangle") }
            WatchView()
                .tabItem { Label("Watch", systemImage: "play.rectangle") }
            StoriesView()
                .tabItem { Label("Listen", systemImage: "headphones") }
            ChatView()
                .tabItem { Label("Talk", systemImage: "bubble.left.and.bubble.right") }
        }
    }
}

/// Home: the vocab sheets in order, and the words that are due to come back.
struct LearnView: View {
    @EnvironmentObject private var learner: Learner
    @State private var quiz: WordQuiz?
    @State private var showSettings = false

    private let sheets = Sheets.shared.all

    /// Words due again: from the sheets, and words saved while watching.
    private var dueWords: [Word] {
        learner.dueKeys().compactMap {
            let zh = String($0.dropFirst(2))
            return Sheets.shared.byZh[zh] ?? SavedWords.shared.word(zh)?.word
        }
    }

    /// The first sheet that hasn't been quizzed.
    private var nextSheet: Int? { sheets.first { !learner.studied.contains($0.id) }?.id }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    stats
                    reviewCard
                    ForEach(sheets) { sheet in
                        NavigationLink {
                            SheetView(sheet: sheet)
                        } label: {
                            sheetRow(sheet)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding()
            }
            .navigationTitle("Shuō 说")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }
                }
            }
            .sheet(isPresented: $showSettings) { SettingsView() }
            .fullScreenCover(item: $quiz) { WordQuizView(quiz: $0) }
        }
    }

    private var stats: some View {
        HStack(spacing: 10) {
            stat("\(learner.streak)", learner.streak == 1 ? "day in a row" : "days in a row", "flame")
            stat("\(learner.metCount)", "words met", "character.book.closed")
            stat("\(learner.studied.count)/\(sheets.count)", "sheets", "doc.text")
        }
    }

    private func stat(_ value: String, _ label: String, _ icon: String) -> some View {
        VStack(spacing: 4) {
            Image(systemName: icon).foregroundStyle(Color.accentColor)
            Text(value).font(.title2.bold().monospacedDigit())
            Text(label).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 12)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder private var reviewCard: some View {
        let due = dueWords
        if !due.isEmpty {
            Button {
                quiz = WordQuiz.review(Array(due.prefix(15)))
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: "arrow.triangle.2.circlepath").font(.title3)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Review \(due.count) \(due.count == 1 ? "word" : "words")").font(.headline)
                        Text("Words from earlier sheets and videos that are due to come back").font(.caption)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.footnote)
                }
                .foregroundStyle(.white)
                .padding(14)
                .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 14))
            }
            .buttonStyle(.plain)
        }
    }

    private func sheetRow(_ sheet: Sheet) -> some View {
        let done = learner.studied.contains(sheet.id)
        let stuck = sheet.words.filter { (learner.state($0)?.reps ?? 0) >= 2 }.count
        return HStack(spacing: 12) {
            Image(systemName: done ? "checkmark.circle.fill" : "circle")
                .font(.title3)
                .foregroundStyle(done ? Color.green : Color.secondary)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 8) {
                    Text("Sheet \(sheet.number)").font(.headline)
                    if sheet.id == nextSheet {
                        Text("Next")
                            .font(.caption2.bold())
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(Color.accentColor.opacity(0.18), in: Capsule())
                            .foregroundStyle(Color.accentColor)
                    }
                }
                Text(sheet.words.map { $0.zh }.joined(separator: " "))
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 4)
            Text("\(stuck)/\(sheet.words.count)")
                .font(.footnote.monospacedDigit())
                .foregroundStyle(.secondary)
            Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
        }
        .padding(14)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
        .contentShape(Rectangle())
    }
}
