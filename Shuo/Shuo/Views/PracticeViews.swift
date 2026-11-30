import SwiftUI

/// A phrase with everything to practise it: hear it, hear it slowly, say it and see the tone check.
struct PhraseCard: View {
    let phrase: Phrase
    /// Says the phrase when it appears.
    var autoPlay = false
    @EnvironmentObject private var coach: Coach

    var body: some View {
        VStack(spacing: 12) {
            Text(phrase.zh)
                .font(.system(size: phrase.zh.count > 9 ? 28 : (phrase.zh.count > 5 ? 34 : 46), weight: .semibold))
                .multilineTextAlignment(.center)
                .minimumScaleFactor(0.6)
            Text(phrase.pinyin)
                .font(.title3)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Text(phrase.en)
                .font(.body)
                .multilineTextAlignment(.center)
            PracticeControls(text: phrase.zh)
                .padding(.top, 6)
        }
        .textSelection(.enabled)
        .frame(maxWidth: .infinity)
        .task(id: phrase.zh) {
            if autoPlay { await coach.speak(phrase.zh) }
        }
    }
}

/// Hear, say and slow buttons for one phrase, and the result of saying it.
struct PracticeControls: View {
    let text: String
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
                SayButton(text: text)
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

/// The mic: tap, say the phrase, and it closes by itself when you pause (or tap again).
struct SayButton: View {
    let text: String
    var size: CGFloat = 72
    @EnvironmentObject private var coach: Coach

    var body: some View {
        VStack(spacing: 4) {
            Button {
                if coach.phase == .listening { coach.finishListening() } else { coach.listen(for: text) }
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

/// How saying a phrase went: whether it was understood, and the tone of each syllable.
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
            // tones are only judged when what was said is close enough to the phrase to line the syllables up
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
