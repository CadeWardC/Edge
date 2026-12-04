import SwiftUI
import UIKit

/// What came of one try at saying something.
struct Hearing {
    /// Which accepted answer it was closest to.
    let index: Int
    /// How well it came across, 0...1.
    let score: Double
    let heard: String
    /// Said aloud with every judged tone right.
    let clean: Bool
    /// Said aloud (not picked in quiet mode).
    let spoken: Bool
    let tones: [ToneCheck]
}

/// The player's turn to speak: the mic, or three Chinese sentences to pick from when they can't talk.
struct SpeakTurn: View {
    let accept: [Phrase]
    /// Wrong sentences for quiet mode.
    let distractors: [Phrase]
    let onHearing: (Hearing) -> Void

    @EnvironmentObject private var coach: Coach
    @AppStorage("quietMode") private var quiet = false
    @State private var options: [Phrase] = []

    private var target: String { accept.first?.zh ?? "" }

    var body: some View {
        VStack(spacing: 10) {
            if quiet {
                ForEach(options) { option in
                    Button { pick(option) } label: {
                        VStack(spacing: 2) {
                            Text(option.zh).font(.title3)
                            Text(option.pinyin).font(.caption).foregroundStyle(.secondary)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .padding(.horizontal, 8)
                        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
                    }
                    .buttonStyle(.plain)
                }
            } else {
                SayButton(text: target, size: 88)
                CoachStatus()
            }
            Button(quiet ? "Speak instead" : "Can't talk right now?") {
                coach.stop()
                quiet.toggle()
            }
            .font(.footnote)
        }
        .onAppear { deal() }
        .onChange(of: target) { deal() }
        .onChange(of: coach.attempt) {
            guard !quiet, let attempt = coach.attempt, attempt.target == target else { return }
            let best = Ear.best(heard: attempt.heard, among: accept)
            let judged = attempt.tones.filter { $0.verdict == .good || $0.isWrong }
            let clean = best.index == 0 && !Ear.isOpen(target) && !judged.isEmpty && !judged.contains { $0.isWrong }
            onHearing(Hearing(index: best.index, score: best.score, heard: attempt.heard, clean: clean, spoken: true,
                              tones: best.index == 0 && !Ear.isOpen(target) ? attempt.tones : []))
        }
    }

    private func deal() {
        var seen: Set<String> = [target]
        let wrong = distractors.shuffled().filter { seen.insert($0.zh).inserted }.prefix(2)
        options = (Array(accept.prefix(1)) + wrong).shuffled()
    }

    private func pick(_ option: Phrase) {
        let right = option.zh == target
        onHearing(Hearing(index: 0, score: right ? 1 : 0, heard: option.zh, clean: false, spoken: false, tones: []))
    }
}

enum Haptic {
    static func good() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func bad() { UINotificationFeedbackGenerator().notificationOccurred(.error) }
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
}

/// The place and the person, drawn large, with how much patience they have left.
struct SceneBanner: View {
    let scene: Errand
    let patience: Int
    var talking = false

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color.orange.opacity(0.35), Color.pink.opacity(0.2)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
            Text(scene.placeEmoji)
                .font(.system(size: 120))
                .opacity(0.22)
                .offset(x: 90, y: 10)
            HStack(alignment: .bottom, spacing: 12) {
                Text(scene.personEmoji)
                    .font(.system(size: 70))
                    .scaleEffect(talking ? 1.08 : 1)
                    .animation(.easeInOut(duration: 0.35).repeatCount(talking ? 6 : 1, autoreverses: true), value: talking)
                VStack(alignment: .leading, spacing: 4) {
                    Text(scene.person).font(.subheadline.weight(.semibold))
                    Text(scene.place).font(.caption).foregroundStyle(.secondary)
                    HStack(spacing: 3) {
                        ForEach(0..<ErrandView.fullPatience, id: \.self) { i in
                            Image(systemName: i < patience ? "heart.fill" : "heart")
                                .foregroundStyle(i < patience ? Color.red : Color.secondary)
                        }
                    }
                    .font(.caption)
                    .accessibilityLabel("Patience \(patience) of \(ErrandView.fullPatience)")
                }
                Spacer(minLength: 0)
            }
            .padding(14)
        }
        .frame(height: 130)
        .clipShape(RoundedRectangle(cornerRadius: 20))
    }
}

/// One errand, played: Lin teaches the phrases you don't have yet, then you deal with the person, aloud.
struct ErrandView: View {
    static let fullPatience = 3

    let scene: Errand
    @EnvironmentObject private var study: Study
    @EnvironmentObject private var coach: Coach
    @EnvironmentObject private var city: City
    @Environment(\.dismiss) private var dismiss

    private enum Stage { case brief, teach, play, over }

    @State private var stage: Stage = .brief
    @State private var newPhrases: [Phrase] = []
    @State private var teachIndex = 0

    @State private var beatIndex = 0
    @State private var patience = ErrandView.fullPatience
    // this beat
    @State private var misses = 0
    @State private var halves = 0
    @State private var silences = 0
    @State private var showWords = false
    @State private var showMeaning = false
    @State private var showHint = false
    @State private var solved: Phrase?
    @State private var solvedTones: [ToneCheck] = []
    @State private var lastGain = 0
    @State private var lastHeard = ""
    @State private var reaction: Phrase?
    @State private var actOrder: [Int] = [0, 1, 2]
    @State private var actPick: Int?
    // the whole errand
    @State private var earned = 0
    @State private var patienceLost = 0
    @State private var helpUsed = 0
    @State private var cleanCount = 0
    @State private var grades: [String: Grade] = [:]
    @State private var failed = false
    @State private var finalStars = 0
    @State private var bonus = 0

    private static let sayAgain = Phrase(zh: "什么？请再说一遍。", en: "What? Please say it again.")
    private static let lost = Phrase(zh: "对不起，我听不懂。", en: "Sorry, I don't understand.")

    private var beat: Beat? { scene.beats.indices.contains(beatIndex) ? scene.beats[beatIndex] : nil }
    private var beatDone: Bool { solved != nil || actPick != nil }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(spacing: 16) {
                    switch stage {
                    case .brief: brief
                    case .teach: teach
                    case .play: play
                    case .over: over
                    }
                }
                .padding()
            }
            bottom
                .padding(.horizontal)
                .padding(.vertical, 10)
                .background(.bar)
        }
        .navigationTitle(scene.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Label("\(city.coins + (stage == .over ? 0 : earned)) 元", systemImage: "yensign.circle.fill")
                    .labelStyle(.titleAndIcon)
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(.orange)
            }
        }
        .onAppear {
            if stage == .brief { newPhrases = scene.taught.filter { !study.has($0.zh) } }
            // TEMPORARY, for screenshots
            switch UserDefaults.standard.string(forKey: "debugStage") {
            case "teach": stage = .teach
            case "play": stage = .play
            case "words":
                stage = .play; showWords = true; showMeaning = true; showHint = true
                reaction = Self.lost; lastHeard = "我要两个包子"; patience = 2
            case "solved": stage = .play; solved = scene.beats[0].accept[0]; lastGain = 4
            case "act": stage = .play; beatIndex = 1
            case "over": earned = 11; cleanCount = 2; end()
            case "fail": failed = true; patience = 0; end()
            default: break
            }
        }
        .onDisappear { coach.stop() }
    }

    // MARK: Before

    private var brief: some View {
        VStack(alignment: .leading, spacing: 14) {
            SceneBanner(scene: scene, patience: patience)
            Text(scene.title).font(.largeTitle.bold())
            Text(scene.situation).font(.title3)
            VStack(alignment: .leading, spacing: 8) {
                Label("They speak only Mandarin, and you answer aloud.", systemImage: "mic.fill")
                Label("Listen first. Showing the words or the meaning costs 元.", systemImage: "ear")
                Label("Not understood three times and they give up on you.", systemImage: "heart.fill")
            }
            .font(.footnote)
            .foregroundStyle(.secondary)
            if !newPhrases.isEmpty {
                Text("You don't have \(newPhrases.count == 1 ? "one phrase" : "\(newPhrases.count) phrases") you will need. Lin will teach you first.")
                    .font(.footnote)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var teach: some View {
        VStack(spacing: 14) {
            HStack(spacing: 10) {
                Text("👩").font(.system(size: 40))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Lin teaches you").font(.headline)
                    Text("\(teachIndex + 1) of \(newPhrases.count). Hear it, then say it back until it is understood.")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
            if newPhrases.indices.contains(teachIndex) {
                PhraseCard(phrase: newPhrases[teachIndex], autoPlay: true)
                    .padding(.top, 12)
                if Ear.isOpen(newPhrases[teachIndex].zh) {
                    Text("Finish this one with your own words when the time comes.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
        }
    }

    // MARK: The encounter

    @ViewBuilder private var play: some View {
        SceneBanner(scene: scene, patience: patience, talking: coach.phase == .speaking)
        if let beat {
            if let says = beat.says {
                theirWords(says)
            }
            if let reaction, !beatDone {
                bubble(reaction, note: "They didn't follow you.")
            }
            if beat.kind == .say {
                sayTurn(beat)
            } else {
                actTurn(beat)
            }
        }
        Color.clear.frame(height: 1)
            .task(id: beatIndex) { await openBeat() }
    }

    /// What the person said: only sound, until the player pays to see it.
    private func theirWords(_ says: Phrase) -> some View {
        let open = showWords || beatDone
        let meaning = showMeaning || beatDone
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 14) {
                Button { Task { await coach.speak(says.zh, voice: scene.voice) } } label: {
                    Label("Again", systemImage: "speaker.wave.2.fill")
                }
                Button { Task { await coach.speak(says.zh, slow: true, voice: scene.voice) } } label: {
                    Label("Slowly", systemImage: "tortoise.fill")
                }
                Spacer(minLength: 0)
            }
            .font(.subheadline)
            if open {
                Text(says.zh).font(.title3)
                Text(says.pinyin).font(.callout).foregroundStyle(.secondary)
            } else {
                Text("● ● ●").font(.title3).foregroundStyle(.tertiary)
            }
            if meaning {
                Text(says.en).font(.callout)
            }
            if !beatDone && (!showWords || !showMeaning) {
                HStack(spacing: 10) {
                    if !showWords {
                        Button("Show the words · \(City.wordsCost) 元") {
                            if city.spend(City.wordsCost) { showWords = true; helpUsed += 1 }
                        }
                        .disabled(city.coins < City.wordsCost)
                    }
                    if !showMeaning {
                        Button("The meaning · \(City.meaningCost) 元") {
                            if city.spend(City.meaningCost) { showMeaning = true; helpUsed += 1 }
                        }
                        .disabled(city.coins < City.meaningCost)
                    }
                }
                .font(.caption)
                .buttonStyle(.bordered)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
    }

    private func bubble(_ phrase: Phrase, note: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(note).font(.caption.weight(.semibold)).foregroundStyle(.orange)
            Text(phrase.zh)
            Text(phrase.pinyin).font(.caption).foregroundStyle(.secondary)
            Text(phrase.en).font(.caption).foregroundStyle(.secondary)
            if !lastHeard.isEmpty {
                Text("They heard: \(lastHeard) (\(Pinyin.romanize(lastHeard)))")
                    .font(.caption).foregroundStyle(.secondary).padding(.top, 2)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 16))
    }

    @ViewBuilder private func sayTurn(_ beat: Beat) -> some View {
        if let solved {
            VStack(spacing: 6) {
                Label("Understood", systemImage: "checkmark.circle.fill")
                    .font(.headline).foregroundStyle(.green)
                Text(solved.zh).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                Text(solved.pinyin).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Text(solved.en).font(.callout).multilineTextAlignment(.center)
                if !solvedTones.isEmpty { ToneStrip(checks: solvedTones).padding(.top, 4) }
                Text("+\(lastGain) 元").font(.headline.monospacedDigit()).foregroundStyle(.orange)
            }
            .padding(14)
            .frame(maxWidth: .infinity)
            .background(Color.green.opacity(0.12), in: RoundedRectangle(cornerRadius: 16))
        } else {
            VStack(spacing: 12) {
                Text("Your turn").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                Text(beat.goal).font(.title3.weight(.semibold)).multilineTextAlignment(.center)
                if showHint, let model = beat.accept.first {
                    VStack(spacing: 3) {
                        Text("Lin texts you:").font(.caption).foregroundStyle(.secondary)
                        Text(model.zh).font(.title3)
                        Text(model.pinyin).font(.callout).foregroundStyle(.secondary)
                        Button { Task { await coach.speak(model.zh) } } label: {
                            Label("Hear it", systemImage: "speaker.wave.2")
                        }
                        .font(.caption)
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                }
                SpeakTurn(accept: beat.accept, distractors: distractors(for: beat)) { hearing in
                    judge(hearing, beat)
                }
                if silences >= 2 {
                    Text("Nothing is getting through. If the recognition model isn't downloaded yet, get it in Settings, or tap “Can't talk right now?”.")
                        .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                if !showHint {
                    Button("Ask Lin what to say · \(City.hintCost) 元") {
                        if city.spend(City.hintCost) { showHint = true; helpUsed += 1 }
                    }
                    .font(.caption)
                    .buttonStyle(.bordered)
                    .disabled(city.coins < City.hintCost)
                }
            }
            .padding(.top, 4)
        }
    }

    @ViewBuilder private func actTurn(_ beat: Beat) -> some View {
        VStack(spacing: 10) {
            Text(actPick == nil ? "What do you do?" : (actPick == 0 ? "That's it" : "Not what they said"))
                .font(.title3.weight(.semibold))
                .foregroundStyle(actPick == nil ? Color.primary : (actPick == 0 ? Color.green : Color.red))
            ForEach(actOrder, id: \.self) { option in
                if beat.options.indices.contains(option) {
                    Button { act(option) } label: {
                        Text(beat.options[option])
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .padding(.horizontal, 10)
                            .background(actColor(option), in: RoundedRectangle(cornerRadius: 14))
                    }
                    .buttonStyle(.plain)
                    .disabled(actPick != nil)
                }
            }
            if actPick == 0 {
                Text("+\(lastGain) 元").font(.headline.monospacedDigit()).foregroundStyle(.orange)
            }
        }
        .padding(.top, 4)
    }

    private func actColor(_ option: Int) -> Color {
        guard let actPick else { return Color(.secondarySystemBackground) }
        if option == 0 { return Color.green.opacity(0.3) }
        if option == actPick { return Color.red.opacity(0.3) }
        return Color(.secondarySystemBackground)
    }

    /// Other things said in this errand, as wrong answers for quiet mode.
    private func distractors(for beat: Beat) -> [Phrase] {
        let own = Set(beat.accept.map { $0.zh })
        let others = scene.beats.flatMap { $0.accept.prefix(1) }.filter { !own.contains($0.zh) }
        let more = CityMap.shared.scenes.filter { $0.id != scene.id }.flatMap { $0.taught }.filter { !own.contains($0.zh) }
        return others.count >= 2 ? others : others + more.shuffled().prefix(4)
    }

    // MARK: After

    private var over: some View {
        VStack(spacing: 14) {
            Text(failed ? "😕" : scene.personEmoji).font(.system(size: 70))
            Text(failed ? "They gave up on you" : "Errand done").font(.largeTitle.bold())
            if failed {
                Text("\(scene.person) ran out of patience. Nothing is lost: the phrases will come back, and you can try this again right away.")
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
            } else {
                HStack(spacing: 6) {
                    ForEach(0..<3, id: \.self) { i in
                        Image(systemName: i < finalStars ? "star.fill" : "star")
                            .font(.system(size: 34))
                            .foregroundStyle(i < finalStars ? Color.yellow : Color.secondary)
                    }
                }
                .accessibilityLabel("\(finalStars) of 3 stars")
                if let farewell = scene.farewell {
                    VStack(spacing: 2) {
                        Text(farewell.zh).font(.title3)
                        Text(farewell.pinyin).font(.caption).foregroundStyle(.secondary)
                        Text(farewell.en).font(.caption).foregroundStyle(.secondary)
                    }
                }
                Text("+\(earned + bonus) 元").font(.title2.bold().monospacedDigit()).foregroundStyle(.orange)
                Text(summary).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            VStack(alignment: .leading, spacing: 10) {
                Text("What you needed").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                ForEach(scene.taught) { phrase in
                    HStack(alignment: .top, spacing: 10) {
                        Button { Task { await coach.speak(phrase.zh) } } label: {
                            Image(systemName: "speaker.wave.2")
                        }
                        .buttonStyle(.borderless)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(phrase.zh)
                            Text(phrase.pinyin).font(.caption).foregroundStyle(.secondary)
                            Text(phrase.en).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer(minLength: 0)
                    }
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
        }
        .padding(.top, 20)
    }

    private var summary: String {
        var parts: [String] = []
        if cleanCount > 0 { parts.append("\(cleanCount) said with clean tones") }
        if patienceLost == 0 { parts.append("understood every time") }
        if helpUsed == 0 { parts.append("no help") } else { parts.append("help used \(helpUsed) \(helpUsed == 1 ? "time" : "times")") }
        return parts.joined(separator: " · ")
    }

    // MARK: Buttons

    @ViewBuilder private var bottom: some View {
        switch stage {
        case .brief:
            BigButton(title: newPhrases.isEmpty ? "Go" : "Learn the phrases") {
                coach.clearAttempt()
                stage = newPhrases.isEmpty ? .play : .teach
            }
        case .teach:
            BigButton(title: teachIndex + 1 < newPhrases.count ? "Next" : "I'm ready") {
                coach.stop()
                coach.clearAttempt()
                if teachIndex + 1 < newPhrases.count { teachIndex += 1 } else { stage = .play }
            }
        case .play:
            BigButton(title: beatIndex + 1 < scene.beats.count ? "Continue" : "Finish") { next() }
                .disabled(!beatDone)
        case .over:
            if failed {
                HStack(spacing: 10) {
                    BigButton(title: "Leave", prominent: false) { dismiss() }
                    BigButton(title: "Try again") { restart() }
                }
            } else {
                BigButton(title: "Done") { dismiss() }
            }
        }
    }

    // MARK: What happens

    /// A new beat: reset, shuffle, and let the person speak.
    private func openBeat() async {
        guard stage == .play, let beat, !beatDone else { return }
        if beat.kind == .act { actOrder = Array(beat.options.indices).shuffled() }
        if let says = beat.says {
            await coach.speak(says.zh, voice: scene.voice)
        }
    }

    private func judge(_ hearing: Hearing, _ beat: Beat) {
        guard stage == .play, solved == nil, let model = beat.accept.first else { return }
        lastHeard = hearing.spoken ? hearing.heard : ""
        if hearing.spoken && hearing.heard.isEmpty {
            // the recognizer made nothing of it: that costs no patience
            silences += 1
            return
        }
        let understood = hearing.score >= 0.8 || (hearing.score >= 0.5 && halves >= 1)
        if understood {
            var gain = hearing.spoken ? 2 : 1
            if hearing.clean { gain += 1; cleanCount += 1 }
            if misses == 0 && halves == 0 && !showHint { gain += 1 }
            lastGain = gain
            earned += gain
            solved = beat.accept.indices.contains(hearing.index) ? beat.accept[hearing.index] : model
            solvedTones = hearing.tones
            reaction = nil
            if showHint || misses > 0 {
                grades[model.zh] = .hard
            } else if hearing.clean && halves == 0 {
                grades[model.zh] = .easy
            } else {
                grades[model.zh] = .good
            }
            Haptic.good()
        } else if hearing.score >= 0.5 {
            halves += 1
            reaction = Self.sayAgain
            Haptic.tap()
            Task { await coach.speak(Self.sayAgain.zh, voice: scene.voice) }
        } else {
            misses += 1
            reaction = Self.lost
            losePatience(over: model)
            if !failed { Task { await coach.speak(Self.lost.zh, voice: scene.voice) } }
        }
    }

    private func act(_ option: Int) {
        guard actPick == nil, beat != nil else { return }
        actPick = option
        if option == 0 {
            lastGain = showWords || showMeaning ? 1 : 2
            earned += lastGain
            Haptic.good()
        } else {
            losePatience(over: nil)
        }
    }

    private func losePatience(over phrase: Phrase?) {
        patience -= 1
        patienceLost += 1
        Haptic.bad()
        if patience <= 0 {
            if let phrase { grades[phrase.zh] = .again }
            failed = true
            end()
        }
    }

    private func next() {
        coach.stop()
        coach.clearAttempt()
        if beatIndex + 1 < scene.beats.count {
            misses = 0
            halves = 0
            silences = 0
            showWords = false
            showMeaning = false
            showHint = false
            solved = nil
            solvedTones = []
            lastHeard = ""
            reaction = nil
            actPick = nil
            beatIndex += 1
        } else {
            end()
        }
    }

    /// Settles the errand: the phrases go into review with how they went, and the money is paid.
    private func end() {
        coach.clearAttempt()
        study.add(scene.taught)
        for (zh, grade) in grades { study.grade(zh, grade) }
        if failed {
            city.earn(earned / 2)
            earned = earned / 2
        } else {
            finalStars = patienceLost == 0 && helpUsed == 0 ? 3 : (patienceLost <= 1 ? 2 : 1)
            bonus = 2 + finalStars
            city.finish(scene, stars: finalStars, coins: earned + bonus)
            if let farewell = scene.farewell {
                Task { await coach.speak(farewell.zh, voice: scene.voice) }
            }
        }
        stage = .over
    }

    private func restart() {
        coach.stop()
        coach.clearAttempt()
        patience = ErrandView.fullPatience
        misses = 0
        halves = 0
        silences = 0
        showWords = false
        showMeaning = false
        showHint = false
        solved = nil
        solvedTones = []
        lastHeard = ""
        reaction = nil
        actPick = nil
        earned = 0
        patienceLost = 0
        helpUsed = 0
        cleanCount = 0
        grades = [:]
        failed = false
        beatIndex = 0
        stage = .play
        Task { await openBeat() }
    }
}
