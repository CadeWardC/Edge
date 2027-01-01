import Foundation

/// Which column holds what.
struct Mapping: Equatable {
    var date: Int?
    var text: Int?
    var memo: Int?
    var amount: Int?
    var debit: Int?
    var credit: Int?
    var type: Int?
    var category: Int?
    var status: Int?
    var dayFirst = false

    var isUsable: Bool { date != nil && text != nil && (amount != nil || debit != nil || credit != nil) }
}

/// A line read from a file, before it belongs to an account.
struct Draft: Equatable {
    var day: Day
    var text: String
    var cents: Int
    var type: String
    var bankCategory: String
}

/// A bank's CSV export: finds the table, guesses the columns, and reads the lines.
struct Statement {
    let fileName: String
    let headers: [String]
    let rows: [[String]]
    var mapping: Mapping

    enum Problem: Error { case empty }

    init(fileName: String, data: Data, preferDayFirst: Bool = false) throws {
        try self.init(fileName: fileName, text: Self.decode(data), preferDayFirst: preferDayFirst)
    }

    init(fileName: String, text: String, preferDayFirst: Bool = false) throws {
        self.fileName = fileName
        let table = Self.table(text)
        guard !table.isEmpty else { throw Problem.empty }

        var mapping = Mapping()
        // some banks put a summary above the real header
        if let h = table.prefix(40).firstIndex(where: { Self.mapping(forHeader: $0).isUsable }) {
            headers = table[h].map { $0.trimmingCharacters(in: .whitespaces) }
            rows = Array(table[(h + 1)...])
            mapping = Self.mapping(forHeader: table[h])
        } else if let guessed = Self.mapping(withoutHeader: table) {
            headers = []
            rows = table
            mapping = guessed
        } else {
            headers = table[0].map { $0.trimmingCharacters(in: .whitespaces) }
            rows = Array(table.dropFirst())
        }
        if let d = mapping.date {
            mapping.dayFirst = Fields.dayFirst(in: rows.map { Self.cell($0, d) }) ?? preferDayFirst
        }
        self.mapping = mapping
    }

    // MARK: The table

    static func decode(_ data: Data) -> String {
        if data.starts(with: [0xFF, 0xFE]) || data.starts(with: [0xFE, 0xFF]),
           let s = String(data: data, encoding: .utf16) { return s }
        let s = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .windowsCP1252)
            ?? String(decoding: data, as: UTF8.self)
        return s.hasPrefix("\u{FEFF}") ? String(s.dropFirst()) : s
    }

    static func table(_ text: String) -> [[String]] {
        var best: [[String]] = []
        var bestScore = (-1, -1)
        for separator in [",", ";", "\t", "|"] as [Unicode.Scalar] {
            let rows = split(text, by: separator)
            let counts = Dictionary(grouping: rows.map(\.count).filter { $0 >= 3 }) { $0 }.mapValues(\.count)
            let top = counts.max { ($0.value, $0.key) < ($1.value, $1.key) }
            let score = (top?.value ?? 0, top?.key ?? 0)
            if score > bestScore {
                best = rows
                bestScore = score
            }
        }
        return best
    }

    /// Works on scalars, because Swift reads "\r\n" as one character.
    static func split(_ text: String, by separator: Unicode.Scalar) -> [[String]] {
        var rows: [[String]] = []
        var row: [String] = []
        var field = String.UnicodeScalarView()
        var quoted = false
        let u = Array(text.unicodeScalars)
        var i = 0
        func endField() {
            row.append(String(field).trimmingCharacters(in: .whitespaces))
            field = String.UnicodeScalarView()
        }
        func endRow() {
            endField()
            if row.contains(where: { !$0.isEmpty }) { rows.append(row) }
            row = []
        }
        while i < u.count {
            let c = u[i]
            if quoted {
                if c == "\"" {
                    if i + 1 < u.count, u[i + 1] == "\"" {
                        field.append(c)
                        i += 1
                    } else {
                        quoted = false
                    }
                } else {
                    field.append(c == "\n" || c == "\r" ? " " : c)
                }
            } else if c == "\"", field.allSatisfy({ $0 == " " }) {
                field = String.UnicodeScalarView()
                quoted = true
            } else if c == separator {
                endField()
            } else if c == "\n" || c == "\r" {
                endRow()
            } else {
                field.append(c)
            }
            i += 1
        }
        endRow()
        return rows
    }

    static func cell(_ row: [String], _ i: Int?) -> String {
        guard let i, row.indices.contains(i) else { return "" }
        return row[i]
    }

    // MARK: Guessing the columns

    static func mapping(forHeader row: [String]) -> Mapping {
        let names = row.map(Fields.normalize)
        func first(_ wanted: [String]) -> Int? {
            for w in wanted { if let i = names.firstIndex(of: w) { return i } }
            return nil
        }
        func find(_ test: (String) -> Bool) -> Int? { names.firstIndex(where: test) }

        var m = Mapping()
        m.date = first(["transaction date", "trans date", "date", "posted date", "posting date", "post date",
                        "booking date", "completed date", "value date"])
            ?? find { $0.hasSuffix(" date") || $0.hasPrefix("date ") }
        func column(named words: [String], not others: [String]) -> Int? {
            find { n in
                let named = words.contains { n == $0 || n.hasPrefix($0 + " ") }
                return named && !others.contains { n.contains($0) }
            }
        }
        m.debit = column(named: ["debit", "debits", "amount debit", "withdrawal", "withdrawals", "money out", "paid out"],
                         not: ["credit", "card", "type"])
        m.credit = column(named: ["credit", "credits", "amount credit", "deposit", "deposits", "money in", "paid in"],
                          not: ["debit", "card", "type", "limit"])
        m.amount = first(["amount", "transaction amount", "amount usd", "amt", "value"])
            ?? find { n in
                n.contains("amount") && !["balance", "foreign", "original", "debit", "credit"].contains { n.contains($0) }
            }
        if m.debit != nil, m.credit != nil { m.amount = nil }
        m.text = first(["description", "transaction description", "payee", "merchant", "merchant name", "name",
                        "original description", "narrative", "details", "transaction details", "memo"])
            ?? find { $0.contains("description") || $0.contains("merchant") || $0.contains("payee") }
        m.memo = first(["memo", "extended description", "notes"])
        if m.memo == m.text { m.memo = nil }
        m.type = first(["type", "transaction type", "credit debit indicator", "debit credit", "credit debit",
                        "details", "transaction"])
        if m.type == m.text { m.type = nil }
        m.category = first(["category", "transaction category", "merchant category", "classification"])
        m.status = first(["status", "transaction status"])
        return m
    }

    /// For files that start straight away with transactions (Wells Fargo does this).
    static func mapping(withoutHeader table: [[String]]) -> Mapping? {
        let sample = Array(table.prefix(50))
        let width = sample.map(\.count).max() ?? 0
        func share(_ i: Int, _ test: (String) -> Bool) -> Double {
            Double(sample.filter { test(cell($0, i)) }.count) / Double(sample.count)
        }
        let isDate = { (s: String) in Fields.day(s, dayFirst: false) != nil || Fields.day(s, dayFirst: true) != nil }
        guard let date = (0..<width).first(where: { share($0, isDate) > 0.9 }) else { return nil }
        let money = (0..<width).filter { i in
            i != date && share(i) { Fields.cents($0) != nil && ($0.contains(".") || $0.contains(",")) } > 0.6
        }
        guard let amount = money.first else { return nil }
        func words(_ i: Int) -> Int { sample.reduce(0) { $0 + cell($1, i).filter(\.isLetter).count } }
        let rest = (0..<width).filter { $0 != date && !money.contains($0) }
        guard let text = rest.max(by: { words($0) < words($1) }), words(text) > 0 else { return nil }
        var m = Mapping()
        m.date = date
        m.amount = amount
        m.text = text
        return m
    }

    // MARK: What it says about the account

    /// The same for every export of one kind, so the next file finds its account.
    var signature: String {
        headers.isEmpty ? "no header, \(rows.first?.count ?? 0) columns" : headers.map(Fields.normalize).joined(separator: "|")
    }

    /// The file name without dates and download counters: "Chase1234_Activity20260131 (2).CSV" is "Chase1234 Activity".
    var stem: String {
        var s = (fileName as NSString).deletingPathExtension
        for pattern in [#"\(\d+\)"#, #"\d{5,}"#, #"(?i)(january|february|march|april|may|june|july|august|september|october|november|december)?20\d\d(?!\d)"#] {
            s = s.replacingOccurrences(of: pattern, with: " ", options: .regularExpression)
        }
        return s.split { !($0.isLetter || $0.isNumber) }
            .filter { !($0.count <= 2 && $0.allSatisfy(\.isNumber)) }
            .prefix(3).joined(separator: " ")
    }

    var suggestedName: String {
        let plain: Set<String> = ["transactions", "transaction", "export", "activity", "stmt", "statement", "download",
                                  "transaction download", "data", "history", "csv", "recent activity"]
        let s = stem
        if plain.contains(s.lowercased()) || !s.contains(where: \.isLetter) {
            let base = guessedKind == .card ? "Credit card" : "Bank account"
            return s.contains(where: \.isNumber) ? "\(base) \(s)" : base
        }
        return s.replacingOccurrences(of: #"(?i) (activity|transactions?|export|download|statement)$"#, with: "",
                                      options: .regularExpression)
    }

    var guessedKind: AccountKind {
        let names = headers.map(Fields.normalize)
        let file = Fields.normalize(fileName)
        if names.contains(where: { $0.contains("balance") || $0.contains("running bal") || $0.hasPrefix("check") }) { return .bank }
        if names.contains(where: { $0.hasPrefix("card no") || $0.hasPrefix("card member") }) { return .card }
        if names.contains(where: { $0.hasPrefix("trans") && $0.hasSuffix("date") }),
           names.contains(where: { $0.hasPrefix("post") && $0.hasSuffix("date") || $0 == "clearing date" }) { return .card }
        if file.contains("credit") || file.contains("visa") || file.contains("mastercard") || file.contains("amex") { return .card }
        let thanks = rows.contains { r in
            let t = Fields.normalize(Self.cell(r, mapping.text))
            return t.contains("payment") && t.contains("thank you")
        }
        return thanks ? .card : .bank
    }

    // MARK: Reading the lines

    struct Reading {
        var drafts: [Draft] = []
        /// Lines that hold something but no date or amount that could be read.
        var unread = 0
        var pending = 0
    }

    /// `flip` turns every amount round; leave it nil to have the sign worked out.
    func read(as kind: AccountKind, flip: Bool? = nil) -> Reading {
        var out = Reading()
        guard mapping.isUsable else {
            out.unread = rows.count
            return out
        }
        let usesTwoColumns = mapping.amount == nil
        for row in rows {
            let amountCells = usesTwoColumns
                ? [Self.cell(row, mapping.debit), Self.cell(row, mapping.credit)] : [Self.cell(row, mapping.amount)]
            guard let day = Fields.day(Self.cell(row, mapping.date), dayFirst: mapping.dayFirst) else {
                out.unread += 1
                continue
            }
            if Fields.normalize(Self.cell(row, mapping.status)) == "pending" {
                out.pending += 1
                continue
            }
            var cents: Int
            if usesTwoColumns {
                let debit = Fields.cents(amountCells[0]), credit = Fields.cents(amountCells[1])
                guard debit != nil || credit != nil else {
                    out.unread += amountCells.allSatisfy(\.isEmpty) ? 0 : 1
                    continue
                }
                cents = abs(credit ?? 0) - abs(debit ?? 0)
            } else {
                guard let c = Fields.cents(amountCells[0]) else {
                    // a "beginning balance" line has no amount; nothing is lost
                    out.unread += amountCells[0].isEmpty ? 0 : 1
                    continue
                }
                cents = c
            }
            if cents == 0 { continue }
            var text = Self.cell(row, mapping.text)
            let memo = Self.cell(row, mapping.memo)
            if !memo.isEmpty, Self.saysNothing.contains(Fields.normalize(text)) {
                text = text.isEmpty ? memo : "\(text): \(memo)"
            }
            let type = Self.cell(row, mapping.type)
            out.drafts.append(Draft(day: day, text: text.isEmpty ? (type.isEmpty ? "No description" : type) : text,
                                    cents: cents, type: type, bankCategory: Self.cell(row, mapping.category)))
        }

        var turned = false
        if !usesTwoColumns {
            if out.drafts.allSatisfy({ $0.cents > 0 }), let signed = Self.signedByType(out.drafts, kind) {
                out.drafts = signed
            } else if kind == .card {
                turned = Self.chargesArePositive(out.drafts)
            }
        }
        // `flip` is relative to the file as the app would read it
        if turned != (flip ?? false) {
            for i in out.drafts.indices { out.drafts[i].cents.negate() }
        }
        return out
    }

    private static let saysNothing: Set<String> = ["", "withdrawal", "deposit", "debit", "credit", "purchase", "pos", "payment",
                                                   "ach withdrawal", "ach deposit", "ach debit", "ach credit",
                                                   "debit card purchase", "point of sale withdrawal"]

    /// Banks that write every amount without a sign say "Debit" or "Credit" beside it.
    private static func signedByType(_ drafts: [Draft], _ kind: AccountKind) -> [Draft]? {
        var out = drafts
        var known = 0
        for i in out.indices {
            let words = Set(Fields.normalize(out[i].type).split(separator: " ").map(String.init))
            var inward = ["credit", "cr", "deposit", "refund", "return", "interest"]
            if kind == .card { inward.append("payment") }
            if !words.isDisjoint(with: inward) {
                known += 1
            } else {
                if !words.isDisjoint(with: ["debit", "dr", "withdrawal", "purchase", "sale", "fee", "charge", "payment", "check", "pos", "atm"]) {
                    known += 1
                }
                out[i].cents.negate()
            }
        }
        return known > 0 && known * 10 >= out.count * 9 ? out : nil
    }

    /// Chase writes a card purchase as -20, American Express and Discover as 20.
    private static func chargesArePositive(_ drafts: [Draft]) -> Bool {
        let payments = drafts.filter {
            let t = Fields.normalize($0.text)
            return Fields.normalize($0.type) == "payment" || (t.contains("payment") && t.contains("thank you"))
        }
        let sample = payments.isEmpty ? drafts : payments
        let positive = sample.filter { $0.cents > 0 }.count
        let negative = sample.count - positive
        return payments.isEmpty ? positive > negative : negative > positive
    }
}
