import Foundation

/// What a transaction counts as, and why.
struct Verdict: Equatable {
    enum Source: Equatable {
        case you, rule, pair, words, bank, guess
    }
    var category: Category
    var source: Source
    /// The same money on the other account.
    var partner: UUID?
}

/// Sorts transactions into categories and takes out money that only moved between your own accounts.
struct Classifier {
    var accounts: [UUID: AccountKind]
    /// Merchant key to category, see `ruleKey`.
    var rules: [String: Category] = [:]

    func classify(_ all: [Transaction]) -> [UUID: Verdict] {
        var out: [UUID: Verdict] = [:]
        var cache: [String: Verdict] = [:]
        for t in all {
            let kind = accounts[t.accountID] ?? .bank
            if let chosen = t.chosen {
                out[t.id] = Verdict(category: chosen, source: .you)
                continue
            }
            let key = "\(kind.rawValue)|\(t.cents > 0)|\(t.text)|\(t.type)|\(t.bankCategory)"
            if let hit = cache[key] {
                out[t.id] = hit
                continue
            }
            var v = Self.judge(text: t.text, type: t.type, bankCategory: t.bankCategory, inward: t.cents > 0, kind: kind)
            if let c = rules[Self.ruleKey(t)] {
                v = Verdict(category: c, source: .rule)
            } else if t.cents > 0, v.category.group == .spending || v.source == .guess,
                      let c = rules[Self.ruleKey(text: t.text, inward: false)], c.group == .spending {
                // a refund goes back to where the purchases went
                v = Verdict(category: c, source: .rule)
            }
            cache[key] = v
            out[t.id] = v
        }
        pair(all, &out)
        return out
    }

    // MARK: Both sides of a move between two accounts

    /// A payment shows up twice, once in the bank account and once on the card. The words usually give both sides away;
    /// where only one does, the same amount on another account within a few days is the other side.
    private func pair(_ all: [Transaction], _ out: inout [UUID: Verdict]) {
        enum Strength: Int { case named, unsure, hinted }
        func strength(_ t: Transaction) -> Strength? {
            guard let v = out[t.id] else { return nil }
            switch v.source {
            case .you, .rule: return v.category.group == .leftOut && v.category != .ignored ? .named : nil
            case .pair: return nil
            case .words, .bank, .guess:
                if v.category.group == .leftOut { return .named }
                let moved = Self.Phrase(t.text).has(Self.movingWords)
                if v.source == .guess { return moved ? .hinted : .unsure }
                return v.category == .people || v.category == .otherIncome ? (moved ? .hinted : nil) : nil
            }
        }

        var arrivals: [Int: [(Transaction, Strength)]] = [:]
        for t in all where t.cents > 0 {
            if let s = strength(t) { arrivals[t.cents, default: []].append((t, s)) }
        }
        struct Candidate { var from: Transaction; var to: Transaction; var rank: Int; var gap: Int }
        var candidates: [Candidate] = []
        for from in all where from.cents < 0 && accounts[from.accountID] != .card {
            guard let s = strength(from) else { continue }
            for (to, r) in arrivals[-from.cents] ?? [] where to.accountID != from.accountID {
                let gap = abs(to.day.serial - from.day.serial)
                guard gap <= 5 else { continue }
                // paying a card ends on a card, not as income on another bank account
                if out[from.id]?.category == .cardPayment, accounts[to.accountID] != .card { continue }
                let rank: Int
                switch (s, r) {
                case (.named, .named): rank = 0
                case (.named, .hinted), (.hinted, .named): rank = 1
                case (.named, .unsure), (.unsure, .named): rank = 2
                case (.hinted, .hinted): rank = 3
                default: continue
                }
                candidates.append(Candidate(from: from, to: to, rank: rank, gap: gap))
            }
        }
        candidates.sort { ($0.rank, $0.gap, $0.from.day.serial) < ($1.rank, $1.gap, $1.from.day.serial) }
        var used = Set<UUID>()
        for c in candidates where !used.contains(c.from.id) && !used.contains(c.to.id) {
            used.insert(c.from.id)
            used.insert(c.to.id)
            let category: Category = accounts[c.to.accountID] == .card ? .cardPayment : .transfer
            for (id, other) in [(c.from.id, c.to.id), (c.to.id, c.from.id)] {
                guard var v = out[id] else { continue }
                if v.source != .you, v.source != .rule {
                    v.category = category
                    v.source = .pair
                }
                v.partner = other
                out[id] = v
            }
        }
    }

    // MARK: One transaction on its own

    /// Words to look for from the start of a word: "pharm" finds "pharmacy"; "gas." only finds "gas".
    struct Phrase {
        private let s: String
        init(_ raw: String) { s = " " + Fields.normalize(raw) + " " }
        func has(_ word: String) -> Bool {
            word.hasSuffix(".") ? s.contains(" " + word.dropLast() + " ") : s.contains(" " + word)
        }
        func has(_ words: [String]) -> Bool { words.contains { has($0) } }
    }

    static func judge(text: String, type: String, bankCategory: String, inward: Bool, kind: AccountKind) -> Verdict {
        let t = Phrase(text)
        let type = Phrase(type)
        func words(_ c: Category) -> Verdict { Verdict(category: c, source: .words) }

        if t.has(feeWords) { return words(.fees) }
        let betweenPeople = t.has(peopleWords)

        switch kind {
        case .card:
            if inward {
                if t.has(rewardWords) { return words(.interest) }
                let givenBack = t.has(["refund", "return.", "reversal"])
                if type.has("payment") || (t.has(cardInflowWords) && !givenBack) { return words(.cardPayment) }
            } else {
                if t.has(["returned payment", "payment returned", "payment reversal", "reversed payment"]) { return words(.cardPayment) }
                if t.has(["balance transfer"]) { return words(.transfer) }
                if t.has(["cash advance"]) { return words(.cash) }
            }
        case .bank:
            if inward, t.has(payrollWords) { return words(.paycheck) }
            if inward, t.has(["interest pa", "interest earned", "interest credit", "interest deposit", "int paid", "interest."])
                || type.has("interest") { return words(.interest) }
            if inward, t.has(rewardWords) { return words(.interest) }
            if inward, t.has(["tax ref", "irs treas", "taxrfd", "tax refund", "ssa treas", "soc sec", "unemployment"]) { return words(.otherIncome) }
            if isCardPayment(t, type) { return words(.cardPayment) }
            if !betweenPeople, isTransfer(t, type) { return words(.transfer) }
        }
        // PayPal is mostly used in shops, so what was bought decides
        if betweenPeople, !t.has("paypal") { return words(inward ? .otherIncome : .people) }

        for (category, list) in merchants where t.has(list) { return words(category) }

        if let c = fromBank(bankCategory, inward: inward, kind: kind) { return Verdict(category: c, source: .bank) }
        return Verdict(category: inward && kind == .bank ? .otherIncome : .other, source: .guess)
    }

    /// Paying a card from a bank account. Needs a card company and a word for paying, so that a utility's
    /// "PAYMENT" or a purchase with a debit card still counts as spending.
    private static func isCardPayment(_ t: Phrase, _ type: Phrase) -> Bool {
        let paying = t.has(payWords)
        if t.has(["crcardpmt", "creditcard pa", "applecard", "apple card", "cardmember serv", "card srvc", "barclaycard",
                  "payment to credit card", "credit card bill", "payoff credit card"]) { return true }
        if paying, t.has(["credit card", "credit crd", "credit cr.", "creditcard"]) { return true }
        if t.has(["payment to"]), t.has(["card."]), t.has(["ending in", "chase", "visa", "mastercard"]) { return true }
        if t.has(["mortgage", "auto finance", "auto loan", "carpay", "auto carpay", "home loan", "student", "personal loan", "loan"]) { return false }
        return paying && t.has(issuers)
    }

    private static func isTransfer(_ t: Phrase, _ type: Phrase) -> Bool {
        if type.has(["acct xfer", "account transfer", "transfer."]) { return true }
        if t.has(["transferwise", "wire.", "bank transfer", "real time"]) { return false }
        if t.has(["transfer", "xfer", "xfr", "trnsfr", "tfr.", "trf.", "save as you go", "keep the change", "withdrawal to 360",
                  "deposit from 360", "withdrawal to savings", "deposit from savings", "deposit from checking"]) { return true }
        return t.has(brokers)
    }

    private static let payWords = ["pay.", "payment", "pymt", "pmt", "autopay", "auto pay", "epay", "e payment", "directpay", "ach pmt", "bill pay", "billpay"]
    private static let movingWords = payWords + ["ach", "deposit", "withdrawal", "zelle", "venmo", "transfer", "xfer", "wire."]
    private static let cardInflowWords = payWords + ["thank you", "ach deposit", "electronic pymt"]
    private static let issuers = ["amex", "american express", "discover", "capital one", "citi.", "citi card", "citibank", "citicard", "barclays",
                                  "synchrony", "syncb", "comenity", "bilt", "chase card", "chase epay", "chase autopay", "chase credit",
                                  "bk of amer visa", "bk of amer mc", "bank of america visa", "us bank card", "gsbank", "goldman sachs bank",
                                  "card services", "cardmember"]
    private static let brokers = ["vanguard", "fidelity", "fid bkg", "schwab", "robinhood", "coinbase", "betterment", "wealthfront", "acorns",
                                  "webull", "etrade", "e trade", "td ameritrade", "merrill", "m1 finance", "stash capital", "interactive brok"]
    private static let peopleWords = ["zelle", "venmo", "cash app", "cashapp", "apple cash", "paypal", "western union", "remitly", "wise."]
    private static let payrollWords = ["payroll", "paychex", "gusto", "adp.", "direct dep", "dir dep", "directdep", "salary", "wages", "payrl", "paycheck", "reg salary"]
    private static let rewardWords = ["cashback", "cash back", "rewards", "reward redemption", "statement credit", "redemption credit"]
    private static let feeWords = ["late fee", "late payment fee", "overdraft fee", "overdraft item", "foreign transaction fee", "annual fee", "annual membership fee",
                                   "interest charge", "purchase interest", "finance charge", "monthly maintenance", "monthly service fee",
                                   "maintenance fee", "atm fee", "transfer fee", "wire fee", "cash advance fee", "returned payment fee",
                                   "nsf fee", "insufficient funds", "non chase atm", "service charge", "plan fee"]

    /// Checked in this order; the first match wins, so the narrower names come first.
    private static let merchants: [(Category, [String])] = [
        (.cash, ["atm.", "cash withdrawal", "withdrawal cash", "atm withdrawal"]),
        (.transport, ["costco gas", "sams club fuel", "kroger fuel", "safeway fuel"]),
        (.dining, ["uber eats", "ubereats", "uber eat", "doordash", "dd doordash", "grubhub", "postmates", "seamless", "toast.", "tst.", "starbucks",
                   "dunkin", "mcdonald", "chipotle", "chick fil", "taco bell", "burger", "wendys", "subway.", "panera", "domino", "pizza",
                   "papa john", "little caesar", "kfc", "popeyes", "five guys", "shake shack", "in n out", "sweetgreen", "cava.", "panda express",
                   "ihop", "dennys", "waffle house", "olive garden", "applebees", "chilis", "cheesecake", "texas roadhouse", "buffalo wild",
                   "jersey mike", "jimmy john", "sonic drive", "arbys", "dairy queen", "wingstop", "raising cane", "whataburger", "culvers",
                   "restaurant", "cafe", "coffee", "bakery", "grill", "sushi", "taqueria", "ramen", "diner", "bistro", "kitchen.", "bbq",
                   "tavern", "brewery", "brewing", "pub.", "bar.", "deli.", "donut", "ice cream", "boba", "noodle", "peets", "philz", "dutch bros"]),
        (.entertainment, ["netflix", "spotify", "hulu", "disney plus", "disneyplus", "hbo", "max com", "paramount", "peacock", "youtube", "apple com bill",
                          "itunes", "audible", "amazon prime", "prime video", "amzn digital", "kindle", "playstation", "xbox", "nintendo", "steam",
                          "twitch", "patreon", "substack", "nytimes", "new york times", "wsj", "washington post", "google one", "google play",
                          "google storage", "icloud", "openai", "chatgpt", "claude ai", "anthropic", "adobe", "microsoft", "dropbox", "github",
                          "notion", "canva", "amc.", "regal cinema", "cinemark", "cinema", "theatre", "theater", "ticketmaster", "stubhub",
                          "seatgeek", "eventbrite", "fandango", "bowling", "museum", "crunchyroll", "siriusxm", "discord"]),
        (.fees, ["zelle fee"]),
        (.insurance, ["geico", "state farm", "progressive", "allstate", "liberty mutual", "usaa insurance", "usaa p c", "farmers ins", "nationwide",
                      "travelers", "lemonade", "insurance", "root ins", "metlife", "aflac", "assurant", "esurance"]),
        (.groceries, ["whole foods", "wholefds", "trader joe", "safeway", "kroger", "albertsons", "publix", "wegmans", "aldi.", "lidl", "h e b.", "heb.",
                      "sprouts", "food lion", "giant eagle", "giant food", "stop shop", "shoprite", "harris teeter", "meijer", "winco",
                      "ralphs", "vons", "fred meyer", "instacart", "costco whse", "costco.", "sams club", "samsclub", "bjs whol", "hy vee",
                      "piggly", "winn dixie", "market basket", "food 4 less", "grocery", "supermarket", "h mart", "hmart", "99 ranch", "fresh market",
                      "smiths food", "king soopers", "jewel osco", "acme markets", "walmart grocery", "farmers market"]),
        (.transport, ["shell.", "shell oil", "chevron", "exxon", "mobil.", "bp.", "arco.", "valero", "sunoco", "marathon", "speedway",
                      "circle k", "wawa", "sheetz", "quiktrip", "qt.", "racetrac", "citgo", "conoco", "phillips 66", "loves travel", "pilot.", "7 eleven",
                      "fuel", "gas station", "uber", "lyft", "parking", "parkmobile", "spothero", "paybyphone", "toll", "ezpass", "e zpass", "fastrak",
                      "sunpass", "mta.", "metro.", "clipper", "bart.", "caltrain", "cta.", "wmata", "mbta", "amtrak", "transit", "supercharg",
                      "chargepoint", "evgo", "electrify", "jiffy lube", "autozone", "o reilly auto", "oreilly", "advance auto", "pep boys", "car wash",
                      "carwash", "discount tire", "dmv", "valvoline", "lime ride", "bird ride"]),
        (.housing, ["rent.", "apartment", "property m", "realty", "mortgage", "mtg.", "hoa.", "landlord", "leasing", "home loan", "rocket mort",
                    "mr cooper", "public storage", "extra space"]),
        (.utilities, ["electric", "energy", "water.", "sewer", "gas co.", "gas company", "natural gas", "pg e.", "pge.", "pgande", "con ed", "coned", "edison",
                      "duke en", "dominion", "national grid", "xcel", "utilit", "comcast", "xfinity", "spectrum", "cox comm", "at t.", "att.", "verizon",
                      "t mobile", "tmobile", "mint mobile", "google fi", "cricket wireless", "visible", "us cellular", "centurylink", "frontier comm",
                      "internet.", "wireless", "waste manage", "republic services", "starlink", "google fiber"]),
        (.health, ["cvs", "walgreens", "rite aid", "pharm", "medical", "clinic", "hospital", "dental", "dentist", "dds.", "doctor", "health",
                   "optom", "optical", "vision.", "quest diag", "labcorp", "kaiser", "urgent care", "therapy", "betterhelp", "goodrx", "warby", "orthodon"]),
        (.travel, ["airline", "delta air", "united air", "american air", "southwes", "jetblue", "alaska air", "spirit air", "frontier air", "airbnb", "vrbo",
                   "hotel", "marriott", "hilton", "hyatt", "holiday inn", "hampton inn", "best western", "motel", "resort", "expedia", "booking com",
                   "priceline", "kayak", "hertz", "avis.", "enterprise rent", "national car", "turo", "cruise", "tsa.", "global entry", "ryanair", "easyjet"]),
        (.loans, ["loan", "navient", "nelnet", "mohela", "great lakes", "aidvantage", "student ln", "dept education", "sallie mae", "sofi lending", "affirm",
                  "klarna", "afterpay", "carpay", "auto finance", "toyota fin", "honda fin", "ford credit", "ally auto", "gm financial", "lending", "upstart"]),
        (.education, ["tuition", "university", "college", "school", "udemy", "coursera", "chegg", "duolingo", "textbook", "campus"]),
        (.personal, ["gym.", "planet fit", "la fitness", "equinox", "crunch fit", "24 hour fit", "ymca", "orangetheory", "peloton", "fitness", "yoga",
                     "salon", "barber", "haircut", "great clips", "supercuts", "spa.", "nails", "sephora", "ulta"]),
        (.family, ["petsmart", "petco", "chewy", "veterin", "vet.", "animal hosp", "daycare", "childcare", "child care", "kindercare", "babysit",
                   "carters", "toys"]),
        (.gifts, ["donation", "red cross", "goodwill", "salvation army", "charity", "gofundme", "church", "flowers", "1 800 flowers", "hallmark", "unicef"]),
        (.taxes, ["irs.", "usataxpymt", "franchise tax", "tax board", "dept of revenue", "turbotax", "h r block", "state tax", "property tax"]),
        (.shopping, ["amazon", "amzn", "walmart", "wal mart", "wm supercenter", "target", "best buy", "bestbuy", "ebay", "etsy", "home depot", "lowes", "ikea",
                     "apple store", "apple online", "macys", "nordstrom", "kohls", "tj maxx", "tjmaxx", "marshalls", "ross store", "old navy", "gap.",
                     "nike", "adidas", "zara", "h m.", "uniqlo", "lululemon", "rei.", "dicks sporting", "wayfair", "homegoods", "dollar tree",
                     "dollar general", "family dollar", "five below", "barnes noble", "michaels", "joann", "hobby lobby", "ace hardware",
                     "shein", "temu", "aliexpress", "gamestop", "staples", "office depot", "usps", "ups store", "fedex", "costco com", "shopify", "sp."]),
    ]

    /// Cards such as Chase, Discover and Capital One give a category of their own.
    private static func fromBank(_ raw: String, inward: Bool, kind: AccountKind) -> Category? {
        let c = Phrase(raw)
        let table: [(Category, [String])] = [
            (.groceries, ["grocer", "supermarket"]),
            (.dining, ["food drink", "dining", "restaurant", "food"]),
            (.transport, ["gas", "fuel", "automotive", "auto", "transport", "parking", "car."]),
            (.utilities, ["bills utilities", "utilit", "phone", "internet", "cable"]),
            (.housing, ["rent.", "mortgage", "home improvement", "housing"]),
            (.health, ["health", "medical", "pharmac", "healthcare"]),
            (.travel, ["travel", "airfare", "lodging", "hotel", "airline"]),
            (.entertainment, ["entertainment", "subscription"]),
            (.education, ["education"]),
            (.personal, ["personal", "fitness"]),
            (.family, ["pet.", "pets", "kids", "child"]),
            (.gifts, ["gift", "donation", "charit"]),
            (.insurance, ["insurance"]),
            (.taxes, ["tax.", "taxes"]),
            (.fees, ["fee", "interest"]),
            (.cash, ["cash", "atm"]),
            (.shopping, ["shopping", "merchandise", "department store", "clothing", "home", "electronics", "warehouse"]),
        ]
        if inward, kind == .bank {
            if c.has(["paycheck", "payroll", "salary"]) { return .paycheck }
            if c.has("interest") { return .interest }
            if c.has("income") { return .otherIncome }
        }
        if kind == .bank, c.has(["credit card payment"]) { return .cardPayment }
        if kind == .bank, c.has(["transfer"]) { return .transfer }
        return table.first { c.has($0.1) }?.0
    }

    // MARK: Remembering what the user decides

    /// The part of a description that stays the same from visit to visit, with the direction of the money in front.
    static func ruleKey(_ t: Transaction) -> String { ruleKey(text: t.text, inward: t.cents > 0) }

    static func ruleKey(text: String, inward: Bool) -> String { (inward ? "+" : "-") + merchantKey(text) }

    static func merchantKey(_ text: String) -> String {
        let all = Fields.normalize(text).split(separator: " ").map(String.init)
        var tokens = all.filter { !$0.contains(where: \.isNumber) }
        let noise: Set<String> = ["sq", "tst", "sp", "pos", "debit", "purchase", "card", "checkcard", "recurring", "aplpay", "visa", "authorized",
                                  "on", "withdrawal", "ach", "pp", "point", "of", "sale"]
        while tokens.count > 1, let f = tokens.first, noise.contains(f) { tokens.removeFirst() }
        let phrase = Phrase(text)
        // who was paid is at the end of these, so the whole text is the key
        let whole = phrase.has(peopleWords + ["transfer", "xfer", "check.", "payment to", "bill pay", "wire."])
        return (whole ? tokens : Array(tokens.prefix(2))).joined(separator: " ")
    }

    /// Whether one decision can safely cover the others with the same key. Checks all read "CHECK".
    static func canMakeRule(_ t: Transaction) -> Bool {
        let key = merchantKey(t.text)
        return key.count >= 3 && !["check", "deposit", "withdrawal", "debit", "credit", "payment", "no description", "mobile deposit",
                                   "purchase", "zelle", "venmo", "paypal"].contains(key)
    }
}
