import SwiftUI

struct AccountsView: View {
    @EnvironmentObject private var store: Store
    @State private var renaming: Account?
    @State private var name = ""
    @State private var deleting: Account?
    @State private var deletingAll = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(store.ledger.accounts) { account in
                        NavigationLink(value: Scope.account(account.id)) { row(account) }
                            .swipeActions {
                                Button("Delete", role: .destructive) { deleting = account }
                                Button("Rename") { rename(account) }
                            }
                            .contextMenu {
                                Button("Rename", systemImage: "pencil") { rename(account) }
                                Button("Delete", systemImage: "trash", role: .destructive) { deleting = account }
                            }
                    }
                    Button("Import CSV files", systemImage: "plus") { store.choosingFiles = true }
                } footer: {
                    Text("Everything stays on this phone. Tally has no account, no bank login and never goes online.")
                }
                if !store.ledger.accounts.isEmpty {
                    Section {
                        Button("Delete everything", role: .destructive) { deletingAll = true }
                    }
                }
            }
            .navigationTitle("Accounts")
            .navigationDestination(for: Scope.self) { TransactionsView(scope: $0) }
            .alert("Rename account", isPresented: shown($renaming), presenting: renaming) { account in
                TextField("Name", text: $name)
                Button("Save") { store.rename(account, to: name) }
                Button("Cancel", role: .cancel) {}
            }
            .alert("Delete account?", isPresented: shown($deleting), presenting: deleting) { account in
                Button("Delete", role: .destructive) { store.delete(account) }
                Button("Cancel", role: .cancel) {}
            } message: { account in
                Text("\(account.name) and its transactions are removed from Tally.")
            }
            .alert("Delete everything?", isPresented: $deletingAll) {
                Button("Delete", role: .destructive) { store.deleteEverything() }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("All accounts, transactions, category choices and your savings goal are removed from Tally.")
            }
        }
    }

    private func row(_ account: Account) -> some View {
        let lines = store.ledger.transactions.filter { $0.accountID == account.id }
        return HStack {
            Image(systemName: account.kind.icon).foregroundStyle(.secondary).frame(width: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(account.name)
                Text("\(account.kind.title) · \(lines.count) transactions").font(.footnote).foregroundStyle(.secondary)
                if let last = lines.map(\.day).max() {
                    Text("Up to \(last.title)").font(.footnote).foregroundStyle(.secondary)
                }
            }
        }
    }

    private func rename(_ account: Account) {
        name = account.name
        renaming = account
    }

    private func shown(_ item: Binding<Account?>) -> Binding<Bool> {
        Binding(get: { item.wrappedValue != nil }, set: { if !$0 { item.wrappedValue = nil } })
    }
}
