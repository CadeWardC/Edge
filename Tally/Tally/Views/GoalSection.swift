import SwiftUI

/// How much can still be spent this month without missing the savings goal.
struct GoalSection: View {
    @EnvironmentObject private var store: Store
    let summary: MonthSummary
    @State private var editing = false

    var body: some View {
        Group {
            if let plan = store.ledger.plan {
                let b = Budget(plan: plan, summary: summary, today: store.today)
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text(title(b)).foregroundStyle(.secondary)
                        Spacer()
                        Button("Edit goal") { editing = true }.buttonStyle(.borderless)
                    }
                    figures(b)
                    bar(b)
                    Text(sum(b)).font(.footnote).foregroundStyle(.secondary)
                }
                .padding(.vertical, 6)
            } else {
                Button("Set a savings goal", systemImage: "target") { editing = true }
            }
        }
        .sheet(isPresented: $editing) { GoalSheet(plan: store.ledger.plan).environmentObject(store) }
        .onAppear {
            #if DEBUG
            if CommandLine.arguments.contains("-goal") { editing = true }
            #endif
        }
    }

    private var isOver: Bool { summary.month < store.today.inMonth }

    private func title(_ b: Budget) -> String {
        if isOver { return "Savings goal" }
        return b.left >= 0 ? "Left to spend" : "Over budget"
    }

    private func figures(_ b: Budget) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            if isOver {
                Label {
                    Text(b.left >= 0 ? "Goal met" : "Goal missed")
                } icon: {
                    Image(systemName: b.left >= 0 ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
                        .foregroundStyle(b.left >= 0 ? Theme.good : Theme.critical)
                }
                .font(.title2.weight(.semibold))
                Text("\(Money.text(abs(b.left))) \(b.left >= 0 ? "more" : "less") than you wanted to save")
                    .font(.subheadline).foregroundStyle(.secondary)
            } else {
                HStack(spacing: 8) {
                    if b.left < 0 { Image(systemName: "exclamationmark.circle.fill").foregroundStyle(Theme.critical) }
                    Text(Money.text(abs(b.left))).minimumScaleFactor(0.5).lineLimit(1)
                }
                .font(.largeTitle.weight(.semibold))
                if let perDay = b.perDay, let days = b.daysLeft {
                    Text(days == 1 ? "Today is the last day" : "About \(Money.text(perDay, whole: true)) a day for \(days) days")
                        .font(.subheadline).foregroundStyle(.secondary)
                } else if b.left < 0 {
                    Text("You will save less than your goal").font(.subheadline).foregroundStyle(.secondary)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func bar(_ b: Budget) -> some View {
        let color = b.left >= 0 ? Theme.spending : Theme.critical
        return GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(color.opacity(0.2))
                Capsule().fill(color).frame(width: g.size.width * b.used)
            }
        }
        .frame(height: 8)
        .accessibilityHidden(true)
    }

    private func sum(_ b: Budget) -> String {
        let income = "\(Money.text(b.income)) \(b.usesExpected ? "expected income" : "income")"
        var text = "\(income), less \(Money.text(b.save)) to save, less \(Money.text(b.spent)) spent."
        // spending after the last import cannot be known
        if !isOver, let last = store.ledger.transactions.map(\.day).max() {
            text += " Counts transactions up to \(last.title)."
        }
        return text
    }
}

private struct GoalSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    private let existing: Bool
    @State private var save: String
    @State private var income: String
    @FocusState private var focused: Bool

    init(plan: Plan?) {
        existing = plan != nil
        _save = State(initialValue: plan.map { Self.plain($0.save) } ?? "")
        _income = State(initialValue: plan?.expectedIncome.map(Self.plain) ?? "")
    }

    private static func plain(_ cents: Int) -> String {
        cents % 100 == 0 ? "\(cents / 100)" : String(format: "%d.%02d", cents / 100, cents % 100)
    }

    private var goal: Int? { Fields.cents(save).flatMap { $0 > 0 ? $0 : nil } }
    private var expected: Int? { Fields.cents(income).flatMap { $0 > 0 ? $0 : nil } }
    private var incomeIsFine: Bool { income.trimmingCharacters(in: .whitespaces).isEmpty || Fields.cents(income) != nil }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("Save each month") {
                        TextField("Amount", text: $save).focused($focused).multilineTextAlignment(.trailing)
                    }
                } footer: {
                    Text("Moving money to your savings account doesn't count as spending, so it won't use up what you have left.")
                }
                Section {
                    LabeledContent("Expected income") { TextField("Optional", text: $income).multilineTextAlignment(.trailing) }
                } footer: {
                    Text("What usually comes in each month. Used until more than that has arrived. Leave it empty to count only income you have imported.")
                }
                if existing {
                    Button("Remove goal", role: .destructive) {
                        store.set(plan: nil)
                        dismiss()
                    }
                }
            }
            .keyboardType(.decimalPad)
            .navigationTitle("Savings goal")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        if let goal { store.set(plan: Plan(save: goal, expectedIncome: expected)) }
                        dismiss()
                    }
                    .disabled(goal == nil || !incomeIsFine)
                }
            }
            .onAppear { focused = !existing }
        }
    }
}
