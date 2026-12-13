import AVFoundation
import SwiftUI

/// Watch: videos from a folder, one per page, swiped up like a feed, with Chinese, pinyin and English under every
/// line. Tap a word to see what it means and save it for review.
struct WatchView: View {
    @StateObject private var library = ClipLibrary.shared
    @StateObject private var player = ClipPlayer.shared
    @ObservedObject private var saved = SavedWords.shared
    @State private var position: String?
    @State private var choosing = false
    @State private var showWords = false
    @State private var showServer = false
    @State private var showStorage = false
    @AppStorage(ClipLibrary.keepVideosKey) private var keepVideos = false
    @AppStorage("watchPinyin") private var pinyinMode = "all"
    @AppStorage("watchEnglish") private var showEnglish = true
    @AppStorage("watchShortLines") private var shortLines = true

    private var currentClip: Clip? {
        library.clips.first { $0.id == position } ?? library.clips.first
    }

    var body: some View {
        NavigationStack {
            content
                .navigationTitle("Watch")
                .navigationBarTitleDisplayMode(.inline)
                .toolbarBackground(Color.black, for: .navigationBar)
                .toolbarBackground(.visible, for: .navigationBar)
                .toolbarColorScheme(.dark, for: .navigationBar)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) { menu }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button { showWords = true } label: {
                            Label("Saved words", systemImage: saved.all.isEmpty ? "bookmark" : "bookmark.fill")
                        }
                    }
                }
        }
        .fileImporter(isPresented: $choosing, allowedContentTypes: [.folder]) { result in
            switch result {
            case .success(let url):
                player.stop()
                position = nil
                library.choose(url)
            case .failure(let error):
                library.problem = error.localizedDescription
            }
        }
        .sheet(isPresented: $showWords) { SavedWordsView() }
        .sheet(isPresented: $showServer) {
            ServerSettingsView {
                player.stop()
                position = nil
            }
        }
        .sheet(isPresented: $showStorage) { StorageSettingsView() }
        .alert("Watch", isPresented: Binding(get: { library.problem != nil }, set: { if !$0 { library.problem = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(library.problem ?? "")
        }
        .onDisappear { player.pause() }
        // load the dictionary now, so the first tapped word opens at once
        .task { await Task.detached(priority: .utility) { ChineseDictionary.shared.load() }.value }
    }

    @ViewBuilder private var content: some View {
        if library.sourceName == nil {
            FolderIntro(chooseFolder: { choosing = true }, connectServer: { showServer = true })
        } else if library.clips.isEmpty {
            VStack(spacing: 14) {
                if library.listing {
                    ProgressView()
                    Text("Looking in \(library.sourceName ?? "the folder")…").foregroundStyle(.secondary)
                } else {
                    Image(systemName: "film.stack").font(.system(size: 44)).foregroundStyle(.secondary)
                    Text("No videos in \(library.sourceName ?? "the folder") yet").font(.headline)
                    Text(library.server == nil ? "Add .mp4 or .mov files to it in the Files app, then look again."
                                               : "Upload .mp4 or .mov files to that folder in Nextcloud, then look again.")
                        .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    Button("Look again") { library.refresh() }.buttonStyle(.borderedProminent)
                    Button("Choose another folder") { choosing = true }
                    Button("Connect to Nextcloud") { showServer = true }
                }
            }
            .padding(30)
        } else {
            feed
        }
    }

    private var feed: some View {
        ScrollView(.vertical) {
            LazyVStack(spacing: 0) {
                ForEach(Array(library.clips.enumerated()), id: \.element.id) { index, clip in
                    ClipPage(clip: clip, number: index + 1, total: library.clips.count,
                             isCurrent: currentClip?.id == clip.id)
                        .containerRelativeFrame([.horizontal, .vertical])
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging)
        .scrollPosition(id: $position)
        .scrollIndicators(.hidden)
        .background(Color.black)
        .onChange(of: position) { _, new in
            guard let new, let index = library.clips.firstIndex(where: { $0.id == new }) else { return }
            if player.clipName != new { player.pause() }
            library.focus(on: index)
        }
        .onAppear {
            if let clip = currentClip, let index = library.clips.firstIndex(of: clip) { library.focus(on: index) }
        }
    }

    private var menu: some View {
        Menu {
            Section("Subtitles") {
                Picker("Pinyin", selection: $pinyinMode) {
                    Text("Pinyin on every word").tag("all")
                    Text("Pinyin on new words only").tag("new")
                    Text("No pinyin").tag("none")
                }
                Toggle("English line", isOn: $showEnglish)
                Toggle("Shorter lines", isOn: $shortLines)
            }
            Section("This video") {
                if let clip = currentClip {
                    Button("Make subtitles again", systemImage: "arrow.clockwise") { library.redo(clip) }
                }
                Button("Translate again", systemImage: "character.bubble") { library.retryTranslations() }
            }
            if library.server != nil {
                Section("Offline") {
                    Button("Download next 10 for offline", systemImage: "arrow.down.to.line") { library.downloadAhead(10) }
                    Button("Download next 25 for offline", systemImage: "arrow.down.to.line.compact") { library.downloadAhead(25) }
                    if !library.offline.isEmpty {
                        Button("Stop offline downloads (\(library.offline.count))", systemImage: "xmark.circle") { library.cancelOffline() }
                    }
                }
            }
            Section("Videos from: \(library.sourceName ?? "nowhere yet")") {
                Button("Look for new videos", systemImage: "arrow.down.circle") { library.refresh() }
                Button("Use a folder in Files…", systemImage: "folder") { choosing = true }
                Button("Use Nextcloud…", systemImage: "server.rack") { showServer = true }
                if library.server != nil {
                    Button("Storage on this iPhone…", systemImage: "internaldrive") { showStorage = true }
                } else {
                    Toggle("Keep videos on this iPhone", isOn: $keepVideos)
                }
            }
        } label: {
            Image(systemName: "ellipsis.circle")
        }
    }
}

// MARK: - One video

private struct PickedWord: Identifiable {
    let token: ClipToken
    let line: ClipLine
    var id: String { "\(line.start)-\(token.zh)" }
}

struct ClipPage: View {
    let clip: Clip
    let number: Int
    let total: Int
    let isCurrent: Bool

    @ObservedObject private var library = ClipLibrary.shared
    @ObservedObject private var player = ClipPlayer.shared
    @ObservedObject private var saved = SavedWords.shared
    @EnvironmentObject private var learner: Learner
    @AppStorage("watchPinyin") private var pinyinMode = "all"
    @AppStorage("watchEnglish") private var showEnglish = true
    @State private var picked: PickedWord?
    @State private var resumeAfterCard = false
    @AppStorage("watchShortLines") private var shortLines = true
    /// Where the scrub bar is being dragged to.
    @State private var scrubbing: Double?

    /// The finished subtitles, or the lines made so far while a long video is still being worked on.
    /// The subtitles as shown: long lines cut into shorter pieces unless that is turned off.
    private var transcript: ClipTranscript? {
        guard let t = library.transcripts[clip.name] ?? library.drafts[clip.name] else { return nil }
        return shortLines ? t.shortened() : t
    }
    private var showsStatus: Bool {
        switch library.status[clip.name] {
        case .working, .failed: return true
        default: return library.transcripts[clip.name] == nil && library.drafts[clip.name] == nil
        }
    }
    private var playable: Bool { library.playable.contains(clip.name) }
    private var active: Bool { isCurrent && player.clipName == clip.name }
    private var time: Double { active ? player.time : 0 }

    var body: some View {
        ZStack {
            Color.black
            if active {
                PlayerLayerView(player: player.player)
            } else if isCurrent, !playable {
                VStack(spacing: 10) {
                    ProgressView().tint(.white)
                    Text("Getting the video…").font(.footnote).foregroundStyle(.white.opacity(0.7))
                }
            } else if isCurrent, playable, !active {
                VStack(spacing: 10) {
                    ProgressView().tint(.white)
                }
            }
            VStack(spacing: 10) {
                header
                Spacer(minLength: 0)
                if showsStatus { statusCard }
                subtitles
                if active, player.duration > 0 { scrubber }
                controls
            }
            .padding(.bottom, 6)
            if active, !player.playing, picked == nil {
                Image(systemName: "play.fill")
                    .font(.system(size: 54))
                    .foregroundStyle(.white.opacity(0.75))
                    .allowsHitTesting(false)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { if active { player.toggle() } }
        .task(id: "\(isCurrent)|\(playable)") {
            guard isCurrent, playable, let source = library.playback(of: clip) else { return }
            if player.clipName != clip.name {
                player.load(source.url, headers: source.headers, name: clip.name) {
                    library.markWatched(clip)
                    learner.log(.watch)
                }
            }
            player.play()
        }
        .onChange(of: isCurrent) { _, now in
            if !now, player.clipName == clip.name { player.pause() }
        }
        .sheet(item: $picked, onDismiss: {
            if resumeAfterCard, isCurrent { player.play() }
            resumeAfterCard = false
        }) { p in
            WordCard(token: p.token, line: p.line, clip: clip)
                .presentationDetents([.medium, .large])
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            Text("\(number)/\(total)")
                .font(.caption.monospacedDigit().bold())
                .padding(.horizontal, 7).padding(.vertical, 3)
                .background(.white.opacity(0.18), in: Capsule())
            VStack(alignment: .leading, spacing: 0) {
                Text(clip.title).font(.caption.bold()).lineLimit(1)
                if !clip.folder.isEmpty {
                    Text(clip.folder.contains("/") ? (clip.folder as NSString).deletingLastPathComponent + " · " + clip.fileTitle
                                                   : clip.fileTitle)
                        .font(.caption2).opacity(0.7).lineLimit(1)
                }
            }
            Spacer(minLength: 0)
            if library.watched.contains(clip.name) {
                Image(systemName: "checkmark.circle.fill").font(.caption)
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 14)
        .padding(.top, 8)
    }

    @ViewBuilder private var statusCard: some View {
        let status = library.status[clip.name]
        HStack(spacing: 10) {
            switch status {
            case .failed(let message):
                Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.yellow)
                VStack(alignment: .leading, spacing: 4) {
                    Text(message).font(.footnote)
                    Button("Try again") { library.redo(clip) }.font(.footnote.bold())
                }
            case .working(let stage, let fraction):
                ProgressView(value: min(1, max(0, fraction))).frame(width: 60).tint(.white)
                Text("\(stage)…").font(.footnote)
            case .downloading:
                ProgressView().tint(.white)
                Text("Downloading the video…").font(.footnote)
            case .waiting, .none:
                ProgressView().tint(.white)
                Text("Subtitles are waiting their turn…").font(.footnote)
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(.white)
        .padding(12)
        .background(.black.opacity(0.6), in: RoundedRectangle(cornerRadius: 12))
        .padding(.horizontal, 12)
    }

    @ViewBuilder private var subtitles: some View {
        if let transcript, let line = transcript.line(at: time) {
            VStack(spacing: 8) {
                FlowLayout(spacing: 4) {
                    ForEach(Array(line.tokens.enumerated()), id: \.offset) { _, token in
                        tokenView(token, line)
                    }
                }
                if showEnglish, let en = line.en, !en.isEmpty {
                    Text(en)
                        .font(.subheadline)
                        .foregroundStyle(.white.opacity(0.85))
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity)
            .background(.black.opacity(0.55), in: RoundedRectangle(cornerRadius: 14))
            .padding(.horizontal, 10)
        } else if let transcript, active, let next = transcript.lines.first(where: { $0.start > time + 0.05 }),
                  next.start - time > 4 {
            // a long stretch with nothing said (an opening song, say): show when the next line comes, and skip to it
            Button {
                player.seek(max(0, next.start - 0.3))
                player.play()
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "text.bubble")
                    Text("Next line in \(Self.clock(next.start - time))")
                    Text("Skip").bold()
                    Image(systemName: "forward.fill").font(.caption)
                }
                .font(.footnote)
                .foregroundStyle(.white)
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(.black.opacity(0.55), in: Capsule())
            }
            .buttonStyle(.plain)
        } else if transcript != nil {
            // between lines: keep the space so the controls don't jump
            Color.clear.frame(height: 1)
        }
    }

    @ViewBuilder private func tokenView(_ token: ClipToken, _ line: ClipLine) -> some View {
        if token.isWord {
            Button {
                resumeAfterCard = player.playing
                player.pause()
                picked = PickedWord(token: token, line: line)
            } label: {
                VStack(spacing: 1) {
                    Text(showsPinyin(token) ? token.py : " ")
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.8))
                    Text(token.zh)
                        .font(.title2.weight(.medium))
                        .foregroundStyle(saved.contains(token.zh) ? Color.yellow : Color.white)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        } else {
            Text(token.zh.trimmingCharacters(in: .whitespaces))
                .font(.title2)
                .foregroundStyle(.white)
                .padding(.top, 14)
        }
    }

    /// A bar to jump around in the video, with the time so far and the length.
    private var scrubber: some View {
        HStack(spacing: 8) {
            Text(Self.clock(scrubbing ?? time))
            Slider(value: Binding(get: { min(scrubbing ?? time, player.duration) }, set: { scrubbing = $0 }),
                   in: 0...max(player.duration, 0.1)) { editing in
                if !editing, let to = scrubbing {
                    player.seek(to)
                    scrubbing = nil
                }
            }
            Text(Self.clock(player.duration))
        }
        .font(.caption2.monospacedDigit())
        .foregroundStyle(.white.opacity(0.8))
        .tint(.white)
        .padding(.horizontal, 14)
    }

    /// 83.4 -> "1:23"
    static func clock(_ seconds: Double) -> String {
        let s = Int(max(0, seconds.isFinite ? seconds : 0))
        return String(format: "%d:%02d", s / 60, s % 60)
    }

    private func showsPinyin(_ token: ClipToken) -> Bool {
        switch pinyinMode {
        case "none": return false
        case "new": return (learner.items["w:" + token.zh]?.reps ?? 0) < 2
        default: return true
        }
    }

    private var controls: some View {
        let lines = transcript?.lines ?? []
        let index = transcript?.index(at: time)
        return HStack(spacing: 0) {
            control("backward.end.fill") {
                let i = max(0, (index ?? 0) - 1)
                if lines.indices.contains(i) { player.seek(lines[i].start) }
            }
            control("gobackward") {
                if let index, lines.indices.contains(index) { player.seek(lines[index].start) } else { player.seek(0) }
                player.play()
            }
            control(player.playing && active ? "pause.fill" : "play.fill") { player.toggle() }
            control("forward.end.fill") {
                let i = (index ?? -1) + 1
                if lines.indices.contains(i) { player.seek(lines[i].start) }
            }
            Button {
                player.rate = player.rate >= 1 ? 0.75 : (player.rate >= 0.75 ? 0.5 : 1)
            } label: {
                Text(player.rate == 1 ? "1×" : String(format: "%g×", player.rate))
                    .font(.callout.bold().monospacedDigit())
                    .frame(maxWidth: .infinity, minHeight: 40)
            }
        }
        .foregroundStyle(.white)
        .disabled(!active)
        .opacity(active ? 1 : 0.4)
        .padding(.horizontal, 10)
    }

    private func control(_ icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.title3).frame(maxWidth: .infinity, minHeight: 40)
        }
    }
}

// MARK: - A word

struct WordCard: View {
    let token: ClipToken
    let line: ClipLine
    let clip: Clip

    @ObservedObject private var saved = SavedWords.shared
    @EnvironmentObject private var coach: Coach
    @State private var entries: [ChineseDictionary.Entry] = []
    /// For a word the dictionary doesn't have: each of its characters.
    @State private var characters: [(String, ChineseDictionary.Entry)] = []
    @State private var looking = true

    private var isSaved: Bool { saved.contains(token.zh) }

    /// The English meaning to show first: the chat model's meaning in this line, else the dictionary's first sense,
    /// else the characters' meanings put together.
    private var meaning: String? {
        if let gloss = token.gloss, !gloss.isEmpty { return gloss }
        if let first = entries.first { return first.short }
        if !characters.isEmpty { return characters.map { $0.1.short }.joined(separator: " + ") }
        return nil
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .firstTextBaseline) {
                    Text(token.zh).font(.system(size: 46, weight: .medium))
                    Spacer()
                    Button {
                        Task { await coach.speak(token.zh) }
                    } label: {
                        Image(systemName: "speaker.wave.2.fill").font(.title2)
                    }
                }
                Text(token.py).font(.title3).foregroundStyle(.secondary)
                if let meaning {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(token.gloss?.isEmpty == false ? "Meaning in this line" : "Meaning")
                            .font(.caption).foregroundStyle(.secondary)
                        Text(meaning).font(.title3.weight(.semibold))
                    }
                } else if looking {
                    ProgressView()
                }
                if !entries.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Dictionary").font(.caption).foregroundStyle(.secondary)
                        ForEach(entries, id: \.self) { entry in
                            HStack(alignment: .firstTextBaseline, spacing: 10) {
                                Text(entry.marked).font(.subheadline.bold())
                                Text(entry.meaning).font(.subheadline)
                            }
                        }
                    }
                } else if !characters.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Character by character").font(.caption).foregroundStyle(.secondary)
                        ForEach(characters, id: \.0) { c, entry in
                            HStack(alignment: .firstTextBaseline, spacing: 10) {
                                Text(c).font(.title3)
                                Text(entry.marked).font(.subheadline.bold())
                                Text(entry.meaning).font(.subheadline)
                            }
                        }
                    }
                } else if !looking, meaning == nil {
                    Text("Not in the dictionary. Add a DeepSeek or Kimi key in Words › Settings to get the meaning of every word from the chat model.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if !looking, token.gloss == nil, ClipLibrary.provider.apiKey == nil, meaning != nil {
                    Text("Add a DeepSeek or Kimi key in Words › Settings to get each word's meaning in its line, and the line in English.")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Divider()
                VStack(alignment: .leading, spacing: 4) {
                    Text(line.zh).font(.body)
                    if let en = line.en { Text(en).font(.subheadline).foregroundStyle(.secondary) }
                }
                Button {
                    if isSaved {
                        saved.remove(token.zh)
                    } else {
                        saved.save(SavedWord(zh: token.zh, pinyin: token.py,
                                             meaning: meaning ?? "",
                                             line: line.zh, lineEn: line.en, clip: clip.name))
                    }
                } label: {
                    Label(isSaved ? "Saved" : "Save word", systemImage: isSaved ? "bookmark.fill" : "bookmark")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                if isSaved {
                    Text("It comes back in Words › Review on a spaced schedule. Tap again to remove it.")
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
            .padding(20)
        }
        .task {
            let zh = token.zh
            let found = await Task.detached { () -> ([ChineseDictionary.Entry], [(String, ChineseDictionary.Entry)]) in
                let dict = ChineseDictionary.shared
                let whole = dict.lookup(zh)
                guard whole.isEmpty, zh.count > 1 else { return (whole, []) }
                let parts = zh.filter(Pinyin.isHanzi).compactMap { c -> (String, ChineseDictionary.Entry)? in
                    dict.lookup(String(c)).first.map { (String(c), $0) }
                }
                return ([], parts)
            }.value
            entries = found.0
            characters = found.1
            looking = false
        }
    }
}

// MARK: - Saved words

struct SavedWordsView: View {
    @ObservedObject private var saved = SavedWords.shared
    @EnvironmentObject private var coach: Coach
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                if saved.all.isEmpty {
                    Text("Tap a word under a video, then Save word. Saved words come back in Words › Review.")
                        .foregroundStyle(.secondary)
                } else {
                    Section {
                        ForEach(saved.all) { word in
                            Button {
                                Task { await coach.speak(word.zh) }
                            } label: {
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                                        Text(word.zh).font(.title3.weight(.medium))
                                        Text(word.pinyin).foregroundStyle(.secondary)
                                    }
                                    Text(word.meaning).font(.subheadline)
                                    if let line = word.line {
                                        Text(line).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                                    }
                                }
                            }
                            .buttonStyle(.plain)
                        }
                        .onDelete { offsets in
                            for i in offsets { saved.remove(saved.all[i].zh) }
                        }
                    } footer: {
                        Text("These come back in Words › Review on a spaced schedule, with the words from the sheets.")
                    }
                }
            }
            .navigationTitle("Saved words")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
    }
}

// MARK: - Choosing the folder

private struct FolderIntro: View {
    let chooseFolder: () -> Void
    let connectServer: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Image(systemName: "play.rectangle.on.rectangle")
                    .font(.system(size: 46))
                    .foregroundStyle(Color.accentColor)
                Text("Learn from videos").font(.title.bold())
                Text("Swipe through your own Chinese videos with Chinese, pinyin and English under every line. Tap any word to see what it means and save it for review.")
                    .foregroundStyle(.secondary)
                step(1, "Make a folder for your videos: in iCloud Drive (or anywhere in the Files app), or on your Nextcloud.")
                step(2, "Put videos in it (.mp4 or .mov), from short clips up to about 10 minutes. Folders inside it are looked in too, so each video can have a folder of its own, named after it.")
                step(3, "A subtitle file next to the video with the same name (episode.srt, episode.zh.srt; episode.en.srt for English) gives the best subtitles. Without one, Shuō reads Chinese subtitles in the picture, or listens to the speech.")
                step(4, "For English translations, add a DeepSeek or Kimi key in Words › Settings.")
                Text("Videos stay in the folder. Shuō keeps only the one you're watching and the next two on the phone: from iCloud they go back to the cloud, from Nextcloud they stream and are deleted once you swipe past. Each video's subtitles are saved next to it as a small .shuo.json file, so they're only made once.")
                    .font(.footnote).foregroundStyle(.secondary)
                Button(action: chooseFolder) {
                    Label("Choose a folder in Files", systemImage: "folder").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                Button(action: connectServer) {
                    Label("Connect to Nextcloud", systemImage: "server.rack").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)
            }
            .padding(24)
        }
    }

    private func step(_ n: Int, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text("\(n)")
                .font(.footnote.bold())
                .frame(width: 24, height: 24)
                .background(Color.accentColor.opacity(0.18), in: Circle())
            Text(text).font(.subheadline)
        }
    }
}

// MARK: - The player

/// The one video player of the Watch tab. It plays the clip on screen and loops it.
@MainActor
final class ClipPlayer: ObservableObject {
    static let shared = ClipPlayer()

    let player = AVPlayer()
    @Published private(set) var clipName: String?
    @Published private(set) var time: Double = 0
    @Published private(set) var playing = false
    /// The clip's length in seconds (0 until it is known).
    @Published private(set) var duration: Double = 0
    @Published var rate: Float = 1 {
        didSet { if playing { player.rate = rate } }
    }

    private var timeObserver: Any?
    private var endObserver: NSObjectProtocol?
    private var onEnd: (() -> Void)?

    private init() {
        player.actionAtItemEnd = .none
        timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.1, preferredTimescale: 600),
                                                      queue: .main) { [weak self] t in
            MainActor.assumeIsolated {
                guard let self, t.seconds.isFinite else { return }
                self.time = t.seconds
            }
        }
    }

    /// Opens a clip: a file on the phone, or a stream (with `headers` for the server's login).
    func load(_ url: URL, headers: [String: String] = [:], name: String, onEnd: @escaping () -> Void) {
        let asset = headers.isEmpty ? AVURLAsset(url: url)
                                    : AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": headers])
        let item = AVPlayerItem(asset: asset)
        item.audioTimePitchAlgorithm = .timeDomain   // clear speech when slowed down
        if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
        endObserver = NotificationCenter.default.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification,
                                                             object: item, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                self.onEnd?()
                self.player.seek(to: .zero)
                if self.playing { self.player.rate = self.rate }
            }
        }
        self.onEnd = onEnd
        player.replaceCurrentItem(with: item)
        clipName = name
        time = 0
        duration = 0
        Task {
            if let length = try? await asset.load(.duration).seconds, length.isFinite, self.clipName == name {
                self.duration = length
            }
        }
    }

    func play() {
        guard player.currentItem != nil else { return }
        // the same audio setup as the rest of the app, so switching to Talk or a quiz doesn't break anything
        let session = AVAudioSession.sharedInstance()
        if session.category != .playAndRecord {
            try? session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
        }
        try? session.setActive(true)
        player.playImmediately(atRate: rate)
        playing = true
    }

    func pause() {
        player.pause()
        playing = false
    }

    func toggle() {
        if playing { pause() } else { play() }
    }

    func seek(_ seconds: Double) {
        player.seek(to: CMTime(seconds: max(0, seconds), preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
        time = max(0, seconds)
    }

    func stop() {
        pause()
        player.replaceCurrentItem(with: nil)
        clipName = nil
        time = 0
        duration = 0
    }
}

/// Shows the player's picture, without controls.
struct PlayerLayerView: UIViewRepresentable {
    let player: AVPlayer

    final class PlayerView: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }

    func makeUIView(context: Context) -> PlayerView {
        let view = PlayerView()
        view.backgroundColor = .black
        view.playerLayer.videoGravity = .resizeAspect
        view.playerLayer.player = player
        return view
    }

    func updateUIView(_ view: PlayerView, context: Context) {
        if view.playerLayer.player !== player { view.playerLayer.player = player }
    }
}
