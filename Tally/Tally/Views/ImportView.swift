import SwiftUI

/// Shows how each file was understood before anything is added.
struct ImportView: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    @State var files: [PendingFile]
    let failed: [String]

    private var ready: Bool {
        files.contains { !$0.statement.read(as: $0.kind, flip: $0.flip).drafts.isEmpty }
    }

    var body: some View {
        NavigationStack {
            Form {
                if !failed.isEmpty {
                    Label("Could not read \(failed.joined(separator: ", "))", systemImage: "exclamationmark.triangle")
                }
                ForEach($files) { $file in
                    FileSection(file: $file) { files.removeAll { $0.id == file.id } }
                }
                Section {} footer: {
                    Text("Import every account and card together. Tally then finds both sides of a transfer or card payment and counts neither. Files you import twice are only counted once.")
                }
            }
            .navigationTitle(files.count == 1 ? "Import file" : "Import \(files.count) files")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Import") {
                        store.add(files)
                        dismiss()
                    }
                    .disabled(!ready)
                }
            }
        }
        .interactiveDismissDisabled()
    }
}

private struct FileSection: View {
    @EnvironmentObject private var store: Store
    @Binding var file: PendingFile
    let remove: () -> Void
    @State private var showsColumns = false

    var body: some View {
        let reading = file.statement.read(as: file.kind, flip: file.flip)
        let drafts = reading.drafts
        Section {
            Picker("Account", selection: $file.accountID) {
                Text("New account").tag(UUID?.none)
                ForEach(store.ledger.accounts) { Text($0.name).tag(UUID?.some($0.id)) }
            }
            .onChange(of: file.accountID) { _, id in
                if let id, let a = store.account(id) { file.kind = a.kind }
            }
            if file.accountID == nil {
                TextField("Account name", text: $file.newName)
                Picker("Kind", selection: $file.kind) {
                    ForEach(AccountKind.allCases, id: \.self) { Text($0.title).tag($0) }
                }
                .pickerStyle(.segmented)
            }

            if drafts.isEmpty {
                Label("No transactions could be read. Choose the right columns below.", systemImage: "exclamationmark.triangle")
            } else {
                let days = drafts.map(\.day)
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(drafts.count) transactions")
                    if let first = days.min(), let last = days.max() {
                        Text("\(first.title) to \(last.title)").font(.footnote).foregroundStyle(.secondary)
                    }
                    Text("\(Money.text(total(drafts, in: true))) in, \(Money.text(total(drafts, in: false))) out")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                ForEach(Array(drafts.prefix(3).enumerated()), id: \.offset) { _, d in
                    HStack {
                        Text(d.text).lineLimit(1)
                        Spacer(minLength: 8)
                        Text("\(Money.text(abs(d.cents))) \(d.cents < 0 ? "out" : "in")").monospacedDigit()
                    }
                    .font(.footnote)
                }
                Toggle("Swap in and out", isOn: $file.flip)
            }
            if reading.unread > 0 {
                Label("\(reading.unread) lines have no readable date or amount and are skipped", systemImage: "exclamationmark.triangle")
                    .font(.footnote)
            }
            if reading.pending > 0 {
                Text("\(reading.pending) pending lines are skipped until they post").font(.footnote).foregroundStyle(.secondary)
            }

            DisclosureGroup("Columns", isExpanded: $showsColumns) {
                column("Date", \.date)
                Toggle("Day before month", isOn: $file.statement.mapping.dayFirst)
                column("Description", \.text)
                column("Amount", \.amount)
                column("Money out", \.debit)
                column("Money in", \.credit)
            }
            Button("Leave this file out", role: .destructive, action: remove)
        } header: {
            Text(file.statement.fileName).textCase(nil)
        } footer: {
            if !drafts.isEmpty {
                Text(file.kind == .card
                     ? "Purchases should say \u{201C}out\u{201D} and payments to the card \u{201C}in\u{201D}. If not, swap them."
                     : "Spending should say \u{201C}out\u{201D} and pay \u{201C}in\u{201D}. If not, swap them.")
            }
        }
        .onAppear { if !file.statement.mapping.isUsable { showsColumns = true } }
    }

    private func total(_ drafts: [Draft], in inward: Bool) -> Int {
        abs(drafts.filter { ($0.cents > 0) == inward }.reduce(0) { $0 + $1.cents })
    }

    private func column(_ name: String, _ path: WritableKeyPath<Mapping, Int?>) -> some View {
        let s = file.statement
        let width = max(s.headers.count, s.rows.first?.count ?? 0)
        return Picker(name, selection: Binding(get: { file.statement.mapping[keyPath: path] }, set: { file.statement.mapping[keyPath: path] = $0 })) {
            Text("None").tag(Int?.none)
            ForEach(0..<width, id: \.self) { i in
                let header = s.headers.indices.contains(i) ? s.headers[i] : ""
                let example = Statement.cell(s.rows.first ?? [], i)
                Text(header.isEmpty ? (example.isEmpty ? "Column \(i + 1)" : example) : header).tag(Int?.some(i))
            }
        }
    }
}
