import XCTest
@testable import TallyCore

// the Objective-C runtime has a Category too
private typealias Category = TallyCore.Category

final class TallyCoreTests: XCTestCase {
    // MARK: Files as the banks write them (made-up transactions)

    let chaseBank = """
    Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #
    DEBIT,01/28/2026,"Payment to Chase card ending in 4321 01/28",-250.00,LOAN_PMT,3000.00,,
    DEBIT,01/20/2026,"AMERICAN EXPRESS ACH PMT    M1234 WEB ID: 2005032111",-100.00,ACH_DEBIT,3250.00,,
    CREDIT,01/15/2026,"ACME CORP PAYROLL PPD ID: 123",2000.00,ACH_CREDIT,3350.00,,
    DEBIT,01/10/2026,"Online Transfer to SAV ...9876 transaction#: 111",-300.00,ACCT_XFER,1350.00,,
    DEBIT,01/05/2026,"CITY POWER ELECTRIC PAYMENT",-80.00,ACH_DEBIT,1650.00,,
    DEBIT,01/02/2026,"Zelle payment to John Smith 222",-50.00,QUICKPAY_DEBIT,1730.00,,
    """
    let chaseCard = """
    Transaction Date,Post Date,Description,Category,Type,Amount,Memo
    01/29/2026,01/29/2026,Payment Thank You-Mobile,,Payment,250.00,
    01/12/2026,01/13/2026,TRADER JOE S #123,Groceries,Sale,-150.00,
    01/14/2026,01/15/2026,GEICO *AUTOPAY,Bills & Utilities,Sale,-90.00,
    01/16/2026,01/17/2026,AMAZON MKTPL*AB1,Shopping,Return,20.00,
    """
    let amex = "Date,Description,Amount\r\n01/21/2026,AUTOPAY PAYMENT - THANK YOU,-100.00\r\n01/08/2026,\"CHIPOTLE 1234, AUSTIN\",15.50\r\n01/09/2026,SHELL OIL 5744,40.00\r\n"

    private func month(_ files: [(String, String, AccountKind)]) throws -> (Ledger, MonthSummary) {
        var ledger = Ledger()
        for (name, text, kind) in files {
            let s = try Statement(fileName: name, text: text)
            XCTAssertEqual(s.guessedKind, kind, name)
            let account = Account(name: name, kind: kind)
            ledger.accounts.append(account)
            let reading = s.read(as: kind)
            XCTAssertEqual(reading.unread, 0, name)
            _ = ledger.add(reading.drafts, to: account.id)
        }
        return (ledger, sum(ledger))
    }

    private func sum(_ ledger: Ledger, _ month: Month = Month(year: 2026, month: 1)) -> MonthSummary {
        MonthSummary(month: month, transactions: ledger.transactions, verdicts: ledger.verdicts(), accounts: ledger.accounts)
    }

    private func read(_ text: String, _ kind: AccountKind) throws -> [Int] {
        try Statement(fileName: "x.csv", text: text).read(as: kind).drafts.map(\.cents)
    }

    private func category(_ text: String, type: String = "", bank: String = "", inward: Bool = false, _ kind: AccountKind = .bank) -> Category {
        Classifier.judge(text: text, type: type, bankCategory: bank, inward: inward, kind: kind).category
    }

    // MARK: The point of the app

    func testNothingIsCountedTwice() throws {
        let (ledger, m) = try month([("bank.csv", chaseBank, .bank), ("card.csv", chaseCard, .card), ("activity.csv", amex, .card)])
        XCTAssertEqual(m.income, 2000_00)
        // 80 power + 50 Zelle + 150 groceries + 90 insurance - 20 refund + 15.50 + 40
        XCTAssertEqual(m.spending, 405_50)
        XCTAssertEqual(m.net, 1594_50)
        XCTAssertEqual(m.leftOutCount, 5)
        XCTAssertEqual(m.unmatchedCardPayments, 0)
        XCTAssertEqual(m.spendingLines.reduce(0) { $0 + $1.cents }, m.spending)
        let paid = ledger.transactions.first { $0.text.contains("Chase card") }!
        XCTAssertNotNil(ledger.verdicts()[paid.id]?.partner)
    }

    func testPaymentToACardThatIsNotImported() throws {
        let (_, m) = try month([("bank.csv", chaseBank, .bank), ("activity.csv", amex, .card)])
        XCTAssertEqual(m.unmatchedCardPayments, 250_00)
    }

    func testVaguePaymentIsFoundByItsAmount() throws {
        let bank = "Date,Description,Amount,Balance\n01/20/2026,CHECK 1001,-100.00,5.00\n01/22/2026,CHECK 1002,-70.00,5.00\n"
        let (_, m) = try month([("bank.csv", bank, .bank), ("activity.csv", amex, .card)])
        XCTAssertEqual(m.spending, 70_00 + 55_50)
    }

    func testTransferBetweenTwoBanks() throws {
        let a = "Date,Description,Amount,Balance\n01/20/2026,ACH WITHDRAWAL ALLY,-500.00,5.00\n"
        let b = "Date,Description,Amount,Balance\n01/22/2026,ACH DEPOSIT FROM OTHER BANK,500.00,5.00\n01/22/2026,INTEREST PAID,3.00,8.00\n"
        let (_, m) = try month([("a.csv", a, .bank), ("b.csv", b, .bank)])
        XCTAssertEqual(m.income, 3_00)
        XCTAssertEqual(m.spending, 0)
        XCTAssertEqual(m.leftOutCount, 2)
    }

    func testCardPaymentDoesNotSwallowIncome() throws {
        let a = "Date,Description,Amount,Balance\n01/20/2026,CAPITAL ONE CRCARDPMT,-500.00,5.00\n"
        let b = "Date,Description,Amount,Balance\n01/21/2026,MOBILE DEPOSIT,500.00,5.00\n"
        let (_, m) = try month([("a.csv", a, .bank), ("b.csv", b, .bank)])
        XCTAssertEqual(m.income, 500_00)
        XCTAssertEqual(m.unmatchedCardPayments, 500_00)
    }

    func testImportingAgainAddsNothing() throws {
        var (ledger, before) = try month([("bank.csv", chaseBank, .bank)])
        let again = try Statement(fileName: "bank.csv", text: chaseBank).read(as: .bank).drafts
        XCTAssertEqual(ledger.add(again, to: ledger.accounts[0].id), Ledger.Added(new: 0, known: 6))
        XCTAssertEqual(sum(ledger), before)
        // two equal lines in one file are two purchases
        let twice = Array(repeating: Draft(day: Day(year: 2026, month: 1, day: 3)!, text: "COFFEE", cents: -400, type: "", bankCategory: ""), count: 2)
        XCTAssertEqual(ledger.add(twice, to: ledger.accounts[0].id).new, 2)
        XCTAssertEqual(ledger.add(twice, to: ledger.accounts[0].id).new, 0)
        XCTAssertEqual(sum(ledger).spendingLines.first { $0.category == .dining }?.cents, 800)
    }

    func testChoicesAndRules() throws {
        var (ledger, _) = try month([("activity.csv", amex, .card)])
        let i = ledger.transactions.firstIndex { $0.text.contains("CHIPOTLE") }!
        ledger.rules[Classifier.ruleKey(ledger.transactions[i])] = .gifts
        XCTAssertEqual(ledger.verdicts()[ledger.transactions[i].id]?.category, .gifts)
        ledger.transactions[i].chosen = .ignored
        XCTAssertEqual(ledger.verdicts()[ledger.transactions[i].id]?.category, .ignored)
        XCTAssertEqual(Classifier.merchantKey("SQ *BLUE BOTTLE COFFEE 12"), "blue bottle")
        XCTAssertEqual(Classifier.merchantKey("Zelle payment to John Smith 222"), "zelle payment to john smith")
    }

    // MARK: The savings goal

    func testLeftToSpend() throws {
        let (_, m) = try month([("bank.csv", chaseBank, .bank), ("card.csv", chaseCard, .card), ("activity.csv", amex, .card)])
        let plan = Plan(save: 500_00, expectedIncome: 4000_00)
        // running: 4000 expected - 500 saved - 405.50 spent, 12 days with today
        let now = Budget(plan: plan, summary: m, today: Day(year: 2026, month: 1, day: 20)!)
        XCTAssertEqual(now.left, 3094_50)
        XCTAssertEqual(now.daysLeft, 12)
        XCTAssertEqual(now.perDay, 257_87)
        XCTAssertTrue(now.usesExpected)
        // over: only what really came in counts
        let past = Budget(plan: plan, summary: m, today: Day(year: 2026, month: 2, day: 1)!)
        XCTAssertEqual(past.left, 1094_50)
        XCTAssertNil(past.daysLeft)
        XCTAssertNil(past.perDay)
        // a goal that cannot be met
        let steep = Budget(plan: Plan(save: 3000_00), summary: m, today: Day(year: 2026, month: 1, day: 31)!)
        XCTAssertEqual(steep.left, -1405_50)
        XCTAssertEqual(steep.daysLeft, 1)
        XCTAssertNil(steep.perDay)
        XCTAssertEqual(steep.used, 1)
    }

    func testDataSavedBeforeTheGoalStillOpens() throws {
        let old = Data(#"{"accounts":[],"transactions":[],"rules":{}}"#.utf8)
        XCTAssertNil(try JSONDecoder().decode(Ledger.self, from: old).plan)
    }

    // MARK: Other banks

    func testCapitalOneCard() throws {
        let s = try Statement(fileName: "x.csv", text: "Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-01-03,2026-01-04,1234,KROGER,Groceries,25.10,\n2026-01-05,2026-01-05,1234,CAPITAL ONE MOBILE PYMT,Payment/Credit,,25.10\n")
        XCTAssertEqual(s.guessedKind, .card)
        XCTAssertEqual(s.read(as: .card).drafts.map(\.cents), [-2510, 2510])
    }

    func testCapitalOne360HasNoSigns() throws {
        XCTAssertEqual(try read("Account Number,Transaction Description,Transaction Date,Transaction Type,Transaction Amount,Balance\n1,Withdrawal from ACME,01/03/26,Debit,10.00,5\n1,Deposit from JOB,01/04/26,Credit,20.00,25\n", .bank), [-1000, 2000])
    }

    func testBankOfAmericaSummaryAboveTheHeader() throws {
        let s = try Statement(fileName: "stmt.csv", text: "Description,,Summary Amt.\nBeginning balance as of 01/01/2026,,\"1,000.00\"\n\nDate,Description,Amount,Running Bal.\n01/01/2026,Beginning balance as of 01/01/2026,,\"1,000.00\"\n01/02/2026,\"RENT, JAN\",\"-1,250.75\",\"-250.75\"\n")
        let r = s.read(as: .bank)
        XCTAssertEqual(r.drafts.map(\.cents), [-125075])
        XCTAssertEqual(r.drafts[0].text, "RENT, JAN")
        XCTAssertEqual(r.unread, 0)
        XCTAssertEqual(s.guessedKind, .bank)
    }

    func testWellsFargoHasNoHeader() throws {
        XCTAssertEqual(try read("\"01/05/2026\",\"-45.00\",\"*\",\"\",\"GROCERY OUTLET\"\n\"01/06/2026\",\"100.00\",\"*\",\"\",\"DEPOSIT\"\n", .bank), [-4500, 10000])
    }

    func testDiscoverWithoutAPaymentIsTurnedRound() throws {
        XCTAssertEqual(try read("Trans. Date,Post Date,Description,Amount,Category\n01/05/2026,01/06/2026,TARGET,45.00,Merchandise\n01/06/2026,01/06/2026,SHELL,30.00,Gasoline\n", .card), [-4500, -3000])
    }

    func testAppleCard() throws {
        XCTAssertEqual(try read("Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By\n01/05/2026,01/06/2026,ACH DEPOSIT INTERNET TRANSFER,Ach Deposit,Payment,Payment,-60.00,A\n01/06/2026,01/07/2026,APPLE STORE,Apple,Other,Purchase,30.00,A\n", .card), [6000, -3000])
    }

    func testEuropeanFile() throws {
        let s = try Statement(fileName: "x.csv", text: "Booking Date;Payee;Amount\n31.01.2026;Bäckerei;-1.234,50\n02.01.2026;Lohn;2.000,00\n")
        let d = s.read(as: .bank).drafts
        XCTAssertEqual(d.map(\.cents), [-123450, 200000])
        XCTAssertEqual(d[1].day, Day(year: 2026, month: 1, day: 2))
    }

    func testPendingLinesWait() throws {
        let r = try Statement(fileName: "x.csv", text: "Date,Description,Amount,Status\n2026-01-02,A,-1.00,Pending\n2026-01-02,B,-2.00,Posted\n").read(as: .bank)
        XCTAssertEqual(r.drafts.count, 1)
        XCTAssertEqual(r.pending, 1)
    }

    func testNames() throws {
        let s = try Statement(fileName: "Chase1234_Activity20260101_20260131_20260201.CSV", text: chaseCard)
        XCTAssertEqual(s.stem, "Chase1234 Activity")
        XCTAssertEqual(s.suggestedName, "Chase1234")
        XCTAssertEqual(try Statement(fileName: "activity (1).csv", text: amex).suggestedName, "Credit card")
    }

    // MARK: Cells

    func testAmounts() {
        let cases: [(String, Int?)] = [("$1,234.50", 123450), ("(12.00)", -1200), ("-3", -300), ("12,50 €", 1250), ("1,234", 123400),
                                       ("45.00 CR", 4500), ("45.00-", -4500), ("\u{2212}5.5", -550), ("USD 7.00", 700), ("", nil),
                                       ("01/02/2026", nil), ("pending", nil), ("1.234.567,89", 123456789), (".5", 50), ("- $20.00", -2000)]
        for (s, want) in cases { XCTAssertEqual(Fields.cents(s), want, s) }
    }

    func testDates() {
        let d = Day(year: 2026, month: 3, day: 4)
        for s in ["03/04/2026", "3/4/26", "2026-03-04", "2026-03-04T10:00:00Z", "20260304", "Mar 4, 2026", "4 March 2026", "Wed, Mar 4 2026", "2026-03-04 10:11"] {
            XCTAssertEqual(Fields.day(s, dayFirst: false), d, s)
        }
        XCTAssertEqual(Fields.day("04/03/2026", dayFirst: true), d)
        XCTAssertNil(Fields.day("02/30/2026", dayFirst: false))
        XCTAssertEqual(Day(year: 1970, month: 1, day: 1)?.serial, 0)
        XCTAssertEqual(Day(year: 2026, month: 3, day: 1)!.serial - Day(year: 2026, month: 2, day: 28)!.serial, 1)
    }

    // MARK: Words

    func testCardPaymentsFromTheBank() {
        for s in ["CHASE CREDIT CRD AUTOPAY", "CITI CARD ONLINE PAYMENT", "CITI AUTOPAY PAYMENT", "DISCOVER E-PAYMENT", "AMEX EPAYMENT ACH PMT",
                  "CAPITAL ONE MOBILE PMT", "APPLECARD GSBANK PAYMENT", "BANK OF AMERICA CREDIT CARD Bill Payment", "WF Credit Card AUTO PAY",
                  "BARCLAYCARD US CREDITCARD", "SYNCHRONY BANK PAYMENT"] {
            XCTAssertEqual(category(s), .cardPayment, s)
        }
    }

    func testThingsThatOnlyLookLikePaymentsOrTransfers() {
        let cases: [(String, Category)] = [
            ("CAPITAL ONE AUTO CARPAY", .loans), ("CHASE MORTGAGE PAYMENT", .housing), ("VERIZON WIRELESS PAYMENTS", .utilities),
            ("RECURRING VISA PAYMENT NETFLIX", .entertainment), ("PAYPAL INST XFER SPOTIFY", .entertainment), ("PAYPAL INST XFER ABC", .other),
            ("VENMO PAYMENT 123", .people), ("WIRE TRANSFER FEE", .fees), ("DEBIT CARD PURCHASE AT TARGET", .shopping),
            ("UBER EATS", .dining), ("UBER TRIP", .transport), ("COSTCO GAS #1", .transport), ("COSTCO WHSE #1", .groceries),
        ]
        for (s, want) in cases { XCTAssertEqual(category(s), want, s) }
        XCTAssertEqual(category("GEICO AUTOPAY", .card), .insurance)
        XCTAssertEqual(category("LATE PAYMENT FEE", .card), .fees)
    }

    func testIncoming() {
        XCTAssertEqual(category("AMAZON.COM SVCS PAYROLL", inward: true), .paycheck)
        XCTAssertEqual(category("IRS TREAS 310 TAX REF", inward: true), .otherIncome)
        XCTAssertEqual(category("INTEREST PAYMENT", inward: true), .interest)
        XCTAssertEqual(category("AMAZON REFUND", inward: true), .shopping)
        XCTAssertEqual(category("Online Transfer from CHK", inward: true), .transfer)
        XCTAssertEqual(category("CASHBACK BONUS REDEMPTION", inward: true, .card), .interest)
        XCTAssertEqual(category("INTERNET PAYMENT - THANK YOU", inward: true, .card), .cardPayment)
    }

    func testBankCategories() {
        XCTAssertEqual(category("XQZ 12", bank: "Food & Drink", .card), .dining)
        XCTAssertEqual(category("XQZ 12", bank: "Personal Care", .card), .personal)
        XCTAssertEqual(category("XQZ 12", bank: "", .card), .other)
    }
}
