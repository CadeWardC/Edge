import SwiftUI

enum Theme {
    /// Two hues that stay apart for colour-blind eyes, with their own steps for dark mode.
    static let income = Color(light: 0x257DE0, dark: 0x338CED)
    static let spending = Color(light: 0xF47230, dark: 0xE76624)
    /// Always beside an icon and words, never alone.
    static let good = Color(light: 0x0AAC23, dark: 0x0AAC23)
    static let critical = Color(light: 0xDC3C3D, dark: 0xDC3C3D)
    static let gridline = Color(light: 0xE7E7E7, dark: 0x303030)
}

extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255,
                           blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
        })
    }
}

enum Money {
    private static let code = Locale.current.currency?.identifier ?? "USD"

    static func text(_ cents: Int, signed: Bool = false, whole: Bool = false) -> String {
        let value = Decimal(cents) / 100
        let style = Decimal.FormatStyle.Currency.currency(code: code)
            .precision(.fractionLength(whole ? 0 : 2))
        return value.formatted(signed ? style.sign(strategy: .always(showZero: false)) : style)
    }
}

extension Month {
    private var date: Date {
        Calendar(identifier: .gregorian).date(from: DateComponents(year: year, month: month, day: 1)) ?? .distantPast
    }
    var title: String { date.formatted(.dateTime.month(.wide).year()) }
    var short: String { date.formatted(.dateTime.month(.abbreviated)) }
}

extension Day {
    var title: String {
        let date = Calendar(identifier: .gregorian).date(from: DateComponents(year: year, month: month, day: day)) ?? .distantPast
        return date.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day().year())
    }
}

extension AccountKind {
    var title: String { self == .bank ? "Bank account" : "Credit card" }
    var icon: String { self == .bank ? "building.columns" : "creditcard" }
}

extension Category {
    var icon: String {
        switch self {
        case .paycheck: return "briefcase"
        case .interest: return "percent"
        case .otherIncome: return "plus.circle"
        case .housing: return "house"
        case .groceries: return "cart"
        case .dining: return "fork.knife"
        case .transport: return "car"
        case .utilities: return "bolt"
        case .shopping: return "bag"
        case .entertainment: return "play.tv"
        case .health: return "cross.case"
        case .travel: return "airplane"
        case .insurance: return "umbrella"
        case .education: return "graduationcap"
        case .personal: return "figure.run"
        case .family: return "pawprint"
        case .gifts: return "gift"
        case .loans: return "banknote"
        case .taxes: return "doc.text"
        case .fees: return "exclamationmark.circle"
        case .cash: return "dollarsign.circle"
        case .people: return "person.2"
        case .other: return "questionmark.circle"
        case .transfer: return "arrow.left.arrow.right"
        case .cardPayment: return "creditcard"
        case .ignored: return "eye.slash"
        }
    }
}
