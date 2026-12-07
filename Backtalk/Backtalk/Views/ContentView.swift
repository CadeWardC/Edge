import SwiftUI
import UniformTypeIdentifiers

struct ContentView: View {
    @EnvironmentObject private var studio: Studio
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL
    @State private var importing = false
    @State private var renaming: Clip?
    @State private var newName = ""

    var body: some View {
        NavigationStack {
            Group {
                if studio.clips.isEmpty {
                    ContentUnavailableView(
                        "Nothing recorded yet",
                        systemImage: "waveform",
                        description: Text("Tap the red button, make a sound, and tap again to hear it backwards."))
                } else {
                    List {
                        ForEach(studio.clips) { clip in
                            ClipRow(clip: clip) {
                                newName = clip.name
                                renaming = clip
                            }
                        }
                    }
                    .listStyle(.plain)
                }
            }
            .navigationTitle("Backtalk")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        importing = true
                    } label: {
                        Label("Reverse an audio file", systemImage: "square.and.arrow.down")
                    }
                    .disabled(studio.isRecording || studio.isWorking)
                }
            }
            .safeAreaInset(edge: .bottom) { RecordBar() }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.audio]) { result in
            if case .success(let url) = result { studio.importFile(url) }
        }
        .alert("Rename", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
            TextField("Name", text: $newName)
            Button("Cancel", role: .cancel) {}
            Button("Save") {
                if let renaming { studio.rename(renaming, to: newName) }
            }
        }
        .alert(
            "Backtalk", isPresented: Binding(get: { studio.message != nil }, set: { if !$0 { studio.message = nil } })
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(studio.message ?? "")
        }
        .alert("Backtalk can't use the microphone", isPresented: $studio.micDenied) {
            Button("Open Settings") {
                if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Allow the microphone for Backtalk in Settings to record.")
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { studio.stopRecording() }
        }
    }
}

private struct ClipRow: View {
    @EnvironmentObject private var studio: Studio
    let clip: Clip
    let rename: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(clip.name)
                    .font(.headline)
                    .lineLimit(1)
                Text("\(clock(clip.duration)) · \(clip.date.formatted(date: .abbreviated, time: .shortened))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 8)
            playButton(reversed: false, title: "Forwards", icon: "play.fill")
            playButton(reversed: true, title: "Backwards", icon: "backward.fill")
        }
        .padding(.vertical, 4)
        .swipeActions(edge: .trailing) {
            Button(role: .destructive) {
                studio.delete(clip)
            } label: {
                Label("Delete", systemImage: "trash")
            }
        }
        .contextMenu {
            ShareLink(item: studio.url(for: clip, reversed: true)) {
                Label("Share backwards", systemImage: "square.and.arrow.up")
            }
            ShareLink(item: studio.url(for: clip, reversed: false)) {
                Label("Share forwards", systemImage: "square.and.arrow.up")
            }
            Button(action: rename) {
                Label("Rename", systemImage: "pencil")
            }
            Button(role: .destructive) {
                studio.delete(clip)
            } label: {
                Label("Delete", systemImage: "trash")
            }
        }
    }

    private func playButton(reversed: Bool, title: String, icon: String) -> some View {
        let active = studio.playing == Studio.Playing(clip: clip.id, reversed: reversed)
        return Button {
            studio.play(clip, reversed: reversed)
        } label: {
            Image(systemName: active ? "stop.fill" : icon)
                .font(.body.weight(.semibold))
                .frame(width: 46, height: 40)
                .background(reversed ? Color.purple : Color.secondary.opacity(0.18), in: RoundedRectangle(cornerRadius: 11))
                .foregroundStyle(reversed ? Color.white : Color.primary)
        }
        .buttonStyle(.borderless)
        .disabled(studio.isRecording)
        .accessibilityLabel(active ? "Stop" : "Play \(clip.name) \(title.lowercased())")
    }
}

private struct RecordBar: View {
    @EnvironmentObject private var studio: Studio

    var body: some View {
        VStack(spacing: 10) {
            if studio.isRecording {
                HStack(alignment: .center, spacing: 3) {
                    ForEach(0..<Studio.levelCount, id: \.self) { index in
                        let offset = index - (Studio.levelCount - studio.levels.count)
                        Capsule()
                            .fill(Color.red.opacity(0.85))
                            .frame(width: 4, height: 4 + 34 * (offset >= 0 ? studio.levels[offset] : 0))
                    }
                }
                .frame(height: 40)
                Text(clock(studio.elapsed, tenths: true))
                    .font(.title3.monospacedDigit())
            } else if studio.isWorking {
                ProgressView("Reversing…")
                    .frame(height: 40)
            }
            Button {
                studio.toggleRecording()
            } label: {
                ZStack {
                    Circle()
                        .strokeBorder(Color.primary.opacity(0.35), lineWidth: 4)
                        .frame(width: 78, height: 78)
                    RoundedRectangle(cornerRadius: studio.isRecording ? 8 : 32)
                        .fill(Color.red)
                        .frame(width: studio.isRecording ? 32 : 64, height: studio.isRecording ? 32 : 64)
                }
                .animation(.easeInOut(duration: 0.15), value: studio.isRecording)
            }
            .buttonStyle(.plain)
            .disabled(studio.isWorking)
            .accessibilityLabel(studio.isRecording ? "Stop recording" : "Record")
            Text(studio.isRecording ? "Tap to stop and hear it backwards" : "Tap to record")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 12)
        .padding(.bottom, 6)
        .background(.bar)
    }
}

private func clock(_ seconds: TimeInterval, tenths: Bool = false) -> String {
    let whole = Int(seconds)
    let base = String(format: "%d:%02d", whole / 60, whole % 60)
    return tenths ? base + String(format: ".%d", Int((seconds - Double(whole)) * 10)) : base
}
