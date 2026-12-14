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
    /// The folder screens open on top of the form (paths inside the account; "" is all files).
    @State private var browsing: [String] = []

    /// The server as typed so far, with the typed password, for browsing before connecting.
    private var draft: WebDAVServer {
        WebDAVServer(address: address.trimmingCharacters(in: .whitespacesAndNewlines),
                     user: user.trimmingCharacters(in: .whitespacesAndNewlines),
                     folder: folder.trimmingCharacters(in: CharacterSet(charactersIn: "/ ")),
                     typedPassword: password)
    }

    private var canBrowse: Bool {
        !address.trimmingCharacters(in: .whitespaces).isEmpty && !user.trimmingCharacters(in: .whitespaces).isEmpty
            && !password.isEmpty
    }

    private var canConnect: Bool {
        !address.trimmingCharacters(in: .whitespaces).isEmpty && !user.trimmingCharacters(in: .whitespaces).isEmpty
            && !password.isEmpty && !connecting
    }

    var body: some View {
        NavigationStack(path: $browsing) {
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
                    NavigationLink(value: "") {
                        HStack {
                            Label("Browse", systemImage: "folder")
                            Spacer()
                            Text(folder.isEmpty ? "All files" : folder).foregroundStyle(.secondary).lineLimit(1)
                        }
                    }
                    .disabled(!canBrowse)
                    TextField("Folder", text: $folder)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Toggle("Create it if it isn't there", isOn: $createFolder)
                } header: {
                    Text("Folder with your videos")
                } footer: {
                    Text("A folder in your Nextcloud files, like “Shuō Clips” or “Videos/Chinese”. Videos in it and in the folders inside it are used, so each video can have a folder of its own. Put .srt subtitle files with the same name next to each video if you have them (.en.srt for English). Subtitles Shuō makes are saved next to each video.")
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
            .navigationDestination(for: String.self) { path in
                FolderBrowser(server: draft.with(folder: ""), path: path) { chosen in use(chosen) }
            }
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

    /// A folder was picked in the browser: back to the form, and connect to it.
    private func use(_ path: String) {
        folder = path
        createFolder = false
        browsing = []
        connect()
    }

    private func connect() {
        guard !connecting else { return }
        problem = nil
        connecting = true
        var server = draft
        server.typedPassword = nil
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

/// Your Nextcloud folders, one level at a time: tap one to look inside, then use it (or make a new one).
private struct FolderBrowser: View {
    let server: WebDAVServer
    /// Where this level is, e.g. "" for all files, "Videos/Chinese".
    let path: String
    /// Called with this level's path when "Use" is tapped.
    let onUse: (String) -> Void

    @State private var folders: [String] = []
    @State private var loading = true
    @State private var problem: String?
    @State private var naming = false
    @State private var newName = ""

    private var here: WebDAVServer { server.with(folder: path) }

    var body: some View {
        List {
            if let problem {
                Label(problem, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
            }
            Section {
                Button {
                    onUse(path)
                } label: {
                    Label(path.isEmpty ? "Use all my files" : "Use “\((path as NSString).lastPathComponent)”",
                          systemImage: "checkmark.circle.fill")
                        .font(.headline)
                }
            }
            Section(path.isEmpty ? "Folders" : "Folders in \(path)") {
                if loading {
                    ProgressView()
                } else if folders.isEmpty, problem == nil {
                    Text("No folders here.").foregroundStyle(.secondary)
                }
                ForEach(folders, id: \.self) { name in
                    NavigationLink(value: path.isEmpty ? name : path + "/" + name) {
                        Label(name, systemImage: "folder")
                    }
                }
                Button("New folder…", systemImage: "folder.badge.plus") { naming = true }
            }
        }
        .navigationTitle(path.isEmpty ? "All files" : (path as NSString).lastPathComponent)
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .alert("New folder", isPresented: $naming) {
            TextField("Name", text: $newName)
            Button("Create") { Task { await create() } }
            Button("Cancel", role: .cancel) { newName = "" }
        }
    }

    private func load() async {
        loading = true
        do {
            folders = try await WebDAV.folders(here)
            problem = nil
        } catch {
            problem = error.localizedDescription
        }
        loading = false
    }

    private func create() async {
        let name = newName.trimmingCharacters(in: CharacterSet(charactersIn: "/ ").union(.whitespaces))
        newName = ""
        guard !name.isEmpty else { return }
        do {
            try await WebDAV.makeFolder(server.with(folder: path.isEmpty ? name : path + "/" + name))
            await load()
        } catch {
            problem = error.localizedDescription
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
                    LabeledContent("Kept videos", value: "\(library.kept.count) · \(size(library.keptBytes))")
                    if !library.kept.isEmpty {
                        Button("Stop keeping all of them", role: .destructive) { library.clearKept() }
                    }
                } footer: {
                    Text("Videos you chose to keep in the list of videos. They stay on this iPhone until you let them go, don't count towards the cache limit, and play without a connection.")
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
