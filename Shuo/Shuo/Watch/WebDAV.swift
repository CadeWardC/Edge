import Foundation

/// A Nextcloud (or any WebDAV) folder that the Watch tab streams videos from.
/// The app password is kept in the Keychain, not here.
struct WebDAVServer: Codable, Equatable, Sendable {
    /// What was typed: "https://cloud.example.com" for Nextcloud, or a full WebDAV address for another server.
    var address: String
    var user: String
    /// The folder inside the account, e.g. "Shuō Clips" or "Videos/Chinese".
    var folder: String
    /// A password typed but not saved yet (for browsing folders before connecting). Never written anywhere.
    var typedPassword: String?

    private enum CodingKeys: String, CodingKey { case address, user, folder }

    static let passwordAccount = "webdav-password"

    var password: String? { typedPassword ?? Keychain.get(Self.passwordAccount) }

    /// The same account, another folder.
    func with(folder: String) -> WebDAVServer {
        var s = self
        s.folder = folder
        return s
    }

    /// Whether the address is already a WebDAV address (another server, or Nextcloud's own WebDAV link).
    private var isDAVAddress: Bool {
        let a = address.lowercased()
        return a.contains("/remote.php/") || a.contains("/dav") || a.contains("webdav")
    }

    /// The folder's WebDAV URL, ending in "/".
    var folderURL: URL? {
        var base = address.trimmingCharacters(in: .whitespacesAndNewlines)
        if !base.lowercased().hasPrefix("http://") && !base.lowercased().hasPrefix("https://") { base = "https://" + base }
        while base.hasSuffix("/") { base.removeLast() }
        guard var url = URL(string: base) else { return nil }
        if !isDAVAddress {
            // Nextcloud: https://host/remote.php/dav/files/<user>/<folder>
            url = url.appendingPathComponent("remote.php").appendingPathComponent("dav")
                .appendingPathComponent("files").appendingPathComponent(user)
        }
        for part in folder.split(separator: "/") where !part.isEmpty {
            url = url.appendingPathComponent(String(part))
        }
        return URL(string: url.absoluteString.hasSuffix("/") ? url.absoluteString : url.absoluteString + "/")
    }

    var title: String {
        let host = folderURL?.host ?? address
        let name = folder.split(separator: "/").last.map(String.init) ?? ""
        return name.isEmpty ? host : "\(name) on \(host)"
    }

    /// Basic authentication, for requests and for the video player.
    var headers: [String: String] {
        let token = Data("\(user):\(password ?? "")".utf8).base64EncodedString()
        return ["Authorization": "Basic \(token)"]
    }

    /// A file's URL; `name` may be a path inside the folder ("Show/episode.mp4").
    func url(of name: String) -> URL? {
        guard var url = folderURL else { return nil }
        for part in name.split(separator: "/") where !part.isEmpty { url = url.appendingPathComponent(String(part)) }
        return url
    }
}

/// The few WebDAV requests the Watch tab needs: list a folder, download a file, upload a transcript.
enum WebDAV {
    private static let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 60
        config.timeoutIntervalForResource = 60 * 60
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        return URLSession(configuration: config)
    }()

    private static func request(_ url: URL, _ server: WebDAVServer, method: String) -> URLRequest {
        var r = URLRequest(url: url)
        r.httpMethod = method
        for (k, v) in server.headers { r.setValue(v, forHTTPHeaderField: k) }
        return r
    }

    private static func check(_ response: URLResponse, what: String) throws {
        guard let http = response as? HTTPURLResponse else { return }
        switch http.statusCode {
        case 200...299: return
        case 401: throw AppError("The server didn't accept the username or app password (401).")
        case 403: throw AppError("The server refused access to \(what) (403).")
        case 404: throw AppError("\(what.prefix(1).uppercased() + what.dropFirst()) wasn't found on the server (404). Check the folder name.")
        case 507: throw AppError("The server is out of space (507).")
        default: throw AppError("The server answered \(http.statusCode) for \(what).")
        }
    }

    /// The files in the folder and the folders inside it (up to four levels down), as paths inside the folder:
    /// "clip.mp4", "Show/episode.mp4". At most 400 folders are looked in.
    static func list(_ server: WebDAVServer) async throws -> Set<String> {
        let top = try await contents(server)   // the folder itself must be readable
        var files = top.files
        var level = top.folders.sorted()
        var looked = 1
        for _ in 1...4 {
            guard !level.isEmpty, looked < 400 else { break }
            let batch = Array(level.prefix(400 - looked))
            looked += batch.count
            var next: [String] = []
            // eight folders at a time; one that can't be read is skipped
            for start in stride(from: 0, to: batch.count, by: 8) {
                let chunk = batch[start..<min(start + 8, batch.count)]
                let results = await withTaskGroup(of: (String, Set<String>, Set<String>)?.self) { group in
                    for path in chunk {
                        group.addTask {
                            let here = server.with(folder: server.folder.isEmpty ? path : server.folder + "/" + path)
                            guard let found = try? await contents(here) else { return nil }
                            return (path, found.files, found.folders)
                        }
                    }
                    var out: [(String, Set<String>, Set<String>)] = []
                    for await r in group { if let r { out.append(r) } }
                    return out
                }
                for (path, f, d) in results {
                    for name in f { files.insert(path + "/" + name) }
                    for name in d { next.append(path + "/" + name) }
                }
            }
            level = next.sorted()
        }
        return files
    }

    /// The names of the folders inside the folder, in order.
    static func folders(_ server: WebDAVServer) async throws -> [String] {
        try await contents(server).folders.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }

    private static func contents(_ server: WebDAVServer) async throws -> (files: Set<String>, folders: Set<String>) {
        guard let folder = server.folderURL else { throw AppError("That server address isn't a valid URL.") }
        var r = request(folder, server, method: "PROPFIND")
        r.setValue("1", forHTTPHeaderField: "Depth")
        r.setValue("application/xml; charset=utf-8", forHTTPHeaderField: "Content-Type")
        r.httpBody = Data("""
        <?xml version="1.0" encoding="utf-8"?>
        <d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/></d:prop></d:propfind>
        """.utf8)
        let (data, response) = try await session.data(for: r)
        try check(response, what: "the folder")
        let own = folder.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        var files = Set<String>()
        var folders = Set<String>()
        for entry in PropfindParser.parse(data) {
            // hrefs are percent-encoded paths (sometimes full URLs); URL.path decodes them
            let path = URL(string: entry.href)?.path ?? entry.href.removingPercentEncoding ?? entry.href
            let trimmed = path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            let name = (trimmed as NSString).lastPathComponent
            guard !name.isEmpty, !name.hasPrefix(".") else { continue }
            if entry.isCollection {
                if trimmed != own { folders.insert(name) }   // the folder lists itself first
            } else {
                files.insert(name)
            }
        }
        return (files, folders)
    }

    /// Creates the folder (one level) if it isn't there.
    static func makeFolder(_ server: WebDAVServer) async throws {
        guard let folder = server.folderURL else { throw AppError("That server address isn't a valid URL.") }
        let (_, response) = try await session.data(for: request(folder, server, method: "MKCOL"))
        if let http = response as? HTTPURLResponse, http.statusCode == 405 { return }   // already there
        try check(response, what: "the folder")
    }

    /// Downloads a file to `destination`, replacing what is there.
    static func download(_ name: String, from server: WebDAVServer, to destination: URL) async throws {
        guard let url = server.url(of: name) else { throw AppError("That server address isn't a valid URL.") }
        let (temp, response) = try await session.download(for: request(url, server, method: "GET"))
        try check(response, what: name)
        let fm = FileManager.default
        try fm.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? fm.removeItem(at: destination)
        try fm.moveItem(at: temp, to: destination)
    }

    static func upload(_ data: Data, as name: String, to server: WebDAVServer) async throws {
        guard let url = server.url(of: name) else { throw AppError("That server address isn't a valid URL.") }
        let (_, response) = try await session.upload(for: request(url, server, method: "PUT"), from: data)
        try check(response, what: name)
    }
}

/// Reads the <response> entries of a PROPFIND answer (the namespace prefix differs between servers).
private final class PropfindParser: NSObject, XMLParserDelegate {
    struct Entry {
        var href = ""
        var isCollection = false
    }

    private var entries: [Entry] = []
    private var currentEntry: Entry?
    private var text = ""

    static func parse(_ data: Data) -> [Entry] {
        let delegate = PropfindParser()
        let parser = XMLParser(data: data)
        parser.shouldProcessNamespaces = true
        parser.delegate = delegate
        parser.parse()
        return delegate.entries
    }

    func parser(_ parser: XMLParser, didStartElement name: String, namespaceURI: String?, qualifiedName: String?,
                attributes: [String: String] = [:]) {
        text = ""
        switch name {
        case "response": currentEntry = Entry()
        case "collection": currentEntry?.isCollection = true
        default: break
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        text += string
    }

    func parser(_ parser: XMLParser, didEndElement name: String, namespaceURI: String?, qualifiedName: String?) {
        switch name {
        case "href":
            if currentEntry?.href.isEmpty == true { currentEntry?.href = text.trimmingCharacters(in: .whitespacesAndNewlines) }
        case "response":
            if let e = currentEntry { entries.append(e) }
            currentEntry = nil
        default: break
        }
    }
}
