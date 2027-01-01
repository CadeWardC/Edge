#if DEBUG
import Foundation

/// Made-up statements for screenshots (`-demo`), read the same way as real files. Never saved.
@MainActor
enum Demo {
    static func fill(_ store: Store) {
        var bank = "Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n"
        var card = "Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n"
        var other = "Date,Description,Amount\n"
        for (i, m) in ["08", "09", "10", "11", "12"].enumerated() {
            let pay = 2450 + i * 20
            let food = [212, 180, 244, 198, 263][i]
            let shop = [140, 95, 180, 420, 388][i]
            bank += """
            CREDIT,\(m)/01/2026,ACME CORP PAYROLL PPD ID: 1,\(pay).00,ACH_CREDIT,,
            CREDIT,\(m)/15/2026,ACME CORP PAYROLL PPD ID: 1,\(pay).00,ACH_CREDIT,,
            DEBIT,\(m)/02/2026,OAKWOOD APARTMENTS WEB PMT,-1650.00,ACH_DEBIT,,
            DEBIT,\(m)/04/2026,Online Transfer to SAV ...9876,-400.00,ACCT_XFER,,
            DEBIT,\(m)/09/2026,CITY ELECTRIC PAYMENT,-\(70 + i * 6).18,ACH_DEBIT,,
            DEBIT,\(m)/18/2026,Zelle payment to Sam Lee,-60.00,QUICKPAY_DEBIT,,
            DEBIT,\(m)/26/2026,Payment to Chase card ending in 4321,-\(food + shop + 161).49,LOAN_PMT,,
            DEBIT,\(m)/27/2026,AMERICAN EXPRESS ACH PMT M12,-90.00,ACH_DEBIT,,

            """
            card += """
            \(m)/05/2026,\(m)/06/2026,TRADER JOE S #123,Groceries,Sale,-\(food).40,
            \(m)/07/2026,\(m)/08/2026,NETFLIX.COM,Bills & Utilities,Sale,-15.49,
            \(m)/08/2026,\(m)/09/2026,AMAZON MKTPL*AB1,Shopping,Sale,-\(shop).25,
            \(m)/12/2026,\(m)/13/2026,GEICO *AUTOPAY,Bills & Utilities,Sale,-96.00,
            \(m)/14/2026,\(m)/15/2026,SHELL OIL 5744,Gas,Sale,-49.35,
            \(m)/27/2026,\(m)/27/2026,Payment Thank You-Mobile,,Payment,\(food + shop + 161).49,

            """
            other += """
            \(m)/06/2026,CHIPOTLE 1234 AUSTIN TX,16.75
            \(m)/11/2026,BLUE BOTTLE COFFEE,\(9 + i).50
            \(m)/19/2026,JUNIPER RESTAURANT,\(44 + i * 3).00
            \(m)/22/2026,CVS/PHARMACY #0881,18.20
            \(m)/28/2026,AUTOPAY PAYMENT - THANK YOU,-90.00

            """
        }
        let files = [("Checking.csv", bank, AccountKind.bank), ("Chase4321_Activity.csv", card, .card), ("Amex.csv", other, .card)]
        let pending = files.compactMap { name, text, kind in
            (try? Statement(fileName: name, text: text)).map {
                PendingFile(statement: $0, kind: kind, flip: false, accountID: nil, newName: $0.suggestedName)
            }
        }
        if CommandLine.arguments.contains("-import") {
            store.batch = ImportBatch(files: pending)
            return
        }
        store.add(pending)
        store.fixedToday = Day(year: 2026, month: 12, day: 20)
        store.set(plan: Plan(save: 1500_00, expectedIncome: nil))
        if CommandLine.arguments.contains("-transactions") { store.tab = .transactions }
        if CommandLine.arguments.contains("-accounts") { store.tab = .accounts }
    }
}
#endif
