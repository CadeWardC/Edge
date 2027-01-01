import Charts
import SwiftUI

struct MonthView: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        NavigationStack {
            Group {
                if let month = store.month, let summary = store.summaries[month] {
                    content(summary)
                } else {
                    ContentUnavailableView {
                        Label("No statements yet", systemImage: "tray.and.arrow.down")
                    } description: {
                        Text("Download CSV files from your bank and card websites, then import them all together. They stay on this phone.")
                    } actions: {
                        Button("Import CSV files") { store.choosingFiles = true }
                            .buttonStyle(.borderedProminent)
                    }
                }
            }
            .navigationTitle("Tally")
            .toolbar { ImportButton() }
        }
    }

    private func content(_ s: MonthSummary) -> some View {
        ScrollViewReader { scroll in
            list(s)
                .onAppear {
                    #if DEBUG
                    if CommandLine.arguments.contains("-trend") { scroll.scrollTo("trend", anchor: .center) }
                    #endif
                }
        }
    }

    private func list(_ s: MonthSummary) -> some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 16) {
                    monthSwitcher(s.month)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Net").foregroundStyle(.secondary)
                        Text(Money.text(s.net, signed: true))
                            .font(.system(size: 48, weight: .semibold))
                            .minimumScaleFactor(0.5)
                            .lineLimit(1)
                        Text(s.net >= 0 ? "You kept this much" : "You spent more than came in")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                    HStack(alignment: .top) {
                        figure("Income", s.income, Theme.income)
                        figure("Spending", s.spending, Theme.spending)
                    }
                }
                .padding(.vertical, 6)
            }

            Section { GoalSection(summary: s) }

            if s.unmatchedCardPayments > 0 {
                Section {
                    Label {
                        Text("\(Money.text(s.unmatchedCardPayments)) of card payments match no imported card. If a card is missing, import its file too, or what you bought with it isn't counted.")
                            .font(.subheadline)
                    } icon: {
                        Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.orange)
                    }
                }
            }

            Section("Spending") {
                if s.spendingLines.isEmpty { Text("Nothing spent").foregroundStyle(.secondary) }
                let top = s.spendingLines.map(\.cents).max() ?? 0
                ForEach(s.spendingLines) { line in
                    NavigationLink(value: Scope.category(line.category, s.month)) {
                        CategoryRow(line: line, top: top, total: s.spending, color: Theme.spending)
                    }
                }
            }

            Section("Income") {
                if s.incomeLines.isEmpty { Text("No income").foregroundStyle(.secondary) }
                let top = s.incomeLines.map(\.cents).max() ?? 0
                ForEach(s.incomeLines) { line in
                    NavigationLink(value: Scope.category(line.category, s.month)) {
                        CategoryRow(line: line, top: top, total: s.income, color: Theme.income)
                    }
                }
            }

            if store.months.count > 1 {
                Section("Month by month") { Trend().id("trend") }
            }

            if s.leftOutCount > 0 {
                Section {
                    NavigationLink(value: Scope.leftOut(s.month)) {
                        LabeledContent("Left out", value: "\(s.leftOutCount)")
                    }
                } footer: {
                    Text("Transfers between your accounts and payments to your cards. They are not income or spending.")
                }
            }
        }
        .navigationDestination(for: Scope.self) { TransactionsView(scope: $0) }
    }

    private func monthSwitcher(_ month: Month) -> some View {
        HStack {
            step("chevron.left", "Previous month", month.previous)
            Spacer()
            Menu {
                ForEach(store.months.reversed(), id: \.self) { m in
                    Button(m.title) { store.month = m }
                }
            } label: {
                Text(month.title).font(.headline)
                Image(systemName: "chevron.down").font(.caption)
            }
            Spacer()
            step("chevron.right", "Next month", month.next)
        }
        .buttonStyle(.borderless)
    }

    private func step(_ icon: String, _ label: String, _ target: Month) -> some View {
        Button { store.month = target } label: {
            Image(systemName: icon).frame(width: 44, height: 36).contentShape(Rectangle())
        }
        .accessibilityLabel(label)
        .disabled(!store.months.contains(target))
    }

    private func figure(_ name: String, _ cents: Int, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
                Circle().fill(color).frame(width: 10, height: 10)
                Text(name).font(.subheadline).foregroundStyle(.secondary)
            }
            Text(Money.text(cents)).font(.title3.weight(.semibold)).minimumScaleFactor(0.6).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct ImportButton: ToolbarContent {
    @EnvironmentObject private var store: Store

    var body: some ToolbarContent {
        ToolbarItem(placement: .primaryAction) {
            Button { store.choosingFiles = true } label: { Label("Import CSV files", systemImage: "plus") }
        }
    }
}

private struct CategoryRow: View {
    let line: MonthSummary.Line
    let top: Int
    let total: Int
    let color: Color

    private var share: String? {
        guard total > 0, line.cents > 0 else { return nil }
        return (Double(line.cents) / Double(total)).formatted(.percent.precision(.fractionLength(0)))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Image(systemName: line.category.icon).foregroundStyle(.secondary).frame(width: 24)
                Text(line.category.name)
                Spacer(minLength: 8)
                if let share { Text(share).font(.footnote).foregroundStyle(.secondary) }
                Text(Money.text(line.cents)).monospacedDigit()
            }
            GeometryReader { g in
                let width = top > 0 ? g.size.width * CGFloat(max(line.cents, 0)) / CGFloat(top) : 0
                UnevenRoundedRectangle(bottomTrailingRadius: 4, topTrailingRadius: 4)
                    .fill(color)
                    .frame(width: max(width, line.cents > 0 ? 2 : 0))
            }
            .frame(height: 8)
            .accessibilityHidden(true)
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}

/// Income beside spending for six months; touching a month opens it.
private struct Trend: View {
    @EnvironmentObject private var store: Store
    @State private var touched: String?

    /// Six at a time, counted back from the newest, so the chart holds still while you step through it.
    private var shown: [Month] {
        let all = store.months
        guard let month = store.month, let i = all.firstIndex(of: month) else { return [] }
        let end = all.count - (all.count - 1 - i) / 6 * 6
        return Array(all[max(0, end - 6)..<end])
    }

    private func id(_ m: Month) -> String { "\(m.year)-\(m.month)" }

    var body: some View {
        let shown = shown
        VStack(alignment: .leading, spacing: 12) {
            Chart {
                ForEach(shown, id: \.self) { m in
                    if let s = store.summaries[m] {
                        bar(m, "Income", s.income)
                        bar(m, "Spending", s.spending)
                    }
                }
            }
            .chartForegroundStyleScale(["Income": Theme.income, "Spending": Theme.spending])
            .chartXScale(domain: shown.map(id))
            .chartXSelection(value: $touched)
            .chartXAxis {
                AxisMarks { value in
                    AxisValueLabel {
                        if let key = value.as(String.self), let m = shown.first(where: { id($0) == key }) {
                            Text(m.short).fontWeight(m == store.month ? .bold : .regular)
                                .foregroundStyle(m == store.month ? .primary : .secondary)
                        }
                    }
                }
            }
            .chartYAxis {
                AxisMarks(values: .automatic(desiredCount: 4)) { value in
                    AxisGridLine().foregroundStyle(Theme.gridline)
                    AxisValueLabel {
                        if let v = value.as(Double.self) { Text(Money.text(Int(v * 100), whole: true)) }
                    }
                }
            }
            .frame(height: 200)
            .onChange(of: touched) { _, key in
                if let m = shown.first(where: { id($0) == key }) { store.month = m }
            }
            if let month = store.month, let s = store.summaries[month] {
                Text("\(month.title): \(Money.text(s.income, whole: true)) in, \(Money.text(s.spending, whole: true)) out. Tap a month to open it.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 6)
    }

    private func bar(_ m: Month, _ series: String, _ cents: Int) -> some ChartContent {
        BarMark(x: .value("Month", id(m)), y: .value("Amount", Double(cents) / 100), width: .fixed(14))
            .position(by: .value("Kind", series), span: .fixed(32))
            .foregroundStyle(by: .value("Kind", series))
            .clipShape(UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4))
            .accessibilityLabel("\(m.title), \(series)")
            .accessibilityValue(Money.text(cents))
    }
}
