import Foundation

/// Everything the app keeps, and the sums made from it.
struct Ledger: Codable {
    var accounts: [Account] = []
    var transactions: [Transaction] = []
    var rules: [String: Category] = [:]
    /// Optional, so that files saved before there was a plan still open.
    var plan: Plan?

    struct Added: Equatable {
        var new = 0
        var known = 0
    }

    private struct Line: Hashable {
        var day: Day
        var cents: Int
        var text: String
    }

    /// Adds the lines that are not there yet, so files that overlap can be imported again. Two equal coffees on one
    /// day are two lines in the file, and stay two.
    mutating func add(_ drafts: [Draft], to accountID: UUID) -> Added {
        var have: [Line: Int] = [:]
        for t in transactions where t.accountID == accountID {
            have[Line(day: t.day, cents: t.cents, text: Fields.normalize(t.text)), default: 0] += 1
        }
        var added = Added()
        for d in drafts {
            let line = Line(day: d.day, cents: d.cents, text: Fields.normalize(d.text))
            if let n = have[line], n > 0 {
                have[line] = n - 1
                added.known += 1
            } else {
                transactions.append(Transaction(accountID: accountID, day: d.day, text: d.text, cents: d.cents,
                                                type: d.type, bankCategory: d.bankCategory))
                added.new += 1
            }
        }
        return added
    }

    mutating func remove(account id: UUID) {
        accounts.removeAll { $0.id == id }
        transactions.removeAll { $0.accountID == id }
    }

    func verdicts() -> [UUID: Verdict] {
        let kinds = Dictionary(uniqueKeysWithValues: accounts.map { ($0.id, $0.kind) })
        return Classifier(accounts: kinds, rules: rules).classify(transactions)
    }
}

struct MonthSummary: Equatable {
    struct Line: Equatable, Identifiable {
        var category: Category
        var cents: Int
        var count: Int
        var id: String { category.rawValue }
    }

    var month: Month
    var income = 0
    /// Positive when you spent; refunds are already taken off.
    var spending = 0
    var net: Int { income - spending }
    var incomeLines: [Line] = []
    var spendingLines: [Line] = []
    var leftOutCount = 0
    /// Card payments whose other side is on no imported card: what was bought with that card is missing here.
    var unmatchedCardPayments = 0

    init(month: Month, transactions: [Transaction], verdicts: [UUID: Verdict], accounts: [Account]) {
        self.month = month
        let banks = Set(accounts.filter { $0.kind == .bank }.map(\.id))
        var sums: [Category: (Int, Int)] = [:]
        for t in transactions where t.day.inMonth == month {
            guard let v = verdicts[t.id] else { continue }
            let old = sums[v.category] ?? (0, 0)
            sums[v.category] = (old.0 + t.cents, old.1 + 1)
            if v.category == .cardPayment, v.partner == nil, t.cents < 0, banks.contains(t.accountID) {
                unmatchedCardPayments -= t.cents
            }
        }
        for (category, (cents, count)) in sums {
            switch category.group {
            case .income:
                income += cents
                incomeLines.append(Line(category: category, cents: cents, count: count))
            case .spending:
                spending -= cents
                spendingLines.append(Line(category: category, cents: -cents, count: count))
            case .leftOut:
                leftOutCount += count
            }
        }
        incomeLines.sort { ($0.cents, $1.id) > ($1.cents, $0.id) }
        spendingLines.sort { ($0.cents, $1.id) > ($1.cents, $0.id) }
    }
}
