// swift-tools-version:5.9
// Only for testing the logic (`swift test`). The app itself is built from project.yml.
import PackageDescription

let package = Package(
    name: "TallyCore",
    platforms: [.macOS(.v13), .iOS(.v17)],
    targets: [
        .target(name: "TallyCore", path: "Tally/Core"),
        .testTarget(name: "TallyCoreTests", dependencies: ["TallyCore"], path: "Tests"),
    ]
)
