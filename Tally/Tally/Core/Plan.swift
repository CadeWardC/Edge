import Foundation

/// What the user wants to keep each month.
struct Plan: Codable, Equatable {
    var save: Int
    /// What usually comes in, for a month whose pay has not all arrived yet.
    var expectedIncome: Int?
}

/// What the plan leaves to spend in one month.
struct Budget: Equatable {
    var save: Int
    var spent: Int
    /// What came in, or what is expected when that is more and the month is still running.
    var income: Int
    var usesExpected: Bool
    /// Today and the days after it; nil once the month is over.
    var daysLeft: Int?

    /// What may be spent in the whole month; negative when the goal is more than comes in.
    var allowance: Int { income - save }
    var left: Int { allowance - spent }
    var perDay: Int? {
        guard let daysLeft, daysLeft > 0, left > 0 else { return nil }
        return left / daysLeft
    }
    /// 0 to 1, for the bar.
    var used: Double {
        guard allowance > 0 else { return 1 }
        return min(max(Double(spent) / Double(allowance), 0), 1)
    }

    init(plan: Plan, summary: MonthSummary, today: Day) {
        save = plan.save
        spent = summary.spending
        let running = summary.month >= today.inMonth
        let expected = running ? plan.expectedIncome ?? 0 : 0
        usesExpected = expected > summary.income
        income = max(expected, summary.income)
        if summary.month == today.inMonth {
            let next = summary.month.next
            daysLeft = Day(year: next.year, month: next.month, day: 1).map { $0.serial - today.serial }
        }
    }
}
