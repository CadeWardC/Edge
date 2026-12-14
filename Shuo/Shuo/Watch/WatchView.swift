import AVFoundation
import SwiftUI

/// Watch: videos from a folder, one per page, swiped up like a feed, with Chinese, pinyin and English under every
/// line. Tap a word and the video waits while its meaning shows over the line; it can be saved for review.
struct WatchView: View {
    @StateObject private var library = ClipLibrary.shared
    @StateObject private var player = ClipPlayer.shared
    @ObservedObject private var saved = SavedWords.shared
    @State private var position: String?
    @State private var choosing = false
    @State private var showWords = false
    @State private var showServer = false
    @State private var showStorage = false
    @State private var showVideos = false
    @AppStorage(ClipLibrary.keepVideosKey) private var keepVideos = false
    @AppStorage("watchPinyin") private var pinyinMode = "all"
    @AppStorage("watchEnglish") private var showEnglish = true
    @AppStorage("watchShortLines") private var shortLines = true
    @AppStorage("watchSayWords") private var sayWords = true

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
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        if library.sourceName != nil {
                            Button { showVideos = true } label: {
                                Label("Videos", systemImage: "list.bullet")
                            }
                        }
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
        .sheet(isPresented: $showVideos) {
            VideoListView(current: currentClip?.id) { clip in
                showVideos = false
                position = clip.id
            }
        }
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
                Toggle("Say a word when tapped", isOn: $sayWords)
            }
            Section("This video") {
                if let clip = currentClip {
                    if library.kept.contains(clip.name) {
                        Button("Stop keeping it on this iPhone", systemImage: "checkmark.circle.fill") { library.unkeep(clip) }
                    } else {
                        Button("Keep on this iPhone", systemImage: "arrow.down.circle") { library.keep([clip]) }
                    }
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
                Button("Choose a video…", systemImage: "list.bullet") { showVideos = true }
                Button("Look for new videos", systemImage: "arrow.clockwise.circle") { library.refresh() }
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
    /// Where the word is in its line.
    let index: Int
    var id: String { "\(line.start)-\(index)-\(token.zh)" }
}

struct ClipPage: View {
    let clip: Clip
    let number: Int
    let total: Int
    let isCurrent: Bool

    @ObservedObject private var library = ClipLibrary.shared
    @ObservedObject private var player = ClipPlayer.shared
    @ObservedObject private var saved = SavedWords.shared
    @ObservedObject private var lookups = Lookups.shared
    @EnvironmentObject private var learner: Learner
    @EnvironmentObject private var coach: Coach
    @AppStorage("watchPinyin") private var pinyinMode = "all"
    @AppStorage("watchEnglish") private var showEnglish = true
    @AppStorage("watchSayWords") private var sayWords = true
    /// The tapped word: the video waits, and its meaning sits over the line until the video is tapped.
    @State private var picked: PickedWord?
    /// What the dictionary has on the tapped word (nil while it is being looked up).
    @State private var lookup: WordLookup?
    /// The word whose full card is open.
    @State private var detail: PickedWord?
    @State private var resumeAfterWord = false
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
                if let picked { bubble(picked) }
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
        .onTapGesture {
            if picked != nil { closeWord() } else if active { player.toggle() }
        }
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
            if !now {
                dropWord()
                if player.clipName == clip.name { player.pause() }
            }
        }
        // however the video got going again, the word's meaning goes away
        .onChange(of: player.playing) { _, now in
            if now, picked != nil { dropWord() }
        }
        .task(id: picked?.id) {
            guard let p = picked else { return }
            let found = await WordLookup.find(p.token.zh)
            guard picked?.id == p.id else { return }
            lookup = found
            lookups.note(LookedUp(zh: p.token.zh, pinyin: p.token.py, meaning: found.meaning(of: p.token) ?? "",
                                  line: p.line.zh, lineEn: p.line.en, clip: clip.name))
        }
        .sheet(item: $detail) { p in
            WordCard(first: p.token, line: p.line, clip: clip, lines: transcript?.lines ?? []) { line in
                detail = nil
                play(from: line)
            }
            .presentationDetents([.medium, .large])
        }
    }

    // MARK: A tapped word

    /// A word was tapped: the video waits and the word's meaning shows over the line. Another word of the line can
    /// be tapped straight away; the same word again, or the video, carries on.
    private func pick(_ token: ClipToken, _ line: ClipLine, _ index: Int) {
        let new = PickedWord(token: token, line: line, index: index)
        if picked?.id == new.id {
            closeWord()
            return
        }
        if picked == nil { resumeAfterWord = player.playing }
        player.pause()
        lookup = nil
        picked = new
        if sayWords { Task { await coach.speak(token.zh) } }
    }

    /// Puts the word away and carries on playing, if the video was playing when it was tapped.
    private func closeWord() {
        let resume = resumeAfterWord && isCurrent
        dropWord()
        if resume { player.play() }
    }

    /// Puts the word away without touching the video.
    private func dropWord() {
        guard picked != nil else { return }
        picked = nil
        lookup = nil
        resumeAfterWord = false
        coach.stop()
    }

    /// Plays the video from the start of a line.
    private func play(from line: ClipLine) {
        dropWord()
        player.seek(line.start)
        player.play()
    }

    private func bubble(_ p: PickedWord) -> some View {
        WordBubble(token: p.token, lookup: lookup, isSaved: saved.contains(p.token.zh),
                   timesLookedUp: lookups.count(p.token.zh),
                   speak: { Task { await coach.speak(p.token.zh) } },
                   save: {
                       if saved.contains(p.token.zh) {
                           saved.remove(p.token.zh)
                       } else {
                           saved.save(SavedWord(zh: p.token.zh, pinyin: p.token.py,
                                                meaning: lookup?.meaning(of: p.token) ?? p.token.gloss ?? "",
                                                line: p.line.zh, lineEn: p.line.en, clip: clip.name))
                       }
                   },
                   replay: { play(from: p.line) },
                   more: { detail = p })
            .padding(.horizontal, 10)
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
            // kept on the phone, or on its way there
            if library.keeping.contains(clip.name) {
                ProgressView().controlSize(.small).tint(.white)
            } else if library.kept.contains(clip.name) {
                Image(systemName: library.isOnPhone(clip.name) ? "arrow.down.circle.fill" : "arrow.down.circle.dotted")
                    .font(.caption)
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
        // the line of a tapped word stays up for as long as the word does
        if let transcript, let line = picked?.line ?? transcript.line(at: time) {
            VStack(spacing: 8) {
                FlowLayout(spacing: 4) {
                    ForEach(Array(line.tokens.enumerated()), id: \.offset) { index, token in
                        tokenView(token, line, index)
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

    @ViewBuilder private func tokenView(_ token: ClipToken, _ line: ClipLine, _ index: Int) -> some View {
        if token.isWord {
            let isPicked = picked.map { $0.index == index && $0.line.start == line.start } ?? false
            let isSaved = saved.contains(token.zh)
            Button {
                pick(token, line, index)
            } label: {
                VStack(spacing: 1) {
                    // a tapped word shows its pinyin whatever the pinyin setting
                    Text(isPicked || showsPinyin(token) ? token.py : " ")
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.8))
                    Text(token.zh)
                        .font(.title2.weight(.medium))
                        // dots under a word that was tapped before and not saved
                        .underline(!isSaved && !isPicked && lookups.count(token.zh) > 0, pattern: .dot,
                                   color: .white.opacity(0.7))
                        .foregroundStyle(isSaved ? Color.yellow : Color.white)
                }
                .padding(.horizontal, 3)
                .background(isPicked ? Color.white.opacity(0.25) : Color.clear, in: RoundedRectangle(cornerRadius: 7))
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
                    dropWord()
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
                dropWord()
                let i = max(0, (index ?? 0) - 1)
                if lines.indices.contains(i) { player.seek(lines[i].start) }
            }
            control("gobackward") {
                dropWord()
                if let index, lines.indices.contains(index) { player.seek(lines[index].start) } else { player.seek(0) }
                player.play()
            }
            control(player.playing && active ? "pause.fill" : "play.fill") {
                dropWord()
                player.toggle()
            }
            control("forward.end.fill") {
                dropWord()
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

/// What a tapped word means, shown over its line while the video waits: the word, its pinyin, its meaning in the
/// line, and its characters one by one. Tapping it opens the full card.
private struct WordBubble: View {
    let token: ClipToken
    /// Nil while the dictionary is being read.
    let lookup: WordLookup?
    let isSaved: Bool
    let timesLookedUp: Int
    let speak: () -> Void
    let save: () -> Void
    let replay: () -> Void
    let more: () -> Void

    private var pinyin: String { token.py.isEmpty ? (lookup?.entries.first?.marked ?? "") : token.py }
    private var hasGloss: Bool { token.gloss?.isEmpty == false }
    private var meaning: String? { hasGloss ? token.gloss : lookup?.meaning(of: token) }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .center, spacing: 10) {
                Text(token.zh).font(.title.weight(.medium))
                Text(pinyin).font(.callout).opacity(0.75)
                Spacer(minLength: 0)
                Button(action: speak) {
                    Image(systemName: "speaker.wave.2.fill").frame(width: 40, height: 36)
                }
                .accessibilityLabel("Say it")
                Button(action: save) {
                    Image(systemName: isSaved ? "bookmark.fill" : "bookmark")
                        .foregroundStyle(isSaved ? Color.yellow : Color.white)
                        .frame(width: 40, height: 36)
                }
                .accessibilityLabel(isSaved ? "Saved" : "Save word")
            }
            .font(.title3)
            if let meaning {
                Text(meaning).font(.headline).fixedSize(horizontal: false, vertical: true)
            } else if lookup == nil {
                ProgressView().tint(.white)
            } else {
                Text("Not in the dictionary").font(.subheadline).opacity(0.75)
            }
            // the dictionary's senses, when the first line is the meaning in this line
            if hasGloss, let entry = lookup?.entries.first {
                Text(entry.meaning).font(.caption).opacity(0.75).lineLimit(2)
            }
            if let parts = lookup?.parts, parts.count > 1 {
                Text(parts.map { "\($0.zh) \($0.entry.short)" }.joined(separator: "  ·  "))
                    .font(.caption).opacity(0.75).lineLimit(2)
            }
            HStack(spacing: 14) {
                Button(action: replay) {
                    Label("Hear the line", systemImage: "gobackward").frame(minHeight: 32)
                }
                Spacer(minLength: 0)
                if timesLookedUp >= 3, !isSaved {
                    Text("Tapped \(timesLookedUp) times").foregroundStyle(.yellow)
                }
                Button(action: more) {
                    HStack(spacing: 3) {
                        Text("More")
                        Image(systemName: "chevron.right").font(.caption2.bold())
                    }
                    .frame(minHeight: 32)
                }
            }
            .font(.footnote.weight(.semibold))
        }
        .buttonStyle(.plain)
        .foregroundStyle(.white)
        .padding(.leading, 14)
        .padding(.trailing, 8)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.black.opacity(0.82), in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(.white.opacity(0.18)))
        .contentShape(RoundedRectangle(cornerRadius: 14))
        .onTapGesture(perform: more)
    }
}

/// Everything about a word: the dictionary's entries, its characters, its line word by word, and the other lines
/// of the video it is in.
struct WordCard: View {
    /// The word that was tapped; another word of the line can be chosen in the card.
    let first: ClipToken
    let line: ClipLine
    let clip: Clip
    /// The video's lines as shown, to find the word elsewhere in it.
    let lines: [ClipLine]
    /// Closes the card and plays the video from a line.
    let play: (ClipLine) -> Void

    @ObservedObject private var saved = SavedWords.shared
    @EnvironmentObject private var coach: Coach
    @State private var chosen: ClipToken?
    @State private var lookup: WordLookup?
    /// The dictionary's first sense of each word of the line.
    @State private var short: [String: String] = [:]

    private var token: ClipToken { chosen ?? first }
    private var isSaved: Bool { saved.contains(token.zh) }
    private var meaning: String? { lookup?.meaning(of: token) ?? token.gloss }
    private var pinyin: String { token.py.isEmpty ? (lookup?.entries.first?.marked ?? "") : token.py }
    private var words: [ClipToken] { line.tokens.filter(\.isWord) }
    /// Other lines of the video with this word in them.
    private var elsewhere: [ClipLine] {
        Array(lines.filter { $0.start != line.start && $0.zh.contains(token.zh) }.prefix(6))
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
                Text(pinyin).font(.title3).foregroundStyle(.secondary)
                if let meaning, !meaning.isEmpty {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(token.gloss?.isEmpty == false ? "Meaning in this line" : "Meaning")
                            .font(.caption).foregroundStyle(.secondary)
                        Text(meaning).font(.title3.weight(.semibold))
                    }
                } else if lookup == nil {
                    ProgressView()
                }
                saveButton
                if let lookup {
                    if !lookup.entries.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Dictionary").font(.caption).foregroundStyle(.secondary)
                            ForEach(lookup.entries, id: \.self) { entry in
                                HStack(alignment: .firstTextBaseline, spacing: 10) {
                                    Text(entry.marked).font(.subheadline.bold())
                                    Text(entry.meaning).font(.subheadline)
                                }
                            }
                        }
                    }
                    if !lookup.parts.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Character by character").font(.caption).foregroundStyle(.secondary)
                            ForEach(Array(lookup.parts.enumerated()), id: \.offset) { _, part in
                                HStack(alignment: .firstTextBaseline, spacing: 10) {
                                    Text(part.zh).font(.title3)
                                    Text(part.entry.marked).font(.subheadline.bold())
                                    Text(part.entry.meaning).font(.subheadline)
                                }
                            }
                        }
                    }
                    if lookup.entries.isEmpty, lookup.parts.isEmpty, token.gloss?.isEmpty != false {
                        Text("Not in the dictionary. Add a DeepSeek or Kimi key in Words › Settings to get the meaning of every word from the chat model.")
                            .font(.footnote).foregroundStyle(.secondary)
                    } else if token.gloss == nil, ClipLibrary.provider.apiKey == nil {
                        Text("Add a DeepSeek or Kimi key in Words › Settings to get each word's meaning in its line, and the line in English.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
                Divider()
                lineSection
                if !elsewhere.isEmpty {
                    Divider()
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Also in this video").font(.caption).foregroundStyle(.secondary)
                        ForEach(elsewhere) { other in
                            Button {
                                play(other)
                            } label: {
                                HStack(alignment: .top, spacing: 10) {
                                    Image(systemName: "play.circle.fill").font(.title3)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(other.zh).font(.body).foregroundStyle(Color.primary)
                                        if let en = other.en, !en.isEmpty {
                                            Text(en).font(.caption).foregroundStyle(.secondary)
                                        }
                                    }
                                    .multilineTextAlignment(.leading)
                                    Spacer(minLength: 0)
                                    Text(ClipPage.clock(other.start))
                                        .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                                }
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
            .padding(20)
        }
        .task(id: token.zh) {
            let zh = token.zh
            lookup = nil
            let found = await WordLookup.find(zh)
            if token.zh == zh { lookup = found }
        }
        .task {
            short = await WordLookup.shortMeanings(of: words.map(\.zh))
        }
    }

    private var saveButton: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                if isSaved {
                    saved.remove(token.zh)
                } else {
                    saved.save(SavedWord(zh: token.zh, pinyin: pinyin, meaning: meaning ?? "",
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
    }

    /// The line the word is in: to hear again, and word by word. Tapping a word shows that word in the card.
    private var lineSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("This line").font(.caption).foregroundStyle(.secondary)
                    Text(line.zh).font(.body)
                    if let en = line.en, !en.isEmpty { Text(en).font(.subheadline).foregroundStyle(.secondary) }
                }
                Spacer(minLength: 0)
                Button {
                    play(line)
                } label: {
                    Label("Play", systemImage: "play.fill").font(.subheadline.bold())
                }
                .buttonStyle(.bordered)
            }
            if words.count > 1 {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(words.enumerated()), id: \.offset) { _, word in
                        let isShown = word.zh == token.zh
                        Button {
                            chosen = word
                        } label: {
                            HStack(alignment: .firstTextBaseline, spacing: 10) {
                                Text(word.zh).font(.body.weight(.medium))
                                    .foregroundStyle(saved.contains(word.zh) ? Color.orange : Color.primary)
                                Text(word.py).font(.subheadline).foregroundStyle(.secondary)
                                Spacer(minLength: 8)
                                Text((word.gloss?.isEmpty == false ? word.gloss : short[word.zh]) ?? "")
                                    .font(.subheadline)
                                    .multilineTextAlignment(.trailing)
                            }
                            .padding(.vertical, 7)
                            .padding(.horizontal, 8)
                            .background(isShown ? Color.accentColor.opacity(0.14) : Color.clear,
                                        in: RoundedRectangle(cornerRadius: 8))
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }
}

// MARK: - Saved words

struct SavedWordsView: View {
    @ObservedObject private var saved = SavedWords.shared
    @ObservedObject private var lookups = Lookups.shared
    @EnvironmentObject private var coach: Coach
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                if saved.all.isEmpty {
                    Text("Tap a word under a video, then the bookmark. Saved words come back in Words › Review.")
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
                let tapped = lookups.all.filter { !saved.contains($0.zh) }
                if !tapped.isEmpty {
                    Section {
                        ForEach(tapped) { word in
                            HStack(spacing: 10) {
                                Button {
                                    Task { await coach.speak(word.zh) }
                                } label: {
                                    VStack(alignment: .leading, spacing: 3) {
                                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                                            Text(word.zh).font(.title3.weight(.medium))
                                            Text(word.pinyin).foregroundStyle(.secondary)
                                            if word.count > 1 {
                                                Text("×\(word.count)").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                                            }
                                        }
                                        if !word.meaning.isEmpty { Text(word.meaning).font(.subheadline) }
                                        if let line = word.line {
                                            Text(line).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                                        }
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                Button {
                                    saved.save(word.savedWord)
                                } label: {
                                    Image(systemName: "bookmark").font(.title3).frame(width: 40, height: 40)
                                }
                                .buttonStyle(.borderless)
                                .accessibilityLabel("Save \(word.zh)")
                            }
                        }
                        .onDelete { offsets in
                            for zh in offsets.map({ tapped[$0].zh }) { lookups.forget(zh) }
                        }
                    } header: {
                        Text("Tapped, not saved")
                    } footer: {
                        Text("Words you tapped while watching, latest first, with how often. Tap the bookmark to save one for review.")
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
                Text("Swipe through your own Chinese videos with Chinese, pinyin and English under every line. Tap any word: the video waits and its meaning shows over the line. Tap the video to carry on.")
                    .foregroundStyle(.secondary)
                step(1, "Make a folder for your videos: in iCloud Drive (or anywhere in the Files app), or on your Nextcloud.")
                step(2, "Put videos in it (.mp4 or .mov), from short clips up to about 10 minutes. Folders inside it are looked in too, so each video can have a folder of its own, named after it.")
                step(3, "A subtitle file next to the video with the same name (episode.srt, episode.zh.srt; episode.en.srt for English) gives the best subtitles. Without one, Shuō reads Chinese subtitles in the picture, or listens to the speech.")
                step(4, "For English translations, add a DeepSeek or Kimi key in Words › Settings.")
                Text("Videos stay in the folder. Shuō has only the one you're watching and the next two on the phone: from iCloud they go back to the cloud, from Nextcloud they stream and are deleted once you swipe past. The list of videos (top right) is where you choose one to watch, and keep the ones you want on the phone for when there's no connection. Each video's subtitles are saved next to it as a small .shuo.json file, so they're only made once.")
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
