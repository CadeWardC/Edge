import AVFoundation
import SwiftUI

struct Clip: Identifiable, Codable, Equatable {
    var id = UUID()
    var name: String
    var date = Date()
    var duration: TimeInterval
}

/// Records, reverses, keeps and plays the clips.
@MainActor
final class Studio: NSObject, ObservableObject, AVAudioPlayerDelegate {
    struct Playing: Equatable {
        var clip: UUID
        var reversed: Bool
    }

    @Published private(set) var clips: [Clip] = []
    @Published private(set) var isRecording = false
    @Published private(set) var isWorking = false
    @Published private(set) var elapsed: TimeInterval = 0
    @Published private(set) var levels: [CGFloat] = []
    @Published private(set) var playing: Playing?
    @Published var message: String?
    @Published var micDenied = false

    static let levelCount = 36

    private var recorder: AVAudioRecorder?
    private var player: AVAudioPlayer?
    private var timer: Timer?
    private let folder: URL
    private let indexURL: URL
    private let scratch: URL

    override init() {
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        folder = documents.appendingPathComponent("Clips", isDirectory: true)
        indexURL = folder.appendingPathComponent("index.json")
        scratch = FileManager.default.temporaryDirectory.appendingPathComponent("recording.wav")
        super.init()
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        if let data = try? Data(contentsOf: indexURL), let saved = try? JSONDecoder().decode([Clip].self, from: data) {
            clips = saved.filter { FileManager.default.fileExists(atPath: url(for: $0, reversed: true).path) }
        }
    }

    func url(for clip: Clip, reversed: Bool) -> URL {
        folder.appendingPathComponent(clip.id.uuidString + (reversed ? "-reversed.wav" : ".wav"))
    }

    // MARK: Recording

    func toggleRecording() {
        if isRecording {
            stopRecording()
        } else {
            Task { await startRecording() }
        }
    }

    private func startRecording() async {
        guard !isRecording, !isWorking else { return }
        guard await AVAudioApplication.requestRecordPermission() else {
            micDenied = true
            return
        }
        stopPlaying()
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try session.setActive(true)
            try? FileManager.default.removeItem(at: scratch)
            let settings: [String: Any] = [
                AVFormatIDKey: kAudioFormatLinearPCM,
                AVSampleRateKey: 44_100.0,
                AVNumberOfChannelsKey: 1,
                AVLinearPCMBitDepthKey: 16,
                AVLinearPCMIsFloatKey: false,
                AVLinearPCMIsBigEndianKey: false,
            ]
            let recorder = try AVAudioRecorder(url: scratch, settings: settings)
            recorder.isMeteringEnabled = true
            guard recorder.record(forDuration: Reverser.longestSeconds) else {
                message = "The microphone could not be started."
                return
            }
            self.recorder = recorder
            elapsed = 0
            levels = []
            isRecording = true
            timer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in
                Task { @MainActor in self?.tick() }
            }
        } catch {
            message = "Recording could not start: \(error.localizedDescription)"
        }
    }

    private func tick() {
        guard let recorder, isRecording else { return }
        guard recorder.isRecording else {
            // the 30 minute limit was reached, or the system stopped the recording
            stopRecording()
            return
        }
        elapsed = recorder.currentTime
        recorder.updateMeters()
        let level = max(0, min(1, (CGFloat(recorder.averagePower(forChannel: 0)) + 50) / 50))
        levels.append(level)
        if levels.count > Self.levelCount { levels.removeFirst(levels.count - Self.levelCount) }
    }

    func stopRecording() {
        guard isRecording else { return }
        timer?.invalidate()
        timer = nil
        recorder?.stop()
        recorder = nil
        isRecording = false
        levels = []
        add(from: scratch, name: nextName(), moveSource: true, thenPlay: true)
    }

    private func nextName() -> String {
        var number = clips.count + 1
        while clips.contains(where: { $0.name == "Recording \(number)" }) { number += 1 }
        return "Recording \(number)"
    }

    // MARK: Importing

    func importFile(_ source: URL) {
        let name = source.deletingPathExtension().lastPathComponent
        add(from: source, name: name.isEmpty ? nextName() : name, moveSource: false, thenPlay: false)
    }

    /// Makes the forward and reversed files off the main thread, then lists the clip.
    private func add(from source: URL, name: String, moveSource: Bool, thenPlay: Bool) {
        let clip = Clip(name: name, duration: 0)
        let forward = url(for: clip, reversed: false)
        let reversed = url(for: clip, reversed: true)
        isWorking = true
        Task {
            let result: Result<TimeInterval, Error> = await Task.detached(priority: .userInitiated) { () -> Result<TimeInterval, Error> in
                let scoped = source.startAccessingSecurityScopedResource()
                defer { if scoped { source.stopAccessingSecurityScopedResource() } }
                do {
                    let duration: TimeInterval
                    if moveSource {
                        duration = try Reverser.process(source, reversedTo: reversed)
                        try? FileManager.default.removeItem(at: forward)
                        try FileManager.default.moveItem(at: source, to: forward)
                    } else {
                        duration = try Reverser.process(source, forwardTo: forward, reversedTo: reversed)
                    }
                    return .success(duration)
                } catch {
                    try? FileManager.default.removeItem(at: forward)
                    try? FileManager.default.removeItem(at: reversed)
                    return .failure(error)
                }
            }.value
            isWorking = false
            switch result {
            case .success(let duration):
                var done = clip
                done.duration = duration
                clips.insert(done, at: 0)
                save()
                if thenPlay { play(done, reversed: true) }
            case .failure(let error):
                message = error.localizedDescription
            }
        }
    }

    // MARK: Playing

    func play(_ clip: Clip, reversed: Bool) {
        let wanted = Playing(clip: clip.id, reversed: reversed)
        if playing == wanted {
            stopPlaying()
            return
        }
        guard !isRecording else { return }
        stopPlaying()
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default)
            try session.setActive(true)
            let player = try AVAudioPlayer(contentsOf: url(for: clip, reversed: reversed))
            player.delegate = self
            guard player.play() else {
                message = "That clip could not be played."
                return
            }
            self.player = player
            playing = wanted
        } catch {
            message = "That clip could not be played: \(error.localizedDescription)"
        }
    }

    func stopPlaying() {
        player?.stop()
        player = nil
        playing = nil
    }

    nonisolated func audioPlayerDidFinishPlaying(_ finished: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in
            if self.player === finished { self.stopPlaying() }
        }
    }

    // MARK: The list

    func rename(_ clip: Clip, to name: String) {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let index = clips.firstIndex(where: { $0.id == clip.id }) else { return }
        clips[index].name = trimmed
        save()
    }

    func delete(_ clip: Clip) {
        if playing?.clip == clip.id { stopPlaying() }
        try? FileManager.default.removeItem(at: url(for: clip, reversed: false))
        try? FileManager.default.removeItem(at: url(for: clip, reversed: true))
        clips.removeAll { $0.id == clip.id }
        save()
    }

    private func save() {
        if let data = try? JSONEncoder().encode(clips) {
            try? data.write(to: indexURL, options: .atomic)
        }
    }
}
