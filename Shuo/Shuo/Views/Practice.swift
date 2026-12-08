import SwiftUI

/// A generated sentence laid out word by word, with pinyin over each word. Pinyin fades as a word becomes familiar;
/// a tap on any word brings its pinyin back and shows what it means.
struct SentenceText: View {
    enum PinyinRule { case byFamiliarity, all, none }

    let sentence: Sentence
    var pinyin: PinyinRule = .byFamiliarity
    /// A word to mark (the verb a question is about).
    var highlight: Int?
    /// A word to leave out (the verb to fill in).
    var blank: Int?
    var size: CGFloat = 30
    @AppStorage("pinyinMode") private var pinyinMode = "auto"
    @EnvironmentObject private var learner: Learner
    @State private var picked: Int?

    var body: some View {
        let readings = Pinyin.syllables(words: sentence.tokens.map { (zh: $0.zh, py: $0.py) })
        VStack(spacing: 8) {
            FlowLayout(spacing: 3) {
                ForEach(Array(sentence.tokens.enumerated()), id: \.offset) { index, token in
                    wordView(index, token, index < readings.count ? Pinyin.written(readings[index]) : "")
                }
            }
            if let picked, sentence.tokens.indices.contains(picked), picked != blank, picked < readings.count {
                let token = sentence.tokens[picked]
                Text("\(token.zh)  \(Pinyin.written(readings[picked]))  ·  \(token.gloss)")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .onChange(of: sentence.id) { picked = nil }
    }

    private func shows(_ index: Int, _ token: Token) -> Bool {
        if token.isPunct || index == blank { return false }
        if picked == index { return true }
        switch pinyin {
        case .all: return true
        case .none: return false
        case .byFamiliarity:
            if pinyinMode == "always" { return true }
            if pinyinMode == "never" { return false }
            return learner.familiarity(token.zh) < 4
        }
    }

    private func wordView(_ index: Int, _ token: Token, _ reading: String) -> some View {
        VStack(spacing: 1) {
            Text(shows(index, token) ? reading : " ")
                .font(.system(size: max(11, size * 0.42)))
                .foregroundStyle(.secondary)
            if index == blank {
                Text(String(repeating: "＿", count: max(1, token.zh.count)))
                    .font(.system(size: size, weight: .medium))
                    .foregroundStyle(Color.accentColor)
            } else {
                Text(token.zh)
                    .font(.system(size: size, weight: .medium))
                    .underline(index == highlight)
                    .foregroundStyle(index == highlight ? Color.accentColor : Color.primary)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture {
            guard !token.isPunct else { return }
            picked = picked == index ? nil : index
        }
    }
}

/// Hear, say and slow buttons for one sentence, and the result of saying it.
struct PracticeControls: View {
    let text: String
    var syllables: [Pinyin.Syllable]?
    @EnvironmentObject private var coach: Coach

    private var attempt: Attempt? {
        guard let a = coach.attempt, a.target == text else { return nil }
        return a
    }

    var body: some View {
        VStack(spacing: 12) {
            HStack(alignment: .top, spacing: 30) {
                SideButton(icon: "speaker.wave.2.fill", label: "Hear") {
                    Task { await coach.speak(text) }
                }
                SayButton(text: text, syllables: syllables)
                SideButton(icon: "tortoise.fill", label: "Slow") {
                    Task { await coach.speak(text, slow: true) }
                }
            }
            CoachStatus()
            if let attempt { AttemptView(attempt: attempt) }
        }
    }
}

/// What the coach is doing, or what went wrong.
struct CoachStatus: View {
    @EnvironmentObject private var coach: Coach

    var body: some View {
        Group {
            switch coach.phase {
            case .listening:
                Text(coach.heardSpeech ? "Listening… pause when you're done" : "Listening… say it now")
            case .checking:
                HStack(spacing: 6) { ProgressView().controlSize(.small); Text("Checking…") }
            default:
                if let problem = coach.problem {
                    Text(problem).foregroundStyle(.red)
                } else {
                    Text(" ")
                }
            }
        }
        .font(.footnote)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
        .frame(minHeight: 18)
    }
}

/// The mic: tap, say the sentence, and it closes by itself when you pause (or tap again).
struct SayButton: View {
    let text: String
    var syllables: [Pinyin.Syllable]?
    var size: CGFloat = 72
    @EnvironmentObject private var coach: Coach

    var body: some View {
        VStack(spacing: 4) {
            Button {
                if coach.phase == .listening { coach.finishListening() } else { coach.listen(for: text, syllables: syllables) }
            } label: {
                ZStack {
                    Circle()
                        .stroke(Color.accentColor.opacity(0.3), lineWidth: 5)
                        .scaleEffect(1 + (coach.phase == .listening ? coach.level * 0.35 : 0))
                        .animation(.easeOut(duration: 0.1), value: coach.level)
                    Circle()
                        .fill(coach.phase == .listening ? Color.red : Color.accentColor)
                    Image(systemName: coach.phase == .listening ? "arrow.up" : "mic.fill")
                        .font(.system(size: size * 0.38, weight: .semibold))
                        .foregroundStyle(.white)
                }
                .frame(width: size, height: size)
            }
            .buttonStyle(.plain)
            .disabled(coach.phase == .checking)
            .opacity(coach.phase == .checking ? 0.5 : 1)
            .accessibilityLabel(coach.phase == .listening ? "Done speaking" : "Say it")
            Text("Say it").font(.caption2).foregroundStyle(.secondary)
        }
    }
}

struct SideButton: View {
    let icon: String
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.title3)
                    .frame(width: 52, height: 52)
                    .background(Color(.secondarySystemBackground), in: Circle())
                Text(label).font(.caption2).foregroundStyle(.secondary)
            }
        }
        .buttonStyle(.plain)
        .padding(.top, 10)
    }
}

/// How saying a sentence went: whether it was understood, and the tone of each syllable.
struct AttemptView: View {
    let attempt: Attempt
    @EnvironmentObject private var coach: Coach

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: verdict.icon).foregroundStyle(verdict.color)
                Text(verdict.text).font(.subheadline.weight(.semibold))
                Spacer(minLength: 0)
                Button { coach.playAttempt() } label: {
                    Label("My recording", systemImage: "play.circle").font(.caption)
                }
                .buttonStyle(.borderless)
            }
            if !attempt.heard.isEmpty && attempt.match < 0.999 {
                Text("Heard: \(attempt.heard)").font(.footnote)
                Text(Pinyin.romanize(attempt.heard)).font(.caption).foregroundStyle(.secondary)
            }
            // tones are only judged when what was said is close enough to the sentence to line the syllables up
            if !attempt.tones.isEmpty && (attempt.match >= 0.5 || attempt.heard.isEmpty) {
                ToneStrip(checks: attempt.tones)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.tertiarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Color.secondary.opacity(0.2)))
    }

    private var verdict: (icon: String, color: Color, text: String) {
        if attempt.heard.isEmpty { return ("questionmark.circle", .secondary, "I couldn't make out the words") }
        if attempt.match >= 0.8 { return ("checkmark.circle.fill", .green, "Understood") }
        if attempt.match >= 0.5 { return ("circle.lefthalf.filled", .orange, "Close") }
        return ("xmark.circle.fill", .red, "That sounded different")
    }
}

/// A full-width button at the bottom of a practice screen.
struct BigButton: View {
    let title: String
    var prominent = true
    let action: () -> Void

    var body: some View {
        if prominent {
            Button(action: action) {
                Text(title).font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
            }
            .buttonStyle(.borderedProminent)
        } else {
            Button(action: action) {
                Text(title).font(.headline).frame(maxWidth: .infinity).padding(.vertical, 6)
            }
            .buttonStyle(.bordered)
        }
    }
}

/// A round speaker button that says a sentence again.
struct HearButton: View {
    let text: String
    var size: CGFloat = 84
    @EnvironmentObject private var coach: Coach

    var body: some View {
        HStack(spacing: 18) {
            Button {
                Task { await coach.speak(text) }
            } label: {
                Image(systemName: "speaker.wave.2.fill")
                    .font(.system(size: size * 0.36))
                    .frame(width: size, height: size)
                    .background(Color.accentColor.opacity(0.15), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Hear it again")
            Button {
                Task { await coach.speak(text, slow: true) }
            } label: {
                Image(systemName: "tortoise.fill")
                    .font(.body)
                    .frame(width: 44, height: 44)
                    .background(Color(.secondarySystemBackground), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Hear it slowly")
        }
    }
}

/// A list of answers to pick from; once one is picked the right one turns green.
struct ChoiceList: View {
    let options: [String]
    let answer: Int
    @Binding var picked: Int?
    var large = false
    let onPick: (Int) -> Void

    var body: some View {
        VStack(spacing: 10) {
            ForEach(Array(options.enumerated()), id: \.offset) { index, option in
                Button {
                    guard picked == nil else { return }
                    picked = index
                    onPick(index)
                } label: {
                    Text(option)
                        .font(large ? .title2 : .body)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .padding(.horizontal, 10)
                        .background(color(index), in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func color(_ index: Int) -> Color {
        guard let picked else { return Color(.secondarySystemBackground) }
        if index == answer { return Color.green.opacity(0.3) }
        if index == picked { return Color.red.opacity(0.3) }
        return Color(.secondarySystemBackground)
    }
}

extension Sentence {
    /// The syllables to check the learner's tones against.
    var syllables: [Pinyin.Syllable] {
        Pinyin.syllables(words: tokens.map { (zh: $0.zh, py: $0.py) }).flatMap { $0 }
    }

    /// The whole sentence in pinyin.
    var pinyin: String {
        Pinyin.syllables(words: tokens.map { (zh: $0.zh, py: $0.py) }).map { Pinyin.written($0) }
            .filter { !$0.isEmpty }.joined(separator: " ")
    }
}
