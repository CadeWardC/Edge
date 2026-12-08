import SwiftUI

/// Tone pairs: hear a two-syllable word and pick the tone of each syllable, or say one and have it checked.
/// Tones change next to each other, so pairs train the ear and the mouth better than single syllables.
/// The words are the two-syllable verbs and nouns of the lessons, the ones you have met first.
struct TonesView: View {
    enum Mode: String, CaseIterable, Identifiable {
        case hear = "Hear the tones"
        case say = "Say the tones"
        var id: String { rawValue }
    }

    @EnvironmentObject private var learner: Learner
    @EnvironmentObject private var coach: Coach
    @State private var mode: Mode = .hear
    @State private var word = Lexicon.ToneWord(zh: "你好", en: "hello")
    @State private var picks: [Int] = [0, 0]
    @State private var run = 0          // right answers in a row
    /// A different speaker for each word trains the ear to hear the tone, not one person's voice.
    @AppStorage("toneVoices") private var varyVoices = true
    @State private var speaker = Coach.voices.randomElement() ?? 3
    @State private var counted = false
    @State private var started = false

    private var voice: Int? { varyVoices ? speaker : nil }
    private var syllables: [Pinyin.Syllable] { Pinyin.spokenSyllables(in: word.zh) }
    private var checked: Bool { !picks.contains(0) }
    private var allRight: Bool { zip(picks, syllables).allSatisfy { $0 == $1.spokenTone } }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("Mode", selection: $mode) {
                    ForEach(Mode.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .padding()
                ScrollView {
                    VStack(spacing: 18) {
                        if mode == .hear { hearing } else { saying }
                    }
                    .padding(.horizontal)
                }
                VStack(spacing: 6) {
                    Text("\(learner.count(.tones)) today" + (run >= 3 ? " · \(run) right in a row" : ""))
                        .font(.footnote.monospacedDigit())
                        .foregroundStyle(.secondary)
                    BigButton(title: "Next word", prominent: mode == .say || checked) { next() }
                }
                .padding(.horizontal)
                .padding(.vertical, 10)
                .background(.bar)
            }
            .navigationTitle("Tones")
            .navigationBarTitleDisplayMode(.inline)
            .onAppear {
                if !started {
                    started = true
                    next()
                }
            }
            .onChange(of: mode) {
                coach.stop()
                coach.clearAttempt()
                next()
            }
            .onChange(of: coach.attempt) {
                // each word said in "Say the tones" counts once
                if mode == .say, !counted, let attempt = coach.attempt, attempt.target == word.zh {
                    counted = true
                    learner.log(.tones)
                }
            }
            .onDisappear { coach.stop() }
        }
    }

    // MARK: Hear the tones

    private var hearing: some View {
        VStack(spacing: 18) {
            Text("Which tones do you hear?").font(.headline)
            Button {
                Task { await coach.speak(word.zh, voice: voice) }
            } label: {
                Image(systemName: "speaker.wave.2.fill")
                    .font(.system(size: 34))
                    .frame(width: 96, height: 96)
                    .background(Color.accentColor.opacity(0.15), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Hear it again")
            Button("Slowly") { Task { await coach.speak(word.zh, slow: true, voice: voice) } }
                .font(.footnote)

            ForEach(Array(syllables.enumerated()), id: \.offset) { index, syllable in
                toneRow(index, syllable)
            }
            if ModelStore.isInstalled(.voice) {
                Toggle("A different voice each word", isOn: $varyVoices)
                    .font(.footnote)
            }

            if checked {
                VStack(spacing: 4) {
                    Label(allRight ? "Right" : "Not quite", systemImage: allRight ? "checkmark.circle.fill" : "xmark.circle.fill")
                        .font(.headline)
                        .foregroundStyle(allRight ? Color.green : Color.red)
                    Text(word.zh).font(.system(size: 40, weight: .semibold))
                    Text(syllables.map { $0.spokenMarked }.joined(separator: " ")).font(.title3)
                    Text(word.en).foregroundStyle(.secondary)
                    if syllables.contains(where: { $0.spokenTone != $0.dictionaryTone }) {
                        Text("Written \(Pinyin.romanize(word.zh)). Next to this neighbour the tone changes, and this is how it is said.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                }
                .padding(.top, 4)
            }
        }
        .task(id: word.zh) {
            if started, mode == .hear { await coach.speak(word.zh, voice: voice) }
        }
    }

    private func toneRow(_ index: Int, _ syllable: Pinyin.Syllable) -> some View {
        let base = String(syllable.numbered.dropLast())
        return VStack(spacing: 6) {
            Text(index == 0 ? "First syllable" : "Second syllable").font(.caption).foregroundStyle(.secondary)
            HStack(spacing: 8) {
                ForEach(1...4, id: \.self) { tone in
                    Button {
                        guard !checked, picks.indices.contains(index) else { return }
                        picks[index] = tone
                        if checked { score() }
                    } label: {
                        VStack(spacing: 2) {
                            Text(Pinyin.marked(base + String(tone))).font(.title3)
                            Text(TonesView.shapes[tone - 1]).font(.caption2).foregroundStyle(.secondary)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(toneColor(index, tone, syllable.spokenTone), in: RoundedRectangle(cornerRadius: 12))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private static let shapes = ["1 high", "2 rising", "3 low", "4 falling"]

    private func toneColor(_ index: Int, _ tone: Int, _ rightTone: Int) -> Color {
        let picked = picks.indices.contains(index) && picks[index] == tone
        if checked {
            if tone == rightTone { return Color.green.opacity(0.3) }
            if picked { return Color.red.opacity(0.3) }
        } else if picked {
            return Color.accentColor.opacity(0.3)
        }
        return Color(.secondarySystemBackground)
    }

    private func score() {
        learner.log(.tones)
        run = allRight ? run + 1 : 0
    }

    // MARK: Say the tones

    private var saying: some View {
        VStack(spacing: 12) {
            Text("Say this word").font(.headline)
            Text(word.zh).font(.system(size: 46, weight: .semibold))
            Text(Pinyin.romanize(word.zh)).font(.title3).foregroundStyle(.secondary)
            Text(word.en)
            PracticeControls(text: word.zh)
                .padding(.top, 6)
            Text("Green syllables had the right tone. The check is a rough guide: it only marks a tone wrong when it is fairly sure.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
    }

    private func next() {
        coach.stop()
        coach.clearAttempt()
        speaker = Coach.voices.filter { $0 != speaker }.randomElement() ?? speaker
        // words from the lessons so far first; all of them when there are too few
        let all = Lexicon.shared.toneWords.filter { $0 != word }
        let met = all.filter { learner.familiarity($0.zh) > 0 }
        word = (met.count >= 8 ? met : all).randomElement() ?? word
        picks = [Int](repeating: 0, count: max(1, Pinyin.spokenSyllables(in: word.zh).count))
        counted = false
    }
}
