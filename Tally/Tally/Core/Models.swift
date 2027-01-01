import Foundation

/// A calendar day, with no time zone to shift it into the wrong month.
struct Day: Codable, Hashable, Comparable {
    var year: Int
    var month: Int
    var day: Int

    init?(year: Int, month: Int, day: Int) {
        let y = year < 100 ? year + 2000 : year
        guard (1970...2100).contains(y), (1...12).contains(month) else { return nil }
        let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
        let lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
        guard day >= 1, day <= lengths[month - 1] else { return nil }
        self.year = y
        self.month = month
        self.day = day
    }

    /// Days since 1970-01-01, for measuring how far apart two days are.
    var serial: Int {
        let y = month <= 2 ? year - 1 : year
        let era = y / 400
        let yoe = y - era * 400
        let doy = (153 * (month + (month > 2 ? -3 : 9)) + 2) / 5 + day - 1
        return era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
    }

    var inMonth: Month { Month(year: year, month: month) }

    static func < (a: Day, b: Day) -> Bool {
        (a.year, a.month, a.day) < (b.year, b.month, b.day)
    }
}

struct Month: Codable, Hashable, Comparable {
    var year: Int
    var month: Int

    var next: Month { month == 12 ? Month(year: year + 1, month: 1) : Month(year: year, month: month + 1) }
    var previous: Month { month == 1 ? Month(year: year - 1, month: 12) : Month(year: year, month: month - 1) }

    static func < (a: Month, b: Month) -> Bool { (a.year, a.month) < (b.year, b.month) }
}

enum AccountKind: String, Codable, CaseIterable {
    case bank, card
}

struct Account: Codable, Identifiable, Hashable {
    var id = UUID()
    var name: String
    var kind: AccountKind
    /// The column names and file name of its last import, to recognise the next file.
    var signature = ""
    var stem = ""
    /// Whether the user had to swap in and out for this account's files.
    var flip: Bool?
}

/// One line of a statement. `cents` is negative when money leaves you, on a card as much as in a bank account.
struct Transaction: Codable, Identifiable, Hashable {
    var id = UUID()
    var accountID: UUID
    var day: Day
    var text: String
    var cents: Int
    var type = ""
    var bankCategory = ""
    /// Set by hand for this transaction alone.
    var chosen: Category?
}

enum CategoryGroup {
    case income, spending, leftOut
}

enum Category: String, Codable, CaseIterable, Identifiable {
    case paycheck, interest, otherIncome
    case housing, groceries, dining, transport, utilities, shopping, entertainment, health, travel
    case insurance, education, personal, family, gifts, loans, taxes, fees, cash, people, other
    case transfer, cardPayment, ignored

    var id: String { rawValue }

    var group: CategoryGroup {
        switch self {
        case .paycheck, .interest, .otherIncome: return .income
        case .transfer, .cardPayment, .ignored: return .leftOut
        default: return .spending
        }
    }

    var name: String {
        switch self {
        case .paycheck: return "Paycheck"
        case .interest: return "Interest & rewards"
        case .otherIncome: return "Other income"
        case .housing: return "Housing"
        case .groceries: return "Groceries"
        case .dining: return "Eating out"
        case .transport: return "Gas & transport"
        case .utilities: return "Utilities & phone"
        case .shopping: return "Shopping"
        case .entertainment: return "Entertainment & subscriptions"
        case .health: return "Health"
        case .travel: return "Travel"
        case .insurance: return "Insurance"
        case .education: return "Education"
        case .personal: return "Personal care & fitness"
        case .family: return "Kids & pets"
        case .gifts: return "Gifts & donations"
        case .loans: return "Loans"
        case .taxes: return "Taxes"
        case .fees: return "Fees & interest"
        case .cash: return "Cash withdrawals"
        case .people: return "Paid to people"
        case .other: return "Uncategorized"
        case .transfer: return "Transfer"
        case .cardPayment: return "Card payment"
        case .ignored: return "Ignored"
        }
    }

    static func all(in group: CategoryGroup) -> [Category] { allCases.filter { $0.group == group } }
}
