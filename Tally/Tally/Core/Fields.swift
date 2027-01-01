import Foundation

/// Reading single cells: text, amounts and dates.
enum Fields {
    /// Lower case, no accents or apostrophes, every other symbol a single space.
    static func normalize(_ s: String) -> String {
        var out = ""
        var gap = false
        let folded = s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "en_US_POSIX"))
        for u in folded.lowercased().unicodeScalars {
            if u == "'" || u == "\u{2019}" { continue }
            if CharacterSet.alphanumerics.contains(u) {
                if gap && !out.isEmpty { out.append(" ") }
                gap = false
                out.unicodeScalars.append(u)
            } else {
                gap = true
            }
        }
        return out
    }

    /// "$1,234.50", "(12.00)", "-3", "12,50 €", "45.00 CR" in cents; nil when it is not an amount.
    static func cents(_ raw: String) -> Int? {
        var s = raw.uppercased().trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return nil }
        var negative = false
        if s.hasPrefix("("), s.hasSuffix(")") {
            negative = true
            s = String(s.dropFirst().dropLast())
        }
        if s.hasSuffix("CR") {
            s = String(s.dropLast(2))
        } else if s.hasSuffix("DR") {
            negative = true
            s = String(s.dropLast(2))
        }

        var body: [Character] = []
        var letters = 0
        for c in s {
            switch c {
            case "0"..."9", ".", ",":
                body.append(c)
            case "-", "\u{2212}", "\u{2013}":
                negative = true
            case "+", "'", "\u{2019}":
                continue
            default:
                if c.isWhitespace || c.isCurrencySymbol { continue }
                guard c.isLetter else { return nil }
                letters += 1
            }
        }
        // room for a currency code such as USD, not for words
        guard letters <= 3, body.contains(where: \.isNumber) else { return nil }

        var decimal: Int?
        let dots = body.indices.filter { body[$0] == "." }
        let commas = body.indices.filter { body[$0] == "," }
        if let d = dots.last, let c = commas.last {
            decimal = max(d, c)
        } else if dots.count == 1 {
            decimal = dots[0]
        } else if commas.count == 1, body.count - commas[0] - 1 != 3 {
            decimal = commas[0]
        }
        let whole = String(body[..<(decimal ?? body.count)].filter(\.isNumber))
        let fraction = decimal.map { String(body[($0 + 1)...].filter(\.isNumber)) } ?? ""
        guard whole.count <= 12, let units = whole.isEmpty ? 0 : Int(whole) else { return nil }
        let digits = (fraction + "000").prefix(3).compactMap(\.wholeNumberValue)
        guard digits.count == 3 else { return nil }
        let value = units * 100 + digits[0] * 10 + digits[1] + (digits[2] >= 5 ? 1 : 0)
        return negative ? -value : value
    }

    private static let months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

    private static func dateParts(_ raw: String) -> [String] {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.count > 10, Array(s)[10] == "T" { s = String(s.prefix(10)) }
        if s.count == 8, s.allSatisfy(\.isNumber), s.hasPrefix("20") || s.hasPrefix("19") {
            return [String(s.prefix(4)), String(s.dropFirst(4).prefix(2)), String(s.suffix(2))]
        }
        let parts = s.lowercased().split { !($0.isLetter || $0.isNumber) }.map(String.init)
        // a leading weekday says nothing
        return Array(parts.drop { p in p.allSatisfy(\.isLetter) && monthNumber(p) == nil }.prefix(3))
    }

    private static func monthNumber(_ s: String) -> Int? {
        guard s.count >= 3, s.allSatisfy(\.isLetter), let i = months.firstIndex(of: String(s.prefix(3))) else { return nil }
        return i + 1
    }

    static func day(_ raw: String, dayFirst: Bool) -> Day? {
        let p = dateParts(raw)
        guard p.count == 3 else { return nil }
        if let m = monthNumber(p[0]), let d = Int(p[1]), let y = Int(p[2]) { return Day(year: y, month: m, day: d) }
        if let d = Int(p[0]), let m = monthNumber(p[1]), let y = Int(p[2]) { return Day(year: y, month: m, day: d) }
        guard let a = Int(p[0]), let b = Int(p[1]), let c = Int(p[2]) else { return nil }
        if p[0].count == 4 { return Day(year: a, month: b, day: c) }
        guard p[2].count == 4 || p[2].count == 2 else { return nil }
        return dayFirst ? Day(year: c, month: b, day: a) : Day(year: c, month: a, day: b)
    }

    /// Whether 03/04 means 3 April, judged from the whole column; nil when it cannot be told.
    static func dayFirst(in column: [String]) -> Bool? {
        for raw in column {
            let p = dateParts(raw)
            guard p.count == 3, p[0].count <= 2, let a = Int(p[0]), let b = Int(p[1]) else { continue }
            if a > 12 { return true }
            if b > 12 { return false }
        }
        return nil
    }
}

extension Character {
    var isCurrencySymbol: Bool {
        unicodeScalars.allSatisfy { $0.properties.generalCategory == .currencySymbol }
    }
}
