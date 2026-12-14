import Foundation
import Network
import UIKit

/// Where the Watch tab's videos come from, and what is on the phone.
///
/// - **A folder in Files** (iCloud Drive, On My iPhone, or any other place Files can open). The app downloads the
///   clip on screen and the next two, and hands the others back to iCloud.
/// - **A Nextcloud (or other WebDAV) server.** The clip on screen streams; the next two are downloaded ahead into the
///   app's own cache, and every clip is deleted from the phone once it is swiped past. The cache has a size limit,
///   can wait for Wi-Fi, and clips can be downloaded ahead for watching offline.
///
/// Videos can also be **kept**: a kept video is downloaded and stays on the phone until it is let go, whatever is
/// swiped past, and plays without a connection. From a server the last list of the folder is remembered too, so the
/// kept videos can be found when the server can't be reached.
///
/// Each video's transcript is kept on the phone and written next to the video as `<name>.shuo.json`, so it is only
/// made once.
@MainActor
final class ClipLibrary: ObservableObject {
    static let shared = ClipLibrary()

    enum Status: Equatable {
        case waiting
        case downloading
        case working(String, Double)
        case failed(String)
    }

    enum Source: Equatable, Sendable {
        case folder(URL)
        case server(WebDAVServer)
    }

    @Published private(set) var source: Source?
    @Published private(set) var sourceName: String?
    @Published private(set) var clips: [Clip] = []
    @Published private(set) var transcripts: [String: ClipTranscript] = [:]
    /// Lines made so far for clips still being worked on (a long video shows these while the rest is made).
    @Published private(set) var drafts: [String: ClipTranscript] = [:]
    @Published private(set) var status: [String: Status] = [:]
    /// Videos that can play now: on the phone, or (from a server) streamable.
    @Published private(set) var playable: Set<String> = []
    @Published private(set) var watched: Set<String>
    @Published private(set) var listing = false
    @Published var problem: String?
    /// Clips downloaded ahead for watching offline; each is deleted once it is swiped past.
    @Published private(set) var offline: [String] = []
    /// Bytes of video in the app's cache (server videos).
    @Published private(set) var cacheBytes: Int64 = 0
    @Published private(set) var onCellular = false
    /// Videos chosen to stay on the phone.
    @Published private(set) var kept: Set<String>
    /// Kept videos on their way to the phone right now.
    @Published private(set) var keeping: Set<String> = []
    /// Bytes of kept server videos on the phone.
    @Published private(set) var keptBytes: Int64 = 0
    /// The server couldn't be reached, and the list shown is the one remembered from last time.
    @Published private(set) var offlineList = false

    /// Every file in the folder and the folders inside it, as paths (for subtitle files and transcripts next to the
    /// videos).
    private var names: Set<String> = []
    private var current = 0
    private var worker: Task<Void, Never>?
    /// Videos this app brought onto the phone, which it may remove again.
    private var fetched: Set<String> = []
    private var downloads: [String: Task<Bool, Never>] = [:]
    private var offlineTask: Task<Void, Never>?
    private var keepWorker: Task<Void, Never>?
    /// Kept videos that couldn't be downloaded (not tried again until the folder is listed again).
    private var keepFailed: Set<String> = []
    /// Clips whose translation failed this session (not retried until the next launch or a manual retry).
    private var untranslatable: Set<String> = []
    private let monitor = NWPathMonitor()

    static let keepVideosKey = "watchKeepVideos"
    static let cacheLimitKey = "watchCacheLimitMB"
    static let wifiOnlyKey = "watchWifiOnly"
    private static let bookmarkKey = "watchFolderBookmark"
    private static let serverKey = "watchServer"
    private static let sourceKey = "watchSource"
    private static let watchedKey = "watchWatched"
    private static let keptKey = "watchKept"

    private static var transcriptDirectory: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Watch", isDirectory: true)
    }

    /// Server videos on the phone. In Caches, so iOS may also clear it when space runs out.
    nonisolated static var videoDirectory: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("WatchVideos", isDirectory: true)
    }

    /// Kept server videos. Not in Caches, so iOS leaves them alone; not backed up.
    nonisolated static var keptDirectory: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("WatchKept", isDirectory: true)
    }

    /// The last list of the server's folder, for when it can't be reached.
    private static var listingURL: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("watch-listing.json")
    }

    private var cacheLimit: Int64 {
        let mb = UserDefaults.standard.object(forKey: Self.cacheLimitKey) as? Int ?? 300
        return Int64(mb) * 1_000_000
    }

    private var wifiOnly: Bool { UserDefaults.standard.bool(forKey: Self.wifiOnlyKey) }

    private init() {
        watched = Set(UserDefaults.standard.stringArray(forKey: Self.watchedKey) ?? [])
        kept = Set(UserDefaults.standard.stringArray(forKey: Self.keptKey) ?? [])
        loadTranscripts()
        monitor.pathUpdateHandler = { [weak self] path in
            let expensive = path.isExpensive || path.isConstrained
            let connected = path.status == .satisfied
            Task { @MainActor in
                guard let self else { return }
                let was = self.onCellular
                self.onCellular = expensive
                if connected, self.offlineList {
                    self.refresh()   // the connection is back: read the folder itself
                } else if was && !expensive {
                    self.focus(on: self.current)   // back on Wi-Fi: catch up
                }
            }
        }
        monitor.start(queue: DispatchQueue(label: "shuo.watch.network"))
        cacheBytes = Self.directorySize(Self.videoDirectory)
        keptBytes = Self.directorySize(Self.keptDirectory)

        if UserDefaults.standard.string(forKey: Self.sourceKey) == "server",
           let data = UserDefaults.standard.data(forKey: Self.serverKey),
           let server = try? JSONDecoder().decode(WebDAVServer.self, from: data) {
            use(.server(server))
        } else if let data = UserDefaults.standard.data(forKey: Self.bookmarkKey) {
            var stale = false
            if let url = try? URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) {
                openFolder(url, remember: stale)
            }
        }
    }

    var server: WebDAVServer? {
        if case .server(let s) = source { return s }
        return nil
    }

    /// The server saved in Settings (even while a folder is in use), for filling in the form.
    var savedServer: WebDAVServer? {
        UserDefaults.standard.data(forKey: Self.serverKey).flatMap { try? JSONDecoder().decode(WebDAVServer.self, from: $0) }
    }

    // MARK: Choosing where videos come from

    /// Uses a folder picked in Files.
    func choose(_ url: URL) {
        openFolder(url, remember: true)
    }

    private func openFolder(_ url: URL, remember: Bool) {
        guard url.startAccessingSecurityScopedResource() || FileManager.default.isReadableFile(atPath: url.path) else {
            problem = "Shuō can't open that folder any more. Choose it again."
            return
        }
        if remember, let data = try? url.bookmarkData() {
            UserDefaults.standard.set(data, forKey: Self.bookmarkKey)
        }
        UserDefaults.standard.set("folder", forKey: Self.sourceKey)
        use(.folder(url))
    }

    /// Checks the server and the password, creates the folder if asked to, then uses it.
    func connect(_ server: WebDAVServer, password: String, createFolder: Bool) async throws {
        let old = Keychain.get(WebDAVServer.passwordAccount)
        Keychain.set(password, for: WebDAVServer.passwordAccount)
        do {
            if createFolder { try await WebDAV.makeFolder(server) }
            _ = try await WebDAV.folders(server)   // one request: the login and the folder are right
        } catch {
            Keychain.set(old, for: WebDAVServer.passwordAccount)
            throw error
        }
        UserDefaults.standard.set(try? JSONEncoder().encode(server), forKey: Self.serverKey)
        UserDefaults.standard.set("server", forKey: Self.sourceKey)
        use(.server(server))
    }

    private func use(_ new: Source) {
        if case .folder(let old) = source, new != source { old.stopAccessingSecurityScopedResource() }
        if new != source {
            // a different place: forget what was on the phone from the old one
            if source != nil {
                clearCache()
                clearKept()
            }
            offlineTask?.cancel()
            offline = []
            offlineList = false
            clips = []
            names = []
            playable = []
            fetched = []
            status = [:]
            current = 0
        }
        source = new
        switch new {
        case .folder(let url): sourceName = url.lastPathComponent
        case .server(let s): sourceName = s.title
        }
        refresh()
    }

    /// Lists the folder again (new videos, removed ones).
    func refresh() {
        guard let source, !listing else { return }
        listing = true
        Task {
            let found: Result<Set<String>, Error>
            switch source {
            case .folder(let url):
                found = await Task.detached(priority: .userInitiated) { Self.list(url) }.value
            case .server(let server):
                do { found = .success(try await WebDAV.list(server)) } catch { found = .failure(error) }
            }
            listing = false
            guard source == self.source else { return }
            let all: Set<String>
            switch found {
            case .failure(let error):
                // a server that can't be reached: the list from last time, to watch the videos kept on the phone
                // (not when a list read this session is on screen: that one is newer)
                guard case .server(let server) = source, offlineList || clips.isEmpty,
                      let remembered = Self.rememberedListing(of: server) else {
                    problem = "The folder couldn't be read: \(error.localizedDescription)"
                    return
                }
                all = remembered
                offlineList = true
            case .success(let listed):
                all = listed
                offlineList = false
                if case .server(let server) = source { Self.rememberListing(listed, of: server) }
            }
            names = all
            let videos = all.filter { Clip.videoExtensions.contains(($0 as NSString).pathExtension.lowercased()) }
            let shown = Set(clips.map(\.name))
            // keep the order already on screen; new videos go after, unwatched ones first
            // (without a connection: the ones on the phone first)
            let here: Set<String> = offlineList ? videos.filter { isOnPhone($0) } : []
            let fresh = videos.filter { !shown.contains($0) }.sorted { a, b in
                let ha = here.contains(a), hb = here.contains(b)
                if ha != hb { return ha }
                let wa = watched.contains(a), wb = watched.contains(b)
                if wa != wb { return !wa }
                return a.localizedStandardCompare(b) == .orderedAscending
            }
            let stay = clips.map(\.name).filter { videos.contains($0) }
            clips = (stay + fresh).map(Clip.init(name:))
            if case .server = source { playable = offlineList ? here : videos }   // streams
            keepFailed = []
            kick()
            focus(on: clips.indices.contains(current) ? current : 0)
            if !offlineList { fetchKept() }
        }
    }

    private struct Listing: Codable {
        var folder: String
        var names: [String]
    }

    private static func rememberListing(_ names: Set<String>, of server: WebDAVServer) {
        let listing = Listing(folder: server.folderURL?.absoluteString ?? "", names: Array(names))
        if let data = try? JSONEncoder().encode(listing) { try? data.write(to: listingURL, options: .atomic) }
    }

    private static func rememberedListing(of server: WebDAVServer) -> Set<String>? {
        guard let data = try? Data(contentsOf: listingURL),
              let listing = try? JSONDecoder().decode(Listing.self, from: data),
              listing.folder == server.folderURL?.absoluteString ?? "" else { return nil }
        return Set(listing.names)
    }

    /// The files in a folder and the folders inside it (up to four levels down), as paths inside the folder.
    /// iCloud files that aren't on the phone may be listed as ".name.icloud".
    nonisolated private static func list(_ folder: URL) -> Result<Set<String>, Error> {
        var error: NSError?
        var result: Result<Set<String>, Error> = .success([])
        NSFileCoordinator().coordinate(readingItemAt: folder, options: [], error: &error) { url in
            let fm = FileManager.default
            var names = Set<String>()
            var queue: [(String, Int)] = [("", 0)]
            while !queue.isEmpty {
                let (path, depth) = queue.removeFirst()
                let dir = path.isEmpty ? url : url.appendingPathComponent(path, isDirectory: true)
                let items: [String]
                do {
                    items = try fm.contentsOfDirectory(atPath: dir.path)
                } catch {
                    if path.isEmpty { result = .failure(error); return }
                    continue
                }
                let prefix = path.isEmpty ? "" : path + "/"
                for item in items {
                    if item.hasPrefix("."), item.hasSuffix(".icloud") {
                        names.insert(prefix + String(item.dropFirst().dropLast(7)))
                        continue
                    }
                    guard !item.hasPrefix(".") else { continue }
                    var isDir: ObjCBool = false
                    if fm.fileExists(atPath: dir.appendingPathComponent(item).path, isDirectory: &isDir), isDir.boolValue {
                        if depth < 4 { queue.append((prefix + item, depth + 1)) }
                    } else {
                        names.insert(prefix + item)
                    }
                }
            }
            result = .success(names)
        }
        if let error { return .failure(error) }
        return result
    }

    // MARK: Playing

    /// What the player opens for a clip: the file on the phone, or the server's address with the login.
    func playback(of clip: Clip) -> (url: URL, headers: [String: String])? {
        switch source {
        case .folder(let folder):
            return (folder.appendingPathComponent(clip.name), [:])
        case .server(let server):
            let keptFile = Self.keptURL(clip.name)
            if FileManager.default.fileExists(atPath: keptFile.path) { return (keptFile, [:]) }
            let cached = Self.cachedURL(clip.name)
            if FileManager.default.fileExists(atPath: cached.path) { return (cached, [:]) }
            guard let url = server.url(of: clip.name) else { return nil }
            return (url, server.headers)
        case nil:
            return nil
        }
    }

    /// The feed moved to the clip at `index`: get it and the next two ready, and let the others go.
    func focus(on index: Int) {
        guard clips.indices.contains(index) else { return }
        current = index
        // offline clips that have been swiped past are done with
        let passed = Set(clips[..<index].map(\.name))
        offline.removeAll { passed.contains($0) }

        let ahead = nearby
        let mayFetchAhead: Bool = {
            if case .server = source { return !(wifiOnly && onCellular) }
            return true
        }()
        for name in ahead where !offlineList && !fetched.contains(name) && (name == clips[index].name || mayFetchAhead) {
            if case .folder = source, playable.contains(name) { continue }
            // from a server the clip on screen streams; it is downloaded only if its subtitles need the video
            if case .server = source, name == clips[index].name { continue }
            Task { _ = await self.download(name) }
        }
        evict(except: ahead)
        kick()
    }

    /// The clip on screen and the next two.
    private var nearby: Set<String> {
        guard clips.indices.contains(current) else { return [] }
        return Set(clips[current..<min(clips.count, current + 3)].map(\.name))
    }

    func markWatched(_ clip: Clip) {
        guard !watched.contains(clip.name) else { return }
        watched.insert(clip.name)
        UserDefaults.standard.set(Array(watched), forKey: Self.watchedKey)
    }

    func setWatched(_ clip: Clip, _ seen: Bool) {
        if seen { watched.insert(clip.name) } else { watched.remove(clip.name) }
        UserDefaults.standard.set(Array(watched), forKey: Self.watchedKey)
    }

    // MARK: Kept videos

    /// Whether a video's file is on the phone now.
    func isOnPhone(_ name: String) -> Bool {
        switch source {
        case .folder:
            return playable.contains(name)
        case .server:
            let fm = FileManager.default
            return fm.fileExists(atPath: Self.keptURL(name).path) || fm.fileExists(atPath: Self.cachedURL(name).path)
        case nil:
            return false
        }
    }

    /// Keeps videos on the phone: they are downloaded one after the other, and stay until they are let go.
    func keep(_ chosen: [Clip]) {
        guard source != nil else { return }
        for clip in chosen {
            kept.insert(clip.name)
            keepFailed.remove(clip.name)
        }
        UserDefaults.standard.set(Array(kept), forKey: Self.keptKey)
        fetchKept()
    }

    /// Lets a kept video go: it is on the phone only while it is near the one on screen, like the others.
    func unkeep(_ clip: Clip) {
        guard kept.contains(clip.name) else { return }
        kept.remove(clip.name)
        UserDefaults.standard.set(Array(kept), forKey: Self.keptKey)
        if case .server = source {
            try? FileManager.default.removeItem(at: Self.keptURL(clip.name))
            keptBytes = Self.directorySize(Self.keptDirectory)
        }
        evict(except: nearby)
    }

    /// Lets every kept video go.
    func clearKept() {
        keepWorker?.cancel()
        keepWorker = nil
        keeping = []
        kept = []
        UserDefaults.standard.set([String](), forKey: Self.keptKey)
        try? FileManager.default.removeItem(at: Self.keptDirectory)
        keptBytes = 0
        evict(except: nearby)
    }

    /// Whether a kept video is where it stays: in the kept folder (server), or on the phone (Files).
    private func isSettled(_ name: String) -> Bool {
        if case .server = source { return FileManager.default.fileExists(atPath: Self.keptURL(name).path) }
        return playable.contains(name)
    }

    /// Downloads the kept videos that aren't on the phone yet, one at a time, in the order of the list.
    private func fetchKept() {
        guard keepWorker == nil, !offlineList, let started = source else { return }
        keepWorker = Task {
            while !Task.isCancelled, self.source == started,
                  let name = self.clips.map(\.name).first(where: {
                      self.kept.contains($0) && !self.keepFailed.contains($0) && !self.isSettled($0)
                  }) {
                self.keeping = [name]
                let ok = await self.download(name)
                guard !Task.isCancelled, self.source == started else { break }
                if ok, self.kept.contains(name) { self.settle(name) }
                if !self.isSettled(name) { self.keepFailed.insert(name) }
            }
            if !Task.isCancelled {
                self.keeping = []
                self.keepWorker = nil
            }
        }
    }

    /// Moves a downloaded server video out of the cache to where kept videos stay.
    private func settle(_ name: String) {
        guard case .server = source else { return }
        let fm = FileManager.default
        let from = Self.cachedURL(name), to = Self.keptURL(name)
        guard fm.fileExists(atPath: from.path) else { return }
        try? fm.createDirectory(at: Self.keptDirectory, withIntermediateDirectories: true)
        var dir = Self.keptDirectory
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? dir.setResourceValues(values)
        try? fm.removeItem(at: to)
        if (try? fm.moveItem(at: from, to: to)) != nil { fetched.remove(name) }
        cacheBytes = Self.directorySize(Self.videoDirectory)
        keptBytes = Self.directorySize(Self.keptDirectory)
    }

    /// Makes the transcript of a clip again (and its translation).
    func redo(_ clip: Clip) {
        transcripts[clip.name] = nil
        untranslatable.remove(clip.name)
        status[clip.name] = nil
        try? FileManager.default.removeItem(at: transcriptURL(clip.name))
        if case .folder(let folder) = source {
            try? FileManager.default.removeItem(at: folder.appendingPathComponent(clip.transcriptName))
        }
        names.remove(clip.transcriptName)
        kick()
    }

    /// Tries translating again (after adding a key, for example).
    func retryTranslations() {
        untranslatable = []
        kick()
    }

    // MARK: Offline and the cache

    /// Downloads the next `count` clips (from the one on screen) to watch without a connection.
    func downloadAhead(_ count: Int) {
        guard case .server = source, clips.indices.contains(current) else { return }
        let next = clips[current..<min(clips.count, current + count)].map(\.name)
        for name in next where !offline.contains(name) { offline.append(name) }
        offlineTask?.cancel()
        offlineTask = Task {
            for name in self.offline {
                if Task.isCancelled { return }
                _ = await self.download(name)
            }
        }
    }

    func cancelOffline() {
        offlineTask?.cancel()
        offline = []
        evict(except: nearby)
    }

    /// Deletes every downloaded server video (transcripts and saved words stay).
    func clearCache() {
        offlineTask?.cancel()
        offline = []
        try? FileManager.default.removeItem(at: Self.videoDirectory)
        if case .server = source { fetched = [] }
        cacheBytes = 0
    }

    nonisolated static func cachedURL(_ name: String) -> URL {
        let safe = name.replacingOccurrences(of: "%", with: "%25").replacingOccurrences(of: "/", with: "%2F")
        return videoDirectory.appendingPathComponent(safe)
    }

    nonisolated static func keptURL(_ name: String) -> URL {
        let safe = name.replacingOccurrences(of: "%", with: "%25").replacingOccurrences(of: "/", with: "%2F")
        return keptDirectory.appendingPathComponent(safe)
    }

    nonisolated private static func directorySize(_ dir: URL) -> Int64 {
        let files = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files.reduce(0) { $0 + Int64((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }

    // MARK: Downloading

    /// Brings a file onto the phone. True when it is there.
    @discardableResult
    private func download(_ name: String) async -> Bool {
        if let running = downloads[name] { return await running.value }
        guard let source else { return false }
        let isVideo = Clip.videoExtensions.contains((name as NSString).pathExtension.lowercased())
        if case .server = source {
            if FileManager.default.fileExists(atPath: Self.keptURL(name).path) { return true }
            if FileManager.default.fileExists(atPath: Self.cachedURL(name).path) {
                fetched.insert(name)
                return true
            }
        }
        if isVideo, status[name] == nil || status[name] == .waiting, transcripts[name] == nil { status[name] = .downloading }
        let task = Task.detached(priority: .userInitiated) { () -> Result<Bool, Error> in
            do {
                switch source {
                case .folder(let folder):
                    return .success(try await Self.bringHome(folder.appendingPathComponent(name)))
                case .server(let server):
                    try await WebDAV.download(name, from: server, to: Self.cachedURL(name))
                    return .success(true)
                }
            } catch {
                return .failure(error)
            }
        }
        let wrapped = Task<Bool, Never> {
            switch await task.value {
            case .success(let broughtHere):
                if broughtHere { self.fetched.insert(name) }
                return true
            case .failure(let error):
                if isVideo { self.status[name] = .failed("Couldn't download: \(error.localizedDescription)") }
                return false
            }
        }
        downloads[name] = wrapped
        let ok = await wrapped.value
        downloads[name] = nil
        guard source == self.source else { return false }
        if isVideo {
            if ok {
                playable.insert(name)
                if status[name] == .downloading { status[name] = nil }
            }
            if case .server = source {
                cacheBytes = Self.directorySize(Self.videoDirectory)
                trimCache()
            }
        }
        return ok
    }

    /// Waits until an iCloud (or other Files) file is on the phone. Returns whether it had to be downloaded.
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

    /// Clips being worked on right now, which must stay on the phone.
    private var busy: Set<String> {
        Set(status.compactMap { name, s -> String? in
            if case .working = s { return name }
            return nil
        })
    }

    /// Removes the videos the app brought onto the phone, except the ones near the clip on screen.
    private func evict(except keep: Set<String>) {
        guard let source else { return }
        let keep = keep.union(busy).union(offline).union(kept)
        for name in fetched where !keep.contains(name) && downloads[name] == nil {
            switch source {
            case .folder(let folder):
                guard !UserDefaults.standard.bool(forKey: Self.keepVideosKey) else { return }
                if (try? FileManager.default.evictUbiquitousItem(at: folder.appendingPathComponent(name))) != nil {
                    fetched.remove(name)
                    playable.remove(name)
                }
            case .server:
                try? FileManager.default.removeItem(at: Self.cachedURL(name))
                fetched.remove(name)
            }
        }
        if case .server = source { cacheBytes = Self.directorySize(Self.videoDirectory) }
    }

    /// Keeps server videos under the size limit: oldest first, never the ones near the clip on screen or offline.
    private func trimCache() {
        guard case .server = source, cacheBytes > cacheLimit else { return }
        let keep = nearby.union(busy).union(offline).union(kept)
        let fm = FileManager.default
        let keys: [URLResourceKey] = [.fileSizeKey, .contentModificationDateKey]
        let files = ((try? fm.contentsOfDirectory(at: Self.videoDirectory, includingPropertiesForKeys: keys)) ?? [])
            .sorted {
                let a = (try? $0.resourceValues(forKeys: Set(keys)).contentModificationDate) ?? .distantPast
                let b = (try? $1.resourceValues(forKeys: Set(keys)).contentModificationDate) ?? .distantPast
                return a < b
            }
        var total = cacheBytes
        for file in files where total > cacheLimit {
            // the file is named after the clip's path, with "/" written as "%2F"
            let name = file.lastPathComponent.removingPercentEncoding ?? file.lastPathComponent
            guard !keep.contains(name) else { continue }
            total -= Int64((try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
            try? fm.removeItem(at: file)
            fetched.remove(name)
        }
        cacheBytes = Self.directorySize(Self.videoDirectory)
    }

    // MARK: Making transcripts

    private func kick() {
        guard worker == nil, source != nil else { return }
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
    /// From a server on mobile data with "Wi-Fi only" on, only the clip on screen is downloaded for this.
    private func nextJob() -> (Clip, Job)? {
        guard !clips.isEmpty, clips.indices.contains(current) else { return nil }
        let n = clips.count
        var order = (0..<n).map { (current + $0) % n }.map { clips[$0] }
        // without a connection, only the videos on the phone can be worked on
        if offlineList { order = order.filter { isOnPhone($0.name) } }
        if case .server = source, wifiOnly, onCellular {
            order = order.filter { $0.name == clips[current].name || names.contains($0.transcriptName) }
        }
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

    /// Where a file of the folder is on the phone once `download` has brought it there.
    private func localURL(_ name: String) -> URL? {
        switch source {
        case .folder(let folder): return folder.appendingPathComponent(name)
        case .server:
            let keptFile = Self.keptURL(name)
            return FileManager.default.fileExists(atPath: keptFile.path) ? keptFile : Self.cachedURL(name)
        case nil: return nil
        }
    }

    private func transcribe(_ clip: Clip) async {
        let name = clip.name
        let started = source

        // made before (on another phone, or before reinstalling): read it from the folder
        if names.contains(clip.transcriptName), await download(clip.transcriptName),
           let url = localURL(clip.transcriptName), let data = try? Data(contentsOf: url),
           let saved = try? JSONDecoder().decode(ClipTranscript.self, from: data),
           saved.version == ClipTranscript.currentVersion {
            if case .server = source { try? FileManager.default.removeItem(at: url) }
            transcripts[name] = saved
            writeTranscript(saved, for: name)
            status[name] = nil
            return
        }

        // subtitle files first: they are tiny, and with them the video isn't needed at all
        let subtitleFiles = chineseSubtitles(for: clip)
        let englishFile = englishSubtitles(for: clip)
        for file in subtitleFiles + [englishFile].compactMap({ $0 }) { await download(file) }
        let subtitles = subtitleFiles.compactMap(localURL)
        let english = englishFile.flatMap(localURL)
        let fromFiles = subtitles.isEmpty ? nil
            : await Task.detached(priority: .userInitiated) { Transcriber.fromFiles(subtitles: subtitles, english: english) }.value
        guard source == started else { return }

        // no usable subtitle file: the video itself is read (on-screen subtitles or speech)
        var video: URL?
        if fromFiles == nil {
            guard await download(name), source == started, let local = localURL(name) else { return }
            video = local
        }

        status[name] = .working(fromFiles == nil ? "Starting" : "Reading the subtitle file", 0)
        // a long video takes a while: ask iOS for a little more time if the app is left meanwhile
        var background = UIBackgroundTaskIdentifier.invalid
        background = UIApplication.shared.beginBackgroundTask(withName: "Watch subtitles") {
            UIApplication.shared.endBackgroundTask(background)
            background = .invalid
        }
        defer {
            if background != .invalid { UIApplication.shared.endBackgroundTask(background) }
            drafts[name] = nil
        }
        let progress: Transcriber.Progress = { stage, fraction in
            Task { @MainActor in
                if case .working = self.status[name] { self.status[name] = .working(stage, fraction) }
            }
        }
        let partial: Transcriber.Partial = { draft in
            Task { @MainActor in
                if case .working = self.status[name] { self.drafts[name] = draft }
            }
        }
        let result = await Task.detached(priority: .utility) { () -> Result<ClipTranscript, Error> in
            do {
                var transcript: ClipTranscript
                if let fromFiles {
                    transcript = fromFiles
                } else if let video {
                    transcript = try await Transcriber.make(video: video, subtitles: subtitles, english: english,
                                                            progress: progress, partial: partial)
                } else {
                    throw AppError("The video couldn't be opened.")
                }
                partial(transcript)
                let provider = Self.provider
                if provider.apiKey != nil, !transcript.isTranslated {
                    if let translated = try? await Transcriber.translate(transcript, provider: provider,
                                                                         progress: progress, partial: partial) {
                        transcript = translated
                    }
                }
                return .success(transcript)
            } catch {
                return .failure(error)
            }
        }.value
        guard source == started else { return }

        switch result {
        case .success(let transcript):
            await store(transcript, for: clip)
            status[name] = nil
            if transcript.isTranslated == false, Self.provider.apiKey != nil { untranslatable.insert(name) }
        case .failure(let error):
            status[name] = .failed(error.localizedDescription)
        }
        if case .server = source {
            // subtitle files were only needed for this
            for file in subtitleFiles + [englishFile].compactMap({ $0 }) {
                try? FileManager.default.removeItem(at: Self.cachedURL(file))
            }
        }
        evict(except: nearby)
    }

    private func translate(_ clip: Clip) async {
        guard let transcript = transcripts[clip.name] else { return }
        let provider = Self.provider
        let progress: Transcriber.Progress = { _, _ in }
        let result = await Task.detached(priority: .utility) { () -> ClipTranscript? in
            try? await Transcriber.translate(transcript, provider: provider, progress: progress)
        }.value
        if let result {
            await store(result, for: clip)
        } else {
            untranslatable.insert(clip.name)
        }
    }

    private static let englishTags = [".en", ".eng", ".english"]

    /// The subtitle files next to a video that may hold its Chinese, most likely first: "name.zh.srt" and the like,
    /// then "name.srt", then any other "name.something.srt" (bilingual ones, for example). The transcriber uses the
    /// first that has Chinese in it.
    private func chineseSubtitles(for clip: Clip) -> [String] {
        let base = clip.base
        let preferred = [".zh", ".chs", ".cht", ".sc", ".tc", ".zh-Hans", ".zh-CN", ".zh-TW", ".chi", ""]
        var out: [String] = []
        for tag in preferred {
            for ext in [".srt", ".vtt"] where names.contains(base + tag + ext) { out.append(base + tag + ext) }
        }
        let others = names.filter { name in
            let lower = name.lowercased()
            return name.hasPrefix(base + ".") && (lower.hasSuffix(".srt") || lower.hasSuffix(".vtt"))
                && !out.contains(name) && !Self.englishTags.contains { lower.hasSuffix($0 + ".srt") || lower.hasSuffix($0 + ".vtt") }
        }
        return out + others.sorted()
    }

    /// The English subtitle file next to a video, if there is one.
    private func englishSubtitles(for clip: Clip) -> String? {
        for tag in Self.englishTags {
            for ext in [".srt", ".vtt"] where names.contains(clip.base + tag + ext) {
                return clip.base + tag + ext
            }
        }
        return nil
    }

    // MARK: Saving transcripts

    private func store(_ transcript: ClipTranscript, for clip: Clip) async {
        transcripts[clip.name] = transcript
        writeTranscript(transcript, for: clip.name)
        // next to the video too, so it travels with it
        guard let data = try? Self.encoder.encode(transcript) else { return }
        switch source {
        case .folder(let folder):
            let url = folder.appendingPathComponent(clip.transcriptName)
            var error: NSError?
            NSFileCoordinator().coordinate(writingItemAt: url, options: .forReplacing, error: &error) { target in
                try? data.write(to: target, options: .atomic)
            }
            if error == nil { names.insert(clip.transcriptName) }
        case .server(let server):
            if (try? await WebDAV.upload(data, as: clip.transcriptName, to: server)) != nil {
                names.insert(clip.transcriptName)
            }
        case nil:
            break
        }
    }

    private static let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.outputFormatting = [.withoutEscapingSlashes]
        return e
    }()

    /// The transcript's file on the phone. The clip's path is kept in the file name ("/" written as "%2F").
    private func transcriptURL(_ name: String) -> URL {
        let safe = name.replacingOccurrences(of: "%", with: "%25").replacingOccurrences(of: "/", with: "%2F")
        return Self.transcriptDirectory.appendingPathComponent(safe + ".json")
    }

    private func writeTranscript(_ transcript: ClipTranscript, for name: String) {
        try? FileManager.default.createDirectory(at: Self.transcriptDirectory, withIntermediateDirectories: true)
        if let data = try? Self.encoder.encode(transcript) { try? data.write(to: transcriptURL(name), options: .atomic) }
    }

    private func loadTranscripts() {
        guard let files = try? FileManager.default.contentsOfDirectory(at: Self.transcriptDirectory, includingPropertiesForKeys: nil)
        else { return }
        let decoder = JSONDecoder()
        for file in files where file.pathExtension == "json" {
            guard let data = try? Data(contentsOf: file),
                  let t = try? decoder.decode(ClipTranscript.self, from: data),
                  t.version == ClipTranscript.currentVersion else { continue }
            let stored = file.deletingPathExtension().lastPathComponent
            transcripts[stored.removingPercentEncoding ?? stored] = t
        }
    }
}
