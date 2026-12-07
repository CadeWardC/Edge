import SwiftUI

@main
struct BacktalkApp: App {
    @StateObject private var studio = Studio()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(studio)
                .tint(.purple)
        }
    }
}
