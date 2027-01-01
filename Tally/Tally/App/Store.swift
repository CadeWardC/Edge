import Foundation
import SwiftUI

/// A file waiting in the import sheet.
struct PendingFile: Identifiable {
    let id = UUID()
    var statement: Statement
    var kind: AccountKind
    var flip: Bool
    /// nil makes a new account called `newName`.
    var accountID: UUID?
    var newName: String
}

struct ImportBatch: Identifiable {
    let id = UUID()
    var files: [PendingFile]
    /// Names of files chosen with these that could not be read.
    var failed: [String] = []
}

@MainActor
final class Store: ObservableObject {
    enum Tab: Hashable { case month, transactions, accounts }

    @Published private(set) var ledger = Ledger()
    @Published private(set) var verdicts: [UUID: Verdict] = [:]
    @Published private(set) var summaries: [Month: MonthSummary] = [:]
    /// Every month from the first transaction to the last, without holes.
    @Published private(set) var months: [Month] = []
    @Published var month: Month?

    @Published var tab = Tab.month
    @Published var choosingFiles = false
    @Published var batch: ImportBatch?
    @Published var message: String?

    /// The demo stands still on one day.
    var fixedToday: Day?
    var today: Day {
        let c = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: Date())
        return fixedToday ?? Day(year: c.year ?? 0, month: c.month ?? 0, day: c.day ?? 0) ?? Day(year: 2000, month: 1, day: 1)!
    }

    private var saves = true
    private let file: URL = {
        let folder = URL.applicationSupportDirectory
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appending(path: "ledger.json")
    }()

    init() {
        #if DEBUG
        if CommandLine.arguments.contains("-demo") {
            saves = false
            Demo.fill(self)
            return
        }
        #endif
        load()
        refresh()
    }

    // MARK: On the phone

    private func load() {
        guard FileManager.default.fileExists(atPath: file.path) else { return }
        do {
            let data = try Data(contentsOf: file)
            do {
                ledger = try JSONDecoder().decode(Ledger.self, from: data)
            } catch {
                // keep what could not be read instead of writing over it
                let aside = file.deletingLastPathComponent().appending(path: "ledger-unreadable-\(Int(Date().timeIntervalSince1970)).json")
                try FileManager.default.moveItem(at: file, to: aside)
                message = "Your saved data could not be read, so Tally starts empty. Import your files again."
            }
        } catch {
            saves = false
            message = "Your saved data could not be opened. Close Tally and open it again; until then nothing is saved."
        }
    }

    private func save() {
        guard saves else { return }
        do {
            try JSONEncoder().encode(ledger).write(to: file, options: [.atomic, .completeFileProtection])
        } catch {
            message = "Could not save: \(error.localizedDescription)"
        }
    }

    private func change(_ edit: (inout Ledger) -> Void) {
        edit(&ledger)
        refresh()
        save()
    }

    private func refresh() {
        verdicts = ledger.verdicts()
        var all: [Month] = []
        let used = ledger.transactions.map(\.day.inMonth)
        if let first = used.min(), let last = used.max() {
            var m = first
            while m <= last {
                all.append(m)
                m = m.next
            }
        }
        months = all
        let byMonth = Dictionary(grouping: ledger.transactions) { $0.day.inMonth }
        summaries = Dictionary(uniqueKeysWithValues: all.map {
            ($0, MonthSummary(month: $0, transactions: byMonth[$0] ?? [], verdicts: verdicts, accounts: ledger.accounts))
        })
        if month == nil || !all.contains(month!) { month = all.last }
    }

    func account(_ id: UUID) -> Account? { ledger.accounts.first { $0.id == id } }

    func category(of t: Transaction) -> Category { verdicts[t.id]?.category ?? .other }

    // MARK: Importing

    func open(_ urls: [URL]) {
        var files: [PendingFile] = []
        var failed: [String] = []
        for url in urls {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            do {
                let statement = try Statement(fileName: url.lastPathComponent, data: Data(contentsOf: url), preferDayFirst: Self.regionWritesDayFirst)
                files.append(pending(statement, after: files))
            } catch {
                failed.append(url.lastPathComponent)
            }
        }
        // files opened while the sheet is up get a fresh one
        let next = ImportBatch(files: files, failed: failed)
        batch = nil
        Task {
            // the file picker has to be gone before a sheet can come up
            try? await Task.sleep(for: .milliseconds(450))
            if next.files.isEmpty {
                if !failed.isEmpty { message = "Nothing could be read in \(failed.joined(separator: ", "))." }
            } else {
                batch = next
            }
        }
    }

    private func pending(_ s: Statement, after earlier: [PendingFile]) -> PendingFile {
        if let known = ledger.accounts.first(where: { $0.signature == s.signature && $0.stem == s.stem }) {
            return PendingFile(statement: s, kind: known.kind, flip: known.flip ?? false, accountID: known.id, newName: s.suggestedName)
        }
        if let twin = earlier.first(where: { $0.statement.signature == s.signature && $0.statement.stem == s.stem }) {
            return PendingFile(statement: s, kind: twin.kind, flip: false, accountID: twin.accountID, newName: twin.newName)
        }
        let taken = Set(ledger.accounts.map(\.name) + earlier.map(\.newName))
        var name = s.suggestedName
        var n = 2
        while taken.contains(name) {
            name = "\(s.suggestedName) (\(n))"
            n += 1
        }
        return PendingFile(statement: s, kind: s.guessedKind, flip: false, accountID: nil, newName: name)
    }

    func add(_ files: [PendingFile]) {
        var total = Ledger.Added()
        var latest: Month?
        change { ledger in
            for f in files {
                let drafts = f.statement.read(as: f.kind, flip: f.flip).drafts
                guard !drafts.isEmpty else { continue }
                let name = f.newName.trimmingCharacters(in: .whitespaces)
                let i: Int
                if let known = ledger.accounts.firstIndex(where: { $0.id == f.accountID }) {
                    i = known
                } else if let same = ledger.accounts.firstIndex(where: { $0.name.lowercased() == name.lowercased() && $0.kind == f.kind }) {
                    i = same
                } else {
                    ledger.accounts.append(Account(name: name.isEmpty ? f.statement.suggestedName : name, kind: f.kind))
                    i = ledger.accounts.count - 1
                }
                ledger.accounts[i].signature = f.statement.signature
                ledger.accounts[i].stem = f.statement.stem
                ledger.accounts[i].flip = f.flip
                let added = ledger.add(drafts, to: ledger.accounts[i].id)
                total.new += added.new
                total.known += added.known
                if let m = drafts.map(\.day.inMonth).max() { latest = max(latest ?? m, m) }
            }
        }
        if let latest { month = latest }
        tab = .month
        if total.known > 0 {
            let old = "\(total.known) already here \(total.known == 1 ? "was" : "were") skipped."
            let text = total.new == 0 ? "Nothing new: \(old)" : "Added \(total.new) transactions. \(old)"
            Task {
                // an alert cannot come up while the import sheet is still closing
                try? await Task.sleep(for: .milliseconds(700))
                message = text
            }
        }
    }

    private static var regionWritesDayFirst: Bool {
        let pattern = DateFormatter.dateFormat(fromTemplate: "dM", options: 0, locale: .current) ?? "M/d"
        guard let d = pattern.firstIndex(of: "d"), let m = pattern.firstIndex(of: "M") else { return false }
        return d < m
    }

    // MARK: Changing

    /// How many others the same decision would cover.
    func similar(to t: Transaction) -> Int {
        guard Classifier.canMakeRule(t) else { return 0 }
        let key = Classifier.ruleKey(t)
        return ledger.transactions.filter { $0.id != t.id && Classifier.ruleKey($0) == key }.count
    }

    func set(_ category: Category, for t: Transaction, everywhere: Bool) {
        change { ledger in
            if everywhere {
                let key = Classifier.ruleKey(t)
                ledger.rules[key] = category
                for i in ledger.transactions.indices where Classifier.ruleKey(ledger.transactions[i]) == key {
                    ledger.transactions[i].chosen = nil
                }
            } else if let i = ledger.transactions.firstIndex(where: { $0.id == t.id }) {
                ledger.transactions[i].chosen = category
            }
        }
    }

    /// Back to what the app would say by itself.
    func reset(_ t: Transaction) {
        change { ledger in
            ledger.rules[Classifier.ruleKey(t)] = nil
            if let i = ledger.transactions.firstIndex(where: { $0.id == t.id }) { ledger.transactions[i].chosen = nil }
        }
    }

    func set(plan: Plan?) { change { $0.plan = plan } }

    func rename(_ account: Account, to name: String) {
        let name = name.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return }
        change { ledger in
            if let i = ledger.accounts.firstIndex(where: { $0.id == account.id }) { ledger.accounts[i].name = name }
        }
    }

    func delete(_ account: Account) { change { $0.remove(account: account.id) } }

    func deleteEverything() {
        month = nil
        change { $0 = Ledger() }
    }
}
