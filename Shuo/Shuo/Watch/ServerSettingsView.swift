import SwiftUI

/// Connects the Watch tab to a Nextcloud (or other WebDAV) folder.
struct ServerSettingsView: View {
    /// Called after switching to the server.
    let onConnected: () -> Void

    @ObservedObject private var library = ClipLibrary.shared
    @Environment(\.dismiss) private var dismiss
    @State private var address = ""
    @State private var user = ""
    @State private var password = ""
    @State private var folder = "Shuō Clips"
    @State private var createFolder = true
    @State private var connecting = false
    @State private var problem: String?

    private var canConnect: Bool {
        !address.trimmingCharacters(in: .whitespaces).isEmpty && !user.trimmingCharacters(in: .whitespaces).isEmpty
            && !password.isEmpty && !connecting
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("https://cloud.example.com", text: $address)
                        .keyboardType(.URL)
                        .textContentType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField("Username", text: $user)
                        .textContentType(.username)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    SecureField("App password", text: $password)
                        .textContentType(.password)
                } header: {
                    Text("Nextcloud")
                } footer: {
                    Text("Make an app password in Nextcloud: your picture › Settings › Security › Create new app password. It's kept in the Keychain on this iPhone. For another WebDAV server, put its full WebDAV address here instead.")
                }

                Section {
                    TextField("Folder", text: $folder)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Toggle("Create it if it isn't there", isOn: $createFolder)
                } header: {
                    Text("Folder with your videos")
                } footer: {
                    Text("A folder in your Nextcloud files, like “Shuō Clips” or “Videos/Chinese”. Put .mp4 or .mov videos in it, with .srt subtitle files of the same name if you have them. Subtitles Shuō makes are saved back into it.")
                }

                if let problem {
                    Section {
                        Label(problem, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }

                Section {
                    Button {
                        connect()
                    } label: {
                        HStack {
                            Text(connecting ? "Connecting…" : "Connect")
                            Spacer()
                            if connecting { ProgressView() }
                        }
                    }
                    .disabled(!canConnect)
                } footer: {
                    Text("Videos stream from your server. Shuō downloads the next two ahead and deletes each one from the iPhone once you swipe past it; storage settings are in the Watch menu.")
                }
            }
            .navigationTitle("Nextcloud")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .onAppear {
                if let saved = library.savedServer {
                    address = saved.address
                    user = saved.user
                    folder = saved.folder
                    password = saved.password ?? ""
                }
            }
        }
    }

    private func connect() {
        problem = nil
        connecting = true
        let server = WebDAVServer(address: address.trimmingCharacters(in: .whitespacesAndNewlines),
                                  user: user.trimmingCharacters(in: .whitespacesAndNewlines),
                                  folder: folder.trimmingCharacters(in: CharacterSet(charactersIn: "/ ")))
        Task {
            do {
                try await library.connect(server, password: password, createFolder: createFolder)
                connecting = false
                onConnected()
                dismiss()
            } catch {
                connecting = false
                problem = error.localizedDescription
            }
        }
    }
}

/// How much video from the server may stay on the phone.
struct StorageSettingsView: View {
    @ObservedObject private var library = ClipLibrary.shared
    @Environment(\.dismiss) private var dismiss
    @AppStorage(ClipLibrary.cacheLimitKey) private var limit = 300
    @AppStorage(ClipLibrary.wifiOnlyKey) private var wifiOnly = false

    private func size(_ bytes: Int64) -> String {
        ByteCountFormatter.string(fromByteCount: bytes, countStyle: .file)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("Videos on this iPhone", value: size(library.cacheBytes))
                    if !library.offline.isEmpty {
                        LabeledContent("Kept for offline", value: "\(library.offline.count) clips")
                    }
                    Button("Delete downloaded videos", role: .destructive) { library.clearCache() }
                } footer: {
                    Text("Subtitles and saved words aren't deleted; a video you go back to streams again.")
                }

                Section {
                    Picker("Keep at most", selection: $limit) {
                        Text("100 MB").tag(100)
                        Text("300 MB").tag(300)
                        Text("500 MB").tag(500)
                        Text("1 GB").tag(1_000)
                        Text("2 GB").tag(2_000)
                    }
                    Toggle("Download ahead on Wi-Fi only", isOn: $wifiOnly)
                } header: {
                    Text("Cache")
                } footer: {
                    Text("The clip on screen streams, and the next two download ahead so swiping is instant. Clips are deleted once you swipe past them, and the oldest go first if the limit is reached. On Wi-Fi only, mobile data is used just for the clip you're watching. Clips downloaded for offline (Watch menu) stay until you've watched past them.")
                }
            }
            .navigationTitle("Storage")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
    }
}
