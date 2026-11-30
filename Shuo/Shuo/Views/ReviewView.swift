import SwiftUI

/// Spaced review of every phrase learned: each comes back just before it would be forgotten.
/// Cards alternate between hearing the Chinese (what does it mean?) and seeing the English (say it in Chinese).
struct ReviewView: View {
    var debugStart = false   // TEMPORARY (screenshots in the simulator)
    @EnvironmentObject private var study: Study
    @EnvironmentObject private var coach: Coach
    @State private var queue: [Card] = []
    @State private var revealed = false
    @State private var answered = 0

    var body: some View {
        NavigationStack {
            Group {
                if let card = queue.first {
                    session(card)
                } else {
                    overview
                }
            }
            .navigationTitle("Review")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if !queue.isEmpty {
                    ToolbarItem(placement: .topBarLeading) {
                        Button("End") { end() }
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        Text("\(queue.count) left").font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
                    }
                }
            }
        }
        .onDisappear { if !queue.isEmpty { coach.stop() } }
        .onAppear {
            if debugStart, queue.isEmpty {
                DebugScreen.seedIfAsked()
                start()
                revealed = UserDefaults.standard.bool(forKey: "debugReveal")
            }
        }
    }

    // MARK: Before and after a session

    private var overview: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 10) {
                    if study.cards.isEmpty {
                        Text("Nothing to review yet").font(.title2.bold())
                        Text("Finish a lesson and its phrases land here. You can also add sentences from your conversations and stories.")
                            .foregroundStyle(.secondary)
                    } else if study.dueCount > 0 {
                        Text("\(study.dueCount) to review").font(.title2.bold())
                        Text("Half of them you hear and say what they mean; the other half you see in English and say in Chinese.")
                            .foregroundStyle(.secondary)
                        BigButton(title: "Start") { start() }
                            .padding(.top, 4)
                    } else {
                        Text("All caught up").font(.title2.bold())
                        if let next = study.nextDue {
                            Text("Next review \(next.formatted(.relative(presentation: .named))).")
                                .foregroundStyle(.secondary)
                        }
                    }
                    if answered > 0 {
                        Label("\(answered) answered just now", systemImage: "checkmark.circle")
                            .font(.footnote)
                            .foregroundStyle(.green)
                    }
                }
                .padding(.vertical, 6)
            }
            if !study.cards.isEmpty {
                Section {
                    NavigationLink("All \(study.cards.count) phrases") { DeckView() }
                }
            }
        }
    }

    private func start() {
        answered = 0
        revealed = false
        coach.clearAttempt()
        queue = Array(study.dueCards().prefix(Study.sessionSize))
    }

    private func end() {
        coach.stop()
        coach.clearAttempt()
        queue = []
    }

    // MARK: One card

    /// Cards that have been answered an even number of times are heard; the others are spoken.
    private func isListening(_ card: Card) -> Bool { card.reps % 2 == 0 }

    private func session(_ card: Card) -> some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(spacing: 18) {
                    if revealed {
                        PhraseCard(phrase: card.phrase)
                    } else if isListening(card) {
                        Text("Listen. What does it mean?").font(.headline)
                        Button {
                            Task { await coach.speak(card.zh) }
                        } label: {
                            Image(systemName: "speaker.wave.2.fill")
                                .font(.system(size: 34))
                                .frame(width: 96, height: 96)
                                .background(Color.accentColor.opacity(0.15), in: Circle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Hear it again")
                    } else {
                        Text("Say it in Chinese").font(.headline)
                        Text(card.en).font(.title2).multilineTextAlignment(.center)
                        SayButton(text: card.zh, size: 84)
                        CoachStatus()
                    }
                }
                .padding()
                .padding(.top, 24)
                .frame(maxWidth: .infinity)
            }
            Group {
                if revealed {
                    HStack(spacing: 8) {
                        ForEach(Grade.allCases) { grade in
                            Button {
                                answer(card, grade)
                            } label: {
                                VStack(spacing: 2) {
                                    Text(grade.title).font(.subheadline.weight(.semibold))
                                    Text(Study.intervalLabel(after: grade, for: card)).font(.caption2)
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 8)
                            }
                            .buttonStyle(.bordered)
                            .tint(gradeColor(grade))
                        }
                    }
                } else {
                    BigButton(title: "Show the answer", prominent: false) { reveal(card) }
                }
            }
            .padding(.horizontal)
            .padding(.vertical, 10)
            .background(.bar)
        }
        .task(id: card.zh + (isListening(card) ? "-hear" : "-say")) {
            if isListening(card) && !revealed { await coach.speak(card.zh) }
        }
        .onChange(of: coach.attempt) {
            // saying it shows the answer, with the tone check
            if !revealed, let attempt = coach.attempt, attempt.target == card.zh { revealed = true }
        }
    }

    private func gradeColor(_ grade: Grade) -> Color {
        switch grade {
        case .again: return .red
        case .hard: return .orange
        case .good: return .green
        case .easy: return .blue
        }
    }

    private func reveal(_ card: Card) {
        revealed = true
        if !isListening(card) {
            // they chose to see it instead of saying it: let them hear it
            Task { await coach.speak(card.zh) }
        }
    }

    private func answer(_ card: Card, _ grade: Grade) {
        coach.stop()
        coach.clearAttempt()
        let updated = study.grade(card.zh, grade)
        if !queue.isEmpty { queue.removeFirst() }
        // a missed card comes round again before the session ends
        if grade == .again, let updated { queue.append(updated) }
        answered += 1
        revealed = false
    }
}

/// Every phrase in review, soonest first; swipe to remove one.
struct DeckView: View {
    @EnvironmentObject private var study: Study
    @EnvironmentObject private var coach: Coach

    private var cards: [Card] { study.cards.values.sorted { $0.due < $1.due } }

    var body: some View {
        List {
            ForEach(cards) { card in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(card.zh)
                        Text(card.phrase.pinyin).font(.caption).foregroundStyle(.secondary)
                        Text(card.en).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 8)
                    Text(card.due <= Date() ? "due" : card.due.formatted(.relative(presentation: .named)))
                        .font(.caption2)
                        .foregroundStyle(card.due <= Date() ? Color.orange : Color.secondary)
                    Button {
                        Task { await coach.speak(card.zh) }
                    } label: {
                        Image(systemName: "speaker.wave.2.fill")
                    }
                    .buttonStyle(.borderless)
                }
            }
            .onDelete { offsets in
                for card in offsets.map({ cards[$0] }) { study.remove(card.zh) }
            }
        }
        .navigationTitle("Your phrases")
        .navigationBarTitleDisplayMode(.inline)
        .onDisappear { coach.stop() }
    }
}
