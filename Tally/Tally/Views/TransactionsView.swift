import SwiftUI

/// Which transactions a list shows.
enum Scope: Hashable {
    case everything
    case category(Category, Month)
    case leftOut(Month)
    case account(UUID)
}

struct TransactionsView: View {
    @EnvironmentObject private var store: Store
    let scope: Scope
    @State private var search = ""
    @State private var open: Transaction?

    private var title: String {
        switch scope {
        case .everything: return "Transactions"
        case .category(let c, _): return c.name
        case .leftOut: return "Left out"
        case .account(let id): return store.account(id)?.name ?? "Account"
        }
    }

    private var shown: [Transaction] {
        let wanted = Fields.normalize(search)
        return store.ledger.transactions.filter { t in
            let category = store.category(of: t)
            switch scope {
            case .everything: break
            case .category(let c, let m): guard category == c, t.day.inMonth == m else { return false }
            case .leftOut(let m): guard category.group == .leftOut, t.day.inMonth == m else { return false }
            case .account(let id): guard t.accountID == id else { return false }
            }
            return wanted.isEmpty || Fields.normalize(t.text).contains(wanted) || Fields.normalize(category.name).contains(wanted)
        }
    }

    var body: some View {
        let groups = Dictionary(grouping: shown, by: \.day).sorted { $0.key > $1.key }
        List {
            if groups.isEmpty {
                Text(search.isEmpty ? "No transactions" : "Nothing found").foregroundStyle(.secondary)
            }
            ForEach(groups, id: \.key) { day, lines in
                Section(day.title) {
                    ForEach(lines) { t in
                        Button { open = t } label: { TransactionRow(transaction: t) }
                            .foregroundStyle(.primary)
                    }
                }
            }
        }
        .navigationTitle(title)
        .searchable(text: $search)
        .toolbar { if scope == .everything { ImportButton() } }
        .sheet(item: $open) { TransactionSheet(transaction: $0).environmentObject(store) }
    }
}

private struct TransactionRow: View {
    @EnvironmentObject private var store: Store
    let transaction: Transaction

    var body: some View {
        let category = store.category(of: transaction)
        let leftOut = category.group == .leftOut
        HStack {
            Image(systemName: category.icon).foregroundStyle(.secondary).frame(width: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(transaction.text).lineLimit(1)
                Text([category.name, store.account(transaction.accountID)?.name].compactMap { $0 }.joined(separator: " · "))
                    .font(.footnote).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 8)
            Text(Money.text(transaction.cents, signed: transaction.cents > 0))
                .monospacedDigit()
                .foregroundStyle(leftOut ? .secondary : .primary)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Everything about one transaction, and the place to say what it really is.
struct TransactionSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    let transaction: Transaction
    @State private var everywhere = true

    private var why: String {
        guard let v = store.verdicts[transaction.id] else { return "" }
        switch v.source {
        case .you: return "You chose this."
        case .rule: return "You chose this for everything from here."
        case .pair: return "The same amount is on another of your accounts."
        case .words: return "Recognised from the description."
        case .bank: return "From the category in the bank's file."
        case .guess: return "Not recognised. Pick a category to sort it."
        }
    }

    var body: some View {
        let similar = store.similar(to: transaction)
        let verdict = store.verdicts[transaction.id]
        let current = verdict?.category ?? .other
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(Money.text(transaction.cents, signed: transaction.cents > 0)).font(.title.weight(.semibold))
                        Text(transaction.text).textSelection(.enabled)
                        Text("\(transaction.day.title) · \(store.account(transaction.accountID)?.name ?? "")")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    if let id = verdict?.partner, let other = store.ledger.transactions.first(where: { $0.id == id }) {
                        LabeledContent("Other side") {
                            Text("\(store.account(other.accountID)?.name ?? ""), \(other.day.title)")
                        }
                    }
                } footer: {
                    Text(why)
                }
                if similar > 0 {
                    Section {
                        Toggle("Also change \(similar) more like this", isOn: $everywhere)
                    } footer: {
                        Text("Covers \u{201C}\(Classifier.merchantKey(transaction.text))\u{201D}, and new ones you import.")
                    }
                }
                choices("Not counted", .leftOut, current, similar)
                choices("Spending", .spending, current, similar)
                choices("Income", .income, current, similar)
                if verdict?.source == .you || verdict?.source == .rule {
                    Button("Let Tally decide again") {
                        store.reset(transaction)
                        dismiss()
                    }
                }
            }
            .navigationTitle("Category")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }

    private func choices(_ title: String, _ group: CategoryGroup, _ current: Category, _ similar: Int) -> some View {
        Section(title) {
            ForEach(Category.all(in: group)) { c in
                Button {
                    store.set(c, for: transaction, everywhere: everywhere && similar > 0)
                    dismiss()
                } label: {
                    HStack {
                        Label(c.name, systemImage: c.icon).foregroundStyle(.primary)
                        Spacer()
                        if c == current { Image(systemName: "checkmark").fontWeight(.semibold) }
                    }
                    .contentShape(Rectangle())
                }
                .foregroundStyle(.primary)
                .accessibilityAddTraits(c == current ? .isSelected : [])
            }
        }
    }
}
