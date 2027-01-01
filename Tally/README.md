# Tally: where the month went

An iPhone app that reads the CSV files from your bank accounts and credit cards and shows, for each month, what came
in, what you spent, what was left, and where it went. Nothing leaves the phone: there is no bank login and no network
code.

## Nothing is counted twice

Buying something with a card and then paying the card off puts the same money in two files. Tally counts the purchase
and leaves out the payment:

- **By its words:** "CHASE CREDIT CRD AUTOPAY", "Online Transfer to SAV" and the like, and "PAYMENT THANK YOU" on a card.
- **By its other side:** when only one side is clear, the same amount on another account within five days is the rest
  of it. Import all accounts together so both sides are there.
- **Refunds** come off the category they were spent in; they are not income.
- **Card not imported:** the month says so, because what was bought with that card is missing.
- **Overlapping files:** lines that are already there are skipped.

What was left out is listed at the bottom of the month. Tap any transaction to change what it is, for it alone or for
everything from the same place. Money sent to people (Zelle, Venmo) counts as spending. Transfers to a broker are left
out.

## Left to spend

Set how much you want to save each month and Tally shows what is left to spend: income, less the goal, less what you
spent, and how much that is per day. Until the month's pay is all in, it can count on an expected income instead. A
month that is over shows whether you met the goal. Moving money to a savings account is not spending, so it does not
use up the budget.

## Files it reads

Any CSV with a date, a description and an amount (or separate columns for money in and out). Written for the exports of
Chase, American Express, Discover, Capital One, Citi, Bank of America, Wells Fargo and Apple Card. The import screen
shows how each file was read; the columns and the direction of the money can be corrected there.

## Build

Every push to `Tally/` tests the logic and builds `Tally-unsigned.ipa` into a `tally-build-N` release. Sign it while
installing with AltStore, SideStore or Sideloadly, or install it with TrollStore.

Locally: `swift test` for the logic, `brew install xcodegen && xcodegen generate && open Tally.xcodeproj` for the app.
`-demo` as a launch argument of a debug build fills it with made-up statements.

- `Tally/Core`: reading files (`Statement`, `Fields`), sorting them (`Classifier`), the sums (`Ledger`). No UI.
- `Tests`: each bank's format and the double counting, with made-up transactions. Never commit a real statement.
