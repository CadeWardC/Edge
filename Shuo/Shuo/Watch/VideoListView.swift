import SwiftUI

/// Every video in the folder, to choose one to watch and to keep videos on the phone.
struct VideoListView: View {
    /// The video on screen in the feed.
    let current: String?
    /// Shows a video in the feed.
    let open: (Clip) -> Void

    @ObservedObject private var library = ClipLibrary.shared
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""
    @AppStorage("watchListFilter") private var filter = "all"

    /// The videos of one folder.
    private struct Shelf: Identifiable {
        let id: String
        let title: String
        let clips: [Clip]
    }

    private var shown: [Clip] {
        library.clips.filter { clip in
            if filter == "new", library.watched.contains(clip.name) { return false }
            if filter == "kept", !library.kept.contains(clip.name) { return false }
            return search.isEmpty || clip.name.localizedCaseInsensitiveContains(search)
        }
    }

    /// The videos by folder. A video alone in a folder of its own is filed under the folder above it.
    private var shelves: [Shelf] {
        var perFolder: [String: Int] = [:]
        for clip in library.clips { perFolder[clip.folder, default: 0] += 1 }
        var byFolder: [String: [Clip]] = [:]
        for clip in shown {
            let alone = !clip.folder.isEmpty && perFolder[clip.folder] == 1
            let key = alone ? (clip.folder as NSString).deletingLastPathComponent : clip.folder
            byFolder[key, default: []].append(clip)
        }
        return byFolder.keys.sorted { $0.localizedStandardCompare($1) == .orderedAscending }.map { key in
            Shelf(id: key, title: key.isEmpty ? (library.sourceName ?? "Videos") : key,
                  clips: (byFolder[key] ?? []).sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending })
        }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Picker("Show", selection: $filter) {
                        Text("All").tag("all")
                        Text("Not watched").tag("new")
                        Text("Kept").tag("kept")
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
                } footer: {
                    if library.offlineList {
                        Text("The server can't be reached. This is the list from last time; the videos on this iPhone can be watched.")
                    }
                }
                let folders = shelves
                if folders.isEmpty {
                    Text(emptyText).foregroundStyle(.secondary)
                }
                ForEach(folders) { shelf in
                    Section {
                        ForEach(shelf.clips) { clip in row(clip) }
                    } header: {
                        HStack {
                            Text(shelf.title).textCase(nil)
                            Spacer(minLength: 8)
                            if shelf.clips.contains(where: { !library.kept.contains($0.name) }) {
                                Button("Keep all") { library.keep(shelf.clips) }
                                    .font(.footnote)
                                    .textCase(nil)
                            }
                        }
                    }
                }
                if !library.clips.isEmpty {
                    Section {
                    } footer: {
                        Text(footnote)
                    }
                }
            }
            .searchable(text: $search, prompt: "Search videos")
            .navigationTitle("Videos")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    if library.listing {
                        ProgressView()
                    } else {
                        Button { library.refresh() } label: {
                            Label("Look for new videos", systemImage: "arrow.clockwise")
                        }
                    }
                }
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
    }

    private var emptyText: String {
        if !search.isEmpty { return "No video with “\(search)” in its name." }
        switch filter {
        case "new": return "Every video has been watched."
        case "kept": return "No kept videos yet. Tap the arrow next to a video to keep it on this iPhone."
        default: return "No videos in the folder yet."
        }
    }

    private var footnote: String {
        var text = "Tap a video to watch it. The arrow keeps it on this iPhone, to watch without a connection; tap the tick to let it go. Swipe right to mark a video watched or not."
        if library.server != nil, library.keptBytes > 0 {
            text += " Kept videos take up \(ByteCountFormatter.string(fromByteCount: library.keptBytes, countStyle: .file))."
        }
        return text
    }

    private func row(_ clip: Clip) -> some View {
        let isCurrent = clip.id == current
        let watched = library.watched.contains(clip.name)
        return HStack(spacing: 8) {
            Button {
                open(clip)
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: isCurrent ? "play.fill" : (watched ? "checkmark.circle.fill" : "circle"))
                        .font(.footnote)
                        .foregroundStyle(isCurrent ? Color.accentColor : Color.secondary.opacity(watched ? 1 : 0.5))
                        .frame(width: 18)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(clip.title).font(.body).lineLimit(2)
                        let about = detail(clip)
                        if !about.isEmpty {
                            Text(about).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            keepButton(clip)
        }
        .swipeActions(edge: .leading) {
            Button(watched ? "Not watched" : "Watched") { library.setWatched(clip, !watched) }
                .tint(.blue)
        }
    }

    /// The file's name (when the title is the folder's), how long it is, and how its subtitles are doing.
    private func detail(_ clip: Clip) -> String {
        var parts: [String] = []
        if !clip.folder.isEmpty { parts.append(clip.fileTitle) }
        if let transcript = library.transcripts[clip.name] {
            if let end = transcript.lines.last?.end { parts.append(ClipPage.clock(end)) }
        } else if case .working = library.status[clip.name] {
            parts.append("making subtitles")
        } else if case .failed = library.status[clip.name] {
            parts.append("subtitles failed")
        } else {
            parts.append("no subtitles yet")
        }
        return parts.joined(separator: " · ")
    }

    private func keepButton(_ clip: Clip) -> some View {
        let kept = library.kept.contains(clip.name)
        return Button {
            if kept { library.unkeep(clip) } else { library.keep([clip]) }
        } label: {
            ZStack {
                if library.keeping.contains(clip.name) {
                    ProgressView()
                } else if kept, library.isOnPhone(clip.name) {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
                } else if kept {
                    // waiting its turn, or it couldn't be downloaded yet
                    Image(systemName: "arrow.down.circle.dotted").foregroundStyle(.secondary)
                } else {
                    Image(systemName: "arrow.down.circle")
                }
            }
            .font(.title3)
            .frame(width: 40, height: 36)
            .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(kept ? "Stop keeping \(clip.title)" : "Keep \(clip.title) on this iPhone")
    }
}
