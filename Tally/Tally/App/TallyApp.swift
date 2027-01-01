import SwiftUI
import UniformTypeIdentifiers

@main
struct TallyApp: App {
    @StateObject private var store = Store()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                // CSV files shared from Files, Safari or a bank's app
                .onOpenURL { store.open([$0]) }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        TabView(selection: $store.tab) {
            MonthView()
                .tabItem { Label("Month", systemImage: "chart.bar.xaxis") }
                .tag(Store.Tab.month)
            NavigationStack { TransactionsView(scope: .everything) }
                .tabItem { Label("Transactions", systemImage: "list.bullet") }
                .tag(Store.Tab.transactions)
            AccountsView()
                .tabItem { Label("Accounts", systemImage: "creditcard") }
                .tag(Store.Tab.accounts)
        }
        .tint(Theme.income)
        .fileImporter(isPresented: $store.choosingFiles,
                      allowedContentTypes: [.commaSeparatedText, .tabSeparatedText, .plainText],
                      allowsMultipleSelection: true) { result in
            switch result {
            case .success(let urls): store.open(urls)
            case .failure(let error): store.message = error.localizedDescription
            }
        }
        .sheet(item: $store.batch) { batch in
            ImportView(files: batch.files, failed: batch.failed).environmentObject(store)
        }
        .alert("Tally", isPresented: Binding(get: { store.message != nil }, set: { if !$0 { store.message = nil } })) {
            Button("OK") {}
        } message: {
            Text(store.message ?? "")
        }
    }
}
