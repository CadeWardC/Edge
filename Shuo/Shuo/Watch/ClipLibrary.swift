import Foundation

/// The Watch folder: a folder picked in Files (iCloud Drive, On My iPhone, or any other place Files can open).
/// Videos stay there; the app downloads the one being watched and the next two, and lets iCloud take the others back
/// off the phone. Each video's transcript is kept on the phone and written next to the video as
/// `<name>.shuo.json`, so it is only made once.
@MainActor
final class ClipLibrary: ObservableObject {
    static let shared = ClipLibrary()

    enum Status: Equatable {
        case waiting
        case downloading
        case working(String, Double)
        case failed(String)
    }

    @Published private(set) var folderName: String?
    @Published private(set) var clips: [Clip] = []
    @Published private(set) var transcripts: [String: ClipTranscript] = [:]
    @Published private(set) var status: [String: Status] = [:]
    /// Videos that are on the phone now and can play.
    @Published private(set) var playable: Set<String> = []
    @Published private(set) var watched: Set<String>
    @Published private(set) var listing = false
    @Published var problem: String?

    private(set) var folder: URL?
    /// Every file name in the folder (for subtitle files and transcripts next to the videos).
    private var names: Set<String> = []
    private var current = 0
    private var worker: Task<Void, Never>?
    /// Videos this app downloaded, which it may hand back to iCloud.
    private var fetched: Set<String> = []
    private var downloads: [String: Task<Bool, Never>] = [:]
    /// Clips whose translation failed this session (not retried until the next launch or a manual retry).
    private var untranslatable: Set<String> = []

    static let keepVideosKey = "watchKeepVideos"
    private static let bookmarkKey = "watchFolderBookmark"
    private static let watchedKey = "watchWatched"

    private static var cacheDirectory: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Watch", isDirectory: true)
    }

    private init() {
        watched = Set(UserDefaults.standard.stringArray(forKey: Self.watchedKey) ?? [])
        loadCache()
        if let data = UserDefaults.standard.data(forKey: Self.bookmarkKey) {
            var stale = false
            if let url = try? URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) {
                open(url, remember: stale)
            }
        }
    }

    // MARK: The folder

    func choose(_ url: URL) {
        if let folder { folder.stopAccessingSecurityScopedResource() }
        folder = nil
        clips = []
        names = []
        playable = []
        fetched = []
        status = [:]
        open(url, remember: true)
    }

    private func open(_ url: URL, remember: Bool) {
        guard url.startAccessingSecurityScopedResource() || FileManager.default.isReadableFile(atPath: url.path) else {
            problem = "Shuō can't open that folder any more. Choose it again."
            return
        }
        folder = url
        folderName = url.lastPathComponent
        if remember, let data = try? url.bookmarkData() {
            UserDefaults.standard.set(data, forKey: Self.bookmarkKey)
        }
        refresh()
    }

    /// Lists the folder again (new videos, removed ones).
    func refresh() {
        guard let folder, !listing else { return }
        listing = true
        Task.detached(priority: .userInitiated) {
            let found = Self.list(folder)
            await MainActor.run {
                self.listing = false
                switch found {
                case .failure(let error):
                    self.problem = "The folder couldn't be read: \(error.localizedDescription)"
                case .success(let all):
                    self.names = all
                    let videos = all.filter { Clip.videoExtensions.contains(($0 as NSString).pathExtension.lowercased()) }
                    let old = Dictionary(self.clips.enumerated().map { ($1.name, $0) }, uniquingKeysWith: { a, _ in a })
                    // keep the order already on screen; new videos go after, unwatched ones first
                    let fresh = videos.filter { old[$0] == nil }.sorted { a, b in
                        let wa = self.watched.contains(a), wb = self.watched.contains(b)
                        if wa != wb { return !wa }
                        return a.localizedStandardCompare(b) == .orderedAscending
                    }
                    let kept = self.clips.map(\.name).filter { videos.contains($0) }
                    self.clips = (kept + fresh).map(Clip.init(name:))
                    self.kick()
                    self.focus(on: self.clips.indices.contains(self.current) ? self.current : 0)
                }
            }
        }
    }

    /// File names in a folder. iCloud files that aren't on the phone may be listed as ".name.icloud".
    nonisolated private static func list(_ folder: URL) -> Result<Set<String>, Error> {
        var error: NSError?
        var result: Result<Set<String>, Error> = .success([])
        NSFileCoordinator().coordinate(readingItemAt: folder, options: [], error: &error) { url in
            do {
                let items = try FileManager.default.contentsOfDirectory(atPath: url.path)
                var names = Set<String>()
                for item in items {
                    if item.hasPrefix("."), item.hasSuffix(".icloud") {
                        names.insert(String(item.dropFirst().dropLast(7)))
                    } else if !item.hasPrefix(".") {
                        names.insert(item)
                    }
                }
                result = .success(names)
            } catch {
                result = .failure(error)
            }
        }
        if let error { return .failure(error) }
        return result
    }

    func url(of clip: Clip) -> URL? { folder?.appendingPathComponent(clip.name) }

    // MARK: Watching

    /// The feed moved to the clip at `index`: get it and the next two ready, and let the others go.
    func focus(on index: Int) {
        guard clips.indices.contains(index) else { return }
        current = index
        let near = nearby
        for name in near where !playable.contains(name) {
            Task { _ = await self.download(name) }
        }
        evict(except: near)
        kick()
    }

    func markWatched(_ clip: Clip) {
        guard !watched.contains(clip.name) else { return }
        watched.insert(clip.name)
        UserDefaults.standard.set(Array(watched), forKey: Self.watchedKey)
    }

    /// Makes the transcript of a clip again (and its translation).
    func redo(_ clip: Clip) {
        transcripts[clip.name] = nil
        untranslatable.remove(clip.name)
        status[clip.name] = nil
        try? FileManager.default.removeItem(at: cacheURL(clip.name))
        if let folder { try? FileManager.default.removeItem(at: folder.appendingPathComponent(clip.transcriptName)) }
        names.remove(clip.transcriptName)
        kick()
    }

    /// Tries translating again (after adding a key, for example).
    func retryTranslations() {
        untranslatable = []
        kick()
    }

    // MARK: Downloading

    /// Brings a file in the folder onto the phone. True when it is there.
    @discardableResult
    private func download(_ name: String) async -> Bool {
        if playable.contains(name) { return true }
        if let running = downloads[name] { return await running.value }
        guard let folder else { return false }
        let url = folder.appendingPathComponent(name)
        let isVideo = Clip.videoExtensions.contains((name as NSString).pathExtension.lowercased())
        if isVideo, status[name] == nil || status[name] == .waiting { status[name] = .downloading }
        let task = Task.detached(priority: .userInitiated) { () -> Result<Bool, Error> in
            do { return .success(try await Self.bringHome(url)) } catch { return .failure(error) }
        }
        let wrapped = Task<Bool, Never> {
            switch await task.value {
            case .success(let wasAway):
                if wasAway { self.fetched.insert(name) }
                return true
            case .failure(let error):
                if isVideo { self.status[name] = .failed("Couldn't download: \(error.localizedDescription)") }
                return false
            }
        }
        downloads[name] = wrapped
        let ok = await wrapped.value
        downloads[name] = nil
        if isVideo {
            if ok {
                playable.insert(name)
                if status[name] == .downloading { status[name] = nil }
            }
        }
        return ok
    }

    /// Waits until the file is on the phone. Returns whether it had to be downloaded.
    nonisolated private static func bringHome(_ url: URL) async throws -> Bool {
        let keys: Set<URLResourceKey> = [.isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey, .ubiquitousItemDownloadingErrorKey]
        var u = url
        let values = try? u.resourceValues(forKeys: keys)
        if values?.isUbiquitousItem == true {
            if values?.ubiquitousItemDownloadingStatus == .current { return false }
            try FileManager.default.startDownloadingUbiquitousItem(at: url)
            for _ in 0..<2_400 {   // up to 20 minutes
                try await Task.sleep(nanoseconds: 500_000_000)
                u.removeAllCachedResourceValues()
                let now = try? u.resourceValues(forKeys: keys)
                if now?.ubiquitousItemDownloadingStatus == .current { return true }
                if let error = now?.ubiquitousItemDownloadingError { throw error }
            }
            throw AppError("The download took too long.")
        }
        // other places (Google Drive, Dropbox…): a coordinated read makes the provider fetch the file
        var error: NSError?
        var exists = false
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &error) { local in
            exists = FileManager.default.fileExists(atPath: local.path)
        }
        if let error { throw error }
        if !exists { throw AppError("The file isn't in the folder any more.") }
        return false
    }

    /// Hands videos the app downloaded back to iCloud (unless Settings says to keep them).
    private func evict(except keep: Set<String>) {
        guard !UserDefaults.standard.bool(forKey: Self.keepVideosKey), let folder else { return }
        let busy = Set(status.compactMap { name, s -> String? in
            if case .working = s { return name }
            return nil
        })
        for name in fetched where !keep.contains(name) && !busy.contains(name) && downloads[name] == nil {
            let url = folder.appendingPathComponent(name)
            if (try? FileManager.default.evictUbiquitousItem(at: url)) != nil {
                fetched.remove(name)
                playable.remove(name)
            }
        }
    }

    // MARK: Making transcripts

    private func kick() {
        guard worker == nil, folder != nil else { return }
        worker = Task {
            while let next = self.nextJob() {
                switch next.1 {
                case .transcribe: await self.transcribe(next.0)
                case .translate: await self.translate(next.0)
                }
            }
            self.worker = nil
        }
    }

    private enum Job { case transcribe, translate }

    /// The clip to work on next: the one on screen first, then those after it, then the rest.
    private func nextJob() -> (Clip, Job)? {
        guard !clips.isEmpty else { return nil }
        let n = clips.count
        let order = (0..<n).map { (current + $0) % n }.map { clips[$0] }
        if let clip = order.first(where: { transcripts[$0.name] == nil && !isFailed($0.name) }) {
            return (clip, .transcribe)
        }
        guard Self.provider.apiKey != nil else { return nil }
        if let clip = order.first(where: {
            guard let t = transcripts[$0.name] else { return false }
            return !t.isTranslated && !untranslatable.contains($0.name)
        }) {
            return (clip, .translate)
        }
        return nil
    }

    private func isFailed(_ name: String) -> Bool {
        if case .failed = status[name] { return true }
        return false
    }

    /// The chat model chosen in Settings (the same one Talk uses).
    nonisolated static var provider: Provider {
        Provider(rawValue: UserDefaults.standard.string(forKey: "provider") ?? "") ?? .deepseek
    }

    private func transcribe(_ clip: Clip) async {
        guard let folder else { return }
        let name = clip.name

        // made before (on another phone, or before reinstalling): read it from the folder
        if names.contains(clip.transcriptName), await download(clip.transcriptName),
           let data = try? Data(contentsOf: folder.appendingPathComponent(clip.transcriptName)),
           let saved = try? JSONDecoder().decode(ClipTranscript.self, from: data),
           saved.version == ClipTranscript.currentVersion {
            transcripts[name] = saved
            writeCache(saved, for: name)
            status[name] = nil
            return
        }

        guard await download(name) else { return }
        let subtitleFile = subtitleName(for: clip, english: false)
        let englishFile = subtitleName(for: clip, english: true)
        for file in [subtitleFile, englishFile].compactMap({ $0 }) { await download(file) }

        status[name] = .working("Starting", 0)
        let video = folder.appendingPathComponent(name)
        let subtitles = subtitleFile.map { folder.appendingPathComponent($0) }
        let english = englishFile.map { folder.appendingPathComponent($0) }
        let progress: Transcriber.Progress = { stage, fraction in
            Task { @MainActor in
                if case .working = self.status[name] { self.status[name] = .working(stage, fraction) }
            }
        }
        let result = await Task.detached(priority: .utility) { () -> Result<ClipTranscript, Error> in
            do {
                var transcript = try await Transcriber.make(video: video, subtitles: subtitles, english: english, progress: progress)
                let provider = Self.provider
                if provider.apiKey != nil, !transcript.isTranslated {
                    if let translated = try? await Transcriber.translate(transcript, provider: provider, progress: progress) {
                        transcript = translated
                    }
                }
                return .success(transcript)
            } catch {
                return .failure(error)
            }
        }.value

        switch result {
        case .success(let transcript):
            store(transcript, for: clip)
            status[name] = nil
            if transcript.isTranslated == false, Self.provider.apiKey != nil { untranslatable.insert(name) }
        case .failure(let error):
            status[name] = .failed(error.localizedDescription)
        }
        evict(except: nearby)
    }

    /// The clip on screen and the next two.
    private var nearby: Set<String> {
        guard clips.indices.contains(current) else { return [] }
        return Set(clips[current..<min(clips.count, current + 3)].map(\.name))
    }

    private func translate(_ clip: Clip) async {
        guard let transcript = transcripts[clip.name] else { return }
        let name = clip.name
        let provider = Self.provider
        let progress: Transcriber.Progress = { _, _ in }
        let result = await Task.detached(priority: .utility) { () -> ClipTranscript? in
            try? await Transcriber.translate(transcript, provider: provider, progress: progress)
        }.value
        if let result {
            store(result, for: clip)
        } else {
            untranslatable.insert(name)
        }
    }

    /// The Chinese (or English) subtitle file next to a video, if there is one.
    private func subtitleName(for clip: Clip, english: Bool) -> String? {
        let base = clip.title
        let tags = english ? [".en", ".eng", ".english"] : [".zh", ".chs", ".cht", ".sc", ".tc", ".zh-Hans", ".zh-CN", ".chi", ""]
        for tag in tags {
            for ext in [".srt", ".vtt"] where names.contains(base + tag + ext) {
                return base + tag + ext
            }
        }
        return nil
    }

    // MARK: Saving transcripts

    private func store(_ transcript: ClipTranscript, for clip: Clip) {
        transcripts[clip.name] = transcript
        writeCache(transcript, for: clip.name)
        // next to the video too, so it travels with it
        guard let folder, let data = try? Self.encoder.encode(transcript) else { return }
        let url = folder.appendingPathComponent(clip.transcriptName)
        var error: NSError?
        NSFileCoordinator().coordinate(writingItemAt: url, options: .forReplacing, error: &error) { target in
            try? data.write(to: target, options: .atomic)
        }
        if error == nil { names.insert(clip.transcriptName) }
    }

    private static let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.outputFormatting = [.withoutEscapingSlashes]
        return e
    }()

    private func cacheURL(_ name: String) -> URL {
        Self.cacheDirectory.appendingPathComponent(name.replacingOccurrences(of: "/", with: "_") + ".json")
    }

    private func writeCache(_ transcript: ClipTranscript, for name: String) {
        try? FileManager.default.createDirectory(at: Self.cacheDirectory, withIntermediateDirectories: true)
        if let data = try? Self.encoder.encode(transcript) { try? data.write(to: cacheURL(name), options: .atomic) }
    }

    private func loadCache() {
        guard let files = try? FileManager.default.contentsOfDirectory(at: Self.cacheDirectory, includingPropertiesForKeys: nil)
        else { return }
        let decoder = JSONDecoder()
        for file in files where file.pathExtension == "json" {
            guard let data = try? Data(contentsOf: file),
                  let t = try? decoder.decode(ClipTranscript.self, from: data),
                  t.version == ClipTranscript.currentVersion else { continue }
            transcripts[file.deletingPathExtension().lastPathComponent] = t
        }
    }
}
