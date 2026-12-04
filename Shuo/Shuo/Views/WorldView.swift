import SceneKit
import SwiftUI

/// The 3D street on screen.
struct WorldCanvas: UIViewRepresentable {
    let world: World
    let running: Bool

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView()
        view.scene = world.scene
        view.pointOfView = world.cameraNode
        view.delegate = world
        view.rendersContinuously = true
        view.isPlaying = running
        view.antialiasingMode = .multisampling2X
        view.preferredFramesPerSecond = 60
        view.backgroundColor = .black
        return view
    }

    func updateUIView(_ view: SCNView, context: Context) {
        view.isPlaying = running
    }
}

/// A thumb stick: drag anywhere on it to walk.
struct Joystick: View {
    /// -1...1 each way: x right, y down the screen.
    let onMove: (CGSize) -> Void
    @State private var knob: CGSize = .zero

    private let reach: CGFloat = 46

    var body: some View {
        ZStack {
            Circle().fill(.ultraThinMaterial)
            Circle().strokeBorder(Color.white.opacity(0.5), lineWidth: 1)
            Circle()
                .fill(Color.white.opacity(0.92))
                .frame(width: 58, height: 58)
                .shadow(radius: 3)
                .offset(knob)
        }
        .frame(width: 140, height: 140)
        .contentShape(Circle())
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { drag in
                    var t = drag.translation
                    let length = (t.width * t.width + t.height * t.height).squareRoot()
                    if length > reach {
                        t = CGSize(width: t.width / length * reach, height: t.height / length * reach)
                    }
                    knob = t
                    onMove(CGSize(width: t.width / reach, height: t.height / reach))
                }
                .onEnded { _ in
                    knob = .zero
                    onMove(.zero)
                }
        )
        .accessibilityLabel("Walk")
    }
}

/// The game: walk the street of a district, go up to people and deal with them in Mandarin.
struct WorldView: View {
    @Binding var tab: RootView.Tab
    @EnvironmentObject private var study: Study
    @EnvironmentObject private var city: City
    @StateObject private var world = World()
    @AppStorage("worldDistrict") private var districtID = ""
    @State private var visible = false
    @State private var showNotebook = false
    @State private var playing: Errand?
    @State private var showStrangers = false
    @State private var flash: String?

    private var districtIndex: Int {
        let all = CityMap.shared.districts
        if let i = all.firstIndex(where: { $0.id == districtID }), city.isOpen(all[i]) { return i }
        return 0
    }

    private var district: District? {
        let all = CityMap.shared.districts
        return all.indices.contains(districtIndex) ? all[districtIndex] : nil
    }

    private var setup: WorldSetup {
        WorldSetup(districtIndex: districtIndex, today: city.errands, done: city.doneToday.sorted(), stars: city.stars,
                   strangers: min(3, study.dueCount), collected: city.collected.sorted(), day: city.day,
                   opened: city.opened.sorted())
    }

    /// Today's next errand, and where it is.
    private var nextErrand: (errand: Errand, place: District)? {
        guard let errand = city.todaysErrands.first(where: { !city.doneToday.contains($0.id) }),
              let place = CityMap.shared.districts.first(where: { $0.scenes.contains(errand) }) else { return nil }
        return (errand, place)
    }

    var body: some View {
        ZStack {
            WorldCanvas(world: world, running: visible && !showNotebook)
                .ignoresSafeArea(edges: .top)
            VStack(spacing: 8) {
                hud
                if let flash {
                    Text(flash)
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .background(.regularMaterial, in: Capsule())
                        .transition(.opacity)
                }
                Spacer()
                HStack(alignment: .bottom) {
                    Joystick { move in
                        world.input = SIMD2(Float(move.width), Float(move.height))
                    }
                    Spacer()
                    if let near = world.near { action(for: near) }
                }
                .padding(.horizontal, 18)
                .padding(.bottom, 14)
            }
        }
        .onAppear {
            visible = true
            city.beginDayIfNeeded()
            world.onCollect = { id in
                City.shared.collect(id)
                Haptic.tap()
                show("🧧 +1 元")
            }
            world.apply(setup)
            // TEMPORARY, for screenshots
            let d = UserDefaults.standard
            if d.bool(forKey: "debugSeed") { city.seedForScreenshots(); study.seedForScreenshots(); world.apply(setup) }
            if d.object(forKey: "debugZ") != nil { world.debugPlace(x: d.float(forKey: "debugX"), z: d.float(forKey: "debugZ")) }
            if d.bool(forKey: "debugTalk"), let spot = world.debugSpot(0), case .errand(let errand) = spot.kind {
                world.closeIn(on: spot)
                playing = errand
            }
            if d.bool(forKey: "debugNotebook") { showNotebook = true }
        }
        .onDisappear {
            visible = false
            world.input = SIMD2(0, 0)
        }
        .onChange(of: setup) { world.apply(setup) }
        .onChange(of: tab) { showNotebook = false }
        .sheet(item: $playing, onDismiss: { world.stepBack() }) { errand in
            NavigationStack { ErrandView(scene: errand) }
                .presentationDetents([.fraction(0.7), .large])
                .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $showStrangers, onDismiss: { world.stepBack() }) {
            NavigationStack { StrangersView() }
                .presentationDetents([.fraction(0.7), .large])
                .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $showNotebook) { CityView(tab: $tab) }
    }

    // MARK: Heads-up display

    private var hud: some View {
        VStack(spacing: 6) {
            HStack(spacing: 8) {
                if let district {
                    Text("\(district.emoji) \(district.zh) \(district.name)")
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .background(.regularMaterial, in: Capsule())
                }
                Spacer(minLength: 0)
                HStack(spacing: 10) {
                    Label("\(city.totalStars)", systemImage: "star.fill").foregroundStyle(.yellow)
                    Text("\(city.coins) 元").foregroundStyle(.orange)
                }
                .font(.subheadline.weight(.bold).monospacedDigit())
                .padding(.horizontal, 12).padding(.vertical, 8)
                .background(.regularMaterial, in: Capsule())
                Button { showNotebook = true } label: {
                    Image(systemName: "book.closed.fill")
                        .font(.subheadline)
                        .padding(9)
                        .background(.regularMaterial, in: Circle())
                }
                .accessibilityLabel("Notebook")
            }
            HStack {
                Text(goalLine)
                    .font(.caption.weight(.medium))
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(.regularMaterial, in: Capsule())
                Spacer(minLength: 0)
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 6)
    }

    private var goalLine: String {
        guard let next = nextErrand else {
            return city.errands.isEmpty ? "Walk about and talk to people" : "Today's errands are done. Anyone will still talk to you."
        }
        if next.place.id == district?.id {
            return "❗ \(next.errand.title): find \(next.errand.personEmoji) on this street"
        }
        return "❗ \(next.errand.title): in \(next.place.name)"
    }

    // MARK: What you can do here

    @ViewBuilder private func action(for spot: WorldSpot) -> some View {
        switch spot.kind {
        case .errand(let errand):
            ActionButton(title: "Talk", detail: errand.title, emoji: errand.personEmoji) {
                world.closeIn(on: spot)
                playing = errand
            }
        case .stranger:
            ActionButton(title: "Help", detail: "They need a phrase", emoji: "🙋") {
                world.closeIn(on: spot)
                showStrangers = true
            }
        case .gate(let other):
            if city.isOpen(other) {
                ActionButton(title: "Go", detail: other.name, emoji: other.emoji) { districtID = other.id }
            } else if city.canOpen(other) {
                ActionButton(title: "Move in · \(other.cost) 元", detail: other.name, emoji: other.emoji) {
                    city.open(other)
                    if city.isOpen(other) { districtID = other.id }
                }
            } else {
                let missing = city.errandsMissing(for: other)
                ActionButton(title: "Locked",
                             detail: missing > 0 ? "\(missing) more \(missing == 1 ? "errand" : "errands") here first"
                                                 : "\(other.cost) 元 (you have \(city.coins))",
                             emoji: "🔒", enabled: false) {}
            }
        case .home:
            ActionButton(title: "Home", detail: "Notebook and practice", emoji: "🏠") { showNotebook = true }
        }
    }

    private func show(_ text: String) {
        withAnimation { flash = text }
        Task {
            try? await Task.sleep(nanoseconds: 1_400_000_000)
            if flash == text { withAnimation { flash = nil } }
        }
    }
}

/// The one big button for whatever the player is standing next to.
private struct ActionButton: View {
    let title: String
    let detail: String
    let emoji: String
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Text(emoji).font(.system(size: 30))
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.headline)
                    Text(detail).font(.caption).lineLimit(2).multilineTextAlignment(.leading)
                }
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: 210, alignment: .leading)
            .background(enabled ? Color.accentColor : Color.gray, in: RoundedRectangle(cornerRadius: 20))
            .shadow(radius: 4)
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }
}
