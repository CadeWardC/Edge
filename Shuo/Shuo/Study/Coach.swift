import AVFoundation
import Foundation
import SwiftUI

/// What the learner said when asked to say a phrase.
struct Attempt: Equatable {
    let target: String
    /// What the recognizer understood ("" when it understood nothing).
    let heard: String
    /// Tone check of the recording against the phrase they were asked to say.
    let tones: [ToneCheck]
    let audio: [Float]
    /// How much of the phrase was recognized, 0...1 (syllable by syllable, ignoring tones).
    let match: Double

    static func == (a: Attempt, b: Attempt) -> Bool {
        a.target == b.target && a.heard == b.heard && a.tones == b.tones && a.audio.count == b.audio.count
    }
}

/// Speaks phrases for the lessons, drills and stories, and listens to the learner saying them back.
/// (The conversation has its own audio; only one of the two is active at a time.)
@MainActor
final class Coach: ObservableObject {
    enum Phase: Equatable { case idle, speaking, listening, checking }

    static let shared = Coach()
    static let inputRate: Double = 16_000

    @Published private(set) var phase: Phase = .idle
    @Published private(set) var level: Double = 0          // mic level 0...1
    @Published private(set) var heardSpeech = false
    @Published private(set) var attempt: Attempt?
    @Published var problem: String?
    /// The text being spoken now.
    @Published private(set) var speakingText: String?

    private let audio = AudioIO()
    private var voiceCache: [String: [Float]] = [:]
    private var cacheOrder: [String] = []
    private var meter: Timer?
    private var target = ""
    private var targetSyllables: [Pinyin.Syllable]?
    /// Bumped whenever something new starts, so an older request knows it was overtaken.
    private var token = 0
    private var work: Task<Void, Never>?

    private var speechRate: Double { UserDefaults.standard.object(forKey: "speechRate") as? Double ?? 1 }
    private var voiceID: Int { UserDefaults.standard.object(forKey: "kokoroVoice") as? Int ?? 3 }

    // MARK: Speaking

    /// The Mandarin voices of the downloaded voice model (ten women, ten men), for drills that change the speaker.
    static let voices = Array(3...12) + Array(58...67)

    /// Says Chinese aloud and returns once it has finished. False if something else interrupted it.
    /// `voice` picks one of the model's speakers instead of the one chosen in Settings.
    /// Lessons speak a little slower at first and faster later on (see `Learner.stage`).
    static var pace: Double { [0.9, 1.0, 1.1, 1.2][min(3, max(0, Learner.shared.stage))] }

    @discardableResult
    func speak(_ text: String, slow: Bool = false, voice: Int? = nil) async -> Bool {
        stop()
        token += 1
        let mine = token
        phase = .speaking
        speakingText = text
        let samples = await self.voice(for: text, speaker: voice)
        guard mine == token else { return false }
        let rate = speechRate
        await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
            if let samples, !samples.isEmpty {
                audio.setPlaybackRate(slow ? 0.7 : Self.pace)
                audio.play(samples, sampleRate: Double(SpeechEngines.ttsSampleRate))
                audio.whenPlaybackDrained { cont.resume() }
            } else {
                AppleSpeaker.shared.speak(text, rate: Float(slow ? rate * 0.6 : rate * Self.pace)) { cont.resume() }
            }
        }
        guard mine == token else { return false }
        phase = .idle
        speakingText = nil
        return true
    }

    /// The Kokoro voice saying `text` (kept for a while, so hearing a phrase again is instant).
    /// Nil when the voice isn't downloaded or failed; the iPhone's voice is used then.
    private func voice(for text: String, speaker: Int? = nil) async -> [Float]? {
        guard ModelStore.isInstalled(.voice) else { return nil }
        let sid = speaker ?? voiceID
        let speed = speechRate
        let key = "\(sid)|\(speed)|\(text)"
        if let cached = voiceCache[key] { return cached }
        let box = SampleBox()
        for piece in Conversation.pieces(text) {
            let made = (try? await SpeechEngines.shared.synthesize(piece, speakerID: sid, speed: Float(speed)) { chunk, _ in
                box.append(chunk)
                return true
            }) ?? false
            if !made { return nil }
        }
        let samples = box.value
        guard !samples.isEmpty else { return nil }
        voiceCache[key] = samples
        cacheOrder.append(key)
        if cacheOrder.count > 60 {
            voiceCache[cacheOrder.removeFirst()] = nil
        }
        return samples
    }

    // MARK: Listening

    /// Opens the mic for the learner to say `target`. It closes by itself when they pause.
    /// `syllables` are the readings to check the tones against, when the caller knows them better than the dictionary.
    func listen(for target: String, syllables: [Pinyin.Syllable]? = nil) {
        stop()
        attempt = nil
        problem = nil
        self.target = target
        targetSyllables = syllables
        token += 1
        let mine = token
        Task {
            guard await AudioIO.requestMicrophone() else {
                problem = "Microphone access is off. Allow it in iOS Settings › Privacy › Microphone."
                return
            }
            guard mine == token else { return }
            do {
                try audio.startRecording(sampleRate: Self.inputRate)
            } catch {
                problem = error.localizedDescription
                return
            }
            phase = .listening
            level = 0
            heardSpeech = false
            meter?.invalidate()
            meter = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in
                Task { @MainActor in Coach.shared.tick() }
            }
        }
    }

    private func tick() {
        guard phase == .listening else { return }
        let activity = audio.voiceActivity
        level = activity.level
        heardSpeech = activity.speechDetected
        let seconds = audio.recordedSeconds
        if seconds >= 15 || (activity.speechDetected && activity.silenceSeconds >= 1.0) {
            finishListening()
        } else if !activity.speechDetected, seconds >= 8 {
            cancelListening()
            problem = "I didn't hear anything. Tap the mic and try again."
        }
    }

    /// Closes the mic and checks what was said.
    func finishListening() {
        guard phase == .listening else { return }
        meter?.invalidate()
        meter = nil
        level = 0
        let samples = audio.stopRecording(trimSilence: true)
        guard Double(samples.count) >= Self.inputRate * 0.3 else {
            phase = .idle
            problem = "That was too short. Tap the mic and try again."
            return
        }
        phase = .checking
        let target = self.target
        let known = targetSyllables
        let mine = token
        let rate = Self.inputRate
        work = Task {
            // a little silence around the speech helps the recognizer catch the first and last syllables
            let padded = [Float](repeating: 0, count: Int(rate * 0.15)) + samples + [Float](repeating: 0, count: Int(rate * 0.3))
            let heard = (try? await SpeechEngines.shared.transcribe(padded, sampleRate: rate)) ?? ""
            let tones = await Task.detached(priority: .userInitiated) { () -> [ToneCheck] in
                if let known { return ToneChecker.check(samples: samples, sampleRate: rate, syllables: known) }
                return ToneChecker.check(samples: samples, sampleRate: rate, transcript: target)
            }.value
            guard mine == token else { return }
            attempt = Attempt(target: target, heard: heard, tones: tones, audio: samples,
                              match: Coach.match(heard: heard, target: target))
            phase = .idle
            Learner.shared.log(.spoken)
        }
    }

    private func cancelListening() {
        meter?.invalidate()
        meter = nil
        if audio.isRecording { _ = audio.stopRecording() }
        level = 0
        if phase == .listening { phase = .idle }
    }

    /// Plays the learner's last recording back to them.
    func playAttempt() {
        guard let attempt, phase == .idle else { return }
        audio.setPlaybackRate(1)
        audio.play(attempt.audio, sampleRate: Self.inputRate)
    }

    func clearAttempt() {
        attempt = nil
        problem = nil
    }

    /// Stops speaking, listening and checking.
    func stop() {
        token += 1
        work?.cancel()
        work = nil
        cancelListening()
        audio.stopPlayback()
        AppleSpeaker.shared.stop()
        phase = .idle
        speakingText = nil
    }

    /// The share of the phrase's syllables that were heard, in order (longest common subsequence, tones ignored).
    static func match(heard: String, target: String) -> Double {
        let a = Pinyin.spokenSyllables(in: target).map { String($0.numbered.dropLast()) }
        let b = Pinyin.spokenSyllables(in: heard).map { String($0.numbered.dropLast()) }
        guard !a.isEmpty, !b.isEmpty else { return 0 }
        var row = [Int](repeating: 0, count: b.count + 1)
        for x in a {
            var diagonal = 0
            for j in 0..<b.count {
                let above = row[j + 1]
                row[j + 1] = x == b[j] ? diagonal + 1 : max(row[j + 1], row[j])
                diagonal = above
            }
        }
        return Double(row[b.count]) / Double(max(a.count, b.count))
    }
}
