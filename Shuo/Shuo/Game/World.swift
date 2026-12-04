import SceneKit
import UIKit

/// Something in the street the player can walk up to and use.
struct WorldSpot: Equatable {
    enum Kind {
        case errand(Errand)
        case stranger
        /// The way to another district.
        case gate(District)
        case home
    }

    let id: String
    let kind: Kind
    let node: SCNNode

    static func == (a: WorldSpot, b: WorldSpot) -> Bool { a.id == b.id }
}

/// Everything the street is built from. When any of it changes, the street is built again.
struct WorldSetup: Equatable {
    var districtIndex: Int
    var today: [String]
    var done: [String]
    var stars: [String: Int]
    var strangers: Int
    var collected: [String]
    var day: String
    var opened: [String]
}

/// The street of one district in 3D: buildings, the people of its errands, passers-by who need a phrase,
/// red envelopes to pick up, and the gates to the districts next door. The player walks it with the stick.
final class World: NSObject, ObservableObject, SCNSceneRendererDelegate {
    let scene = SCNScene()
    let cameraNode = SCNNode()

    /// What the player is standing next to.
    @Published private(set) var near: WorldSpot?
    /// Stick input, -1...1 each way (x right, y towards the camera).
    var input = SIMD2<Float>(0, 0)
    /// Called on the main thread with the id of a red envelope walked over.
    var onCollect: (@MainActor (String) -> Void)?

    private let root = SCNNode()
    private let player = SCNNode()
    private var playerFigure = SCNNode()
    private var spots: [WorldSpot] = []
    private var envelopes: [(id: String, node: SCNNode)] = []
    private var setup: WorldSetup?
    private var lastTime: TimeInterval = 0
    private var nearID: String?
    /// The person the camera closes in on while they are being talked to.
    private var focus: SCNNode?
    private var images: [String: UIImage] = [:]

    static let halfWidth: Float = 4.4
    static let halfLength: Float = 21
    private static let speed: Float = 5

    override init() {
        super.init()
        let camera = SCNCamera()
        camera.fieldOfView = 55
        camera.zFar = 140
        cameraNode.camera = camera
        cameraNode.simdPosition = SIMD3(0, 7, 27)
        scene.rootNode.addChildNode(cameraNode)

        let ambient = SCNLight()
        ambient.type = .ambient
        ambient.intensity = 650
        let ambientNode = SCNNode()
        ambientNode.light = ambient
        scene.rootNode.addChildNode(ambientNode)

        let sun = SCNLight()
        sun.type = .directional
        sun.intensity = 850
        sun.castsShadow = true
        sun.shadowRadius = 4
        sun.shadowColor = UIColor(white: 0, alpha: 0.35)
        sun.shadowMapSize = CGSize(width: 2048, height: 2048)
        let sunNode = SCNNode()
        sunNode.light = sun
        sunNode.eulerAngles = SCNVector3(-1.0, 0.6, 0)
        scene.rootNode.addChildNode(sunNode)

        scene.rootNode.addChildNode(root)
        playerFigure = figure(body: UIColor.systemBlue, face: "🙂")
        player.addChildNode(playerFigure)
        player.simdPosition = SIMD3(0, 0, 14.5)
        scene.rootNode.addChildNode(player)
    }

    // MARK: Building the street

    private struct Look {
        let sky: UIColor
        let ground: UIColor
        let street: UIColor
        let walls: [UIColor]
        let roof: UIColor
        let trees: Int
    }

    private static let looks: [Look] = [
        Look(sky: UIColor(red: 0.62, green: 0.80, blue: 0.95, alpha: 1), ground: UIColor(red: 0.62, green: 0.60, blue: 0.56, alpha: 1),
             street: UIColor(red: 0.78, green: 0.76, blue: 0.72, alpha: 1),
             walls: [UIColor(red: 0.93, green: 0.90, blue: 0.84, alpha: 1), UIColor(red: 0.80, green: 0.42, blue: 0.36, alpha: 1), UIColor(red: 0.86, green: 0.78, blue: 0.62, alpha: 1)],
             roof: UIColor(red: 0.30, green: 0.32, blue: 0.36, alpha: 1), trees: 4),
        Look(sky: UIColor(red: 0.98, green: 0.84, blue: 0.62, alpha: 1), ground: UIColor(red: 0.72, green: 0.62, blue: 0.48, alpha: 1),
             street: UIColor(red: 0.86, green: 0.78, blue: 0.64, alpha: 1),
             walls: [UIColor(red: 0.95, green: 0.72, blue: 0.35, alpha: 1), UIColor(red: 0.55, green: 0.75, blue: 0.50, alpha: 1), UIColor(red: 0.90, green: 0.50, blue: 0.40, alpha: 1)],
             roof: UIColor(red: 0.70, green: 0.22, blue: 0.18, alpha: 1), trees: 3),
        Look(sky: UIColor(red: 0.60, green: 0.86, blue: 0.92, alpha: 1), ground: UIColor(red: 0.45, green: 0.70, blue: 0.40, alpha: 1),
             street: UIColor(red: 0.84, green: 0.80, blue: 0.68, alpha: 1),
             walls: [UIColor(red: 0.92, green: 0.92, blue: 0.86, alpha: 1), UIColor(red: 0.70, green: 0.82, blue: 0.86, alpha: 1), UIColor(red: 0.94, green: 0.80, blue: 0.70, alpha: 1)],
             roof: UIColor(red: 0.25, green: 0.45, blue: 0.40, alpha: 1), trees: 14),
        Look(sky: UIColor(red: 0.70, green: 0.76, blue: 0.86, alpha: 1), ground: UIColor(red: 0.50, green: 0.52, blue: 0.58, alpha: 1),
             street: UIColor(red: 0.70, green: 0.72, blue: 0.76, alpha: 1),
             walls: [UIColor(red: 0.80, green: 0.84, blue: 0.90, alpha: 1), UIColor(red: 0.60, green: 0.66, blue: 0.78, alpha: 1), UIColor(red: 0.88, green: 0.86, blue: 0.80, alpha: 1)],
             roof: UIColor(red: 0.22, green: 0.26, blue: 0.36, alpha: 1), trees: 2),
        Look(sky: UIColor(red: 0.36, green: 0.30, blue: 0.52, alpha: 1), ground: UIColor(red: 0.42, green: 0.34, blue: 0.30, alpha: 1),
             street: UIColor(red: 0.60, green: 0.50, blue: 0.42, alpha: 1),
             walls: [UIColor(red: 0.62, green: 0.30, blue: 0.24, alpha: 1), UIColor(red: 0.86, green: 0.74, blue: 0.54, alpha: 1), UIColor(red: 0.50, green: 0.36, blue: 0.30, alpha: 1)],
             roof: UIColor(red: 0.20, green: 0.16, blue: 0.16, alpha: 1), trees: 5),
    ]

    /// A small repeatable random source, so a street looks the same every time it is built.
    private struct Dice {
        var state: UInt64
        mutating func next() -> Float {
            state = state &* 6364136223846793005 &+ 1442695040888963407
            return Float((state >> 33) % 10_000) / 10_000
        }
    }

    /// Builds the street for this state of the game (nothing happens when it is the same as before).
    func apply(_ new: WorldSetup) {
        guard new != setup else { return }
        let districts = CityMap.shared.districts
        guard districts.indices.contains(new.districtIndex) else { return }
        let old = setup
        setup = new
        if old?.districtIndex != new.districtIndex {
            // arriving from the district before, you come in at the near end; coming back, at the far end
            let cameBack = (old?.districtIndex ?? -1) > new.districtIndex
            player.simdPosition = SIMD3(0, 0, cameBack ? -17.5 : 14.5)
            cameraNode.simdPosition = player.simdPosition + SIMD3(0, 7, 9.5)
        }
        build(new, district: districts[new.districtIndex])
    }

    private func build(_ setup: WorldSetup, district: District) {
        for child in root.childNodes { child.removeFromParentNode() }
        spots = []
        envelopes = []
        let look = Self.looks[setup.districtIndex % Self.looks.count]
        var dice = Dice(state: UInt64(setup.districtIndex + 1) &* 7919)

        scene.background.contents = look.sky
        scene.fogColor = look.sky
        scene.fogStartDistance = 34
        scene.fogEndDistance = 70

        let ground = SCNNode(geometry: SCNPlane(width: 90, height: 110))
        ground.geometry?.firstMaterial?.diffuse.contents = look.ground
        ground.eulerAngles.x = -.pi / 2
        root.addChildNode(ground)
        let street = SCNNode(geometry: SCNPlane(width: CGFloat(Self.halfWidth * 2 + 1.6), height: CGFloat(Self.halfLength * 2 + 4)))
        street.geometry?.firstMaterial?.diffuse.contents = look.street
        street.eulerAngles.x = -.pi / 2
        street.position.y = 0.01
        root.addChildNode(street)

        // the people of this district's errands, each in front of their place
        for (i, errand) in district.scenes.enumerated() {
            let side: Float = i % 2 == 0 ? -1 : 1
            let z = 14 - Float(i) * 7
            root.addChildNode(building(at: SIMD3(side * 8, 0, z), facing: -side, wall: look.walls[i % look.walls.count],
                                       roof: look.roof, height: 3.2 + dice.next() * 1.6, sign: errand.placeEmoji))
            let person = figure(body: look.walls[(i + 1) % look.walls.count].darker(), face: errand.personEmoji)
            person.simdPosition = SIMD3(side * 3.5, 0, z)
            person.simdEulerAngles.y = side > 0 ? -.pi / 2 : .pi / 2
            root.addChildNode(person)
            if setup.today.contains(errand.id) {
                let mark = emojiNode(setup.done.contains(errand.id) ? "✅" : "❗", size: 0.8)
                mark.position.y = 2.75
                if !setup.done.contains(errand.id) { mark.runAction(Self.bob(0.25, 0.45)) }
                person.addChildNode(mark)
            } else if let stars = setup.stars[errand.id] {
                let mark = emojiNode(String(repeating: "⭐", count: 1), size: 0.45)
                mark.position.y = 2.5
                mark.opacity = stars > 0 ? 0.9 : 0
                person.addChildNode(mark)
            }
            spots.append(WorldSpot(id: "errand-" + errand.id, kind: .errand(errand), node: person))
        }

        // more buildings in the gaps, and trees and lanterns along the way
        for i in 0..<6 {
            for side in [Float(-1), 1] {
                let z = 17.5 - Float(i) * 7
                if (Int(side) > 0) == (i % 2 == 0) || i == 0 || i == 5 {
                    root.addChildNode(building(at: SIMD3(side * (8.5 + dice.next()), 0, z), facing: -side,
                                               wall: look.walls[(i + (side > 0 ? 1 : 2)) % look.walls.count], roof: look.roof,
                                               height: 2.6 + dice.next() * 2.4, sign: nil))
                }
            }
        }
        for _ in 0..<look.trees {
            let side: Float = dice.next() > 0.5 ? 1 : -1
            root.addChildNode(tree(at: SIMD3(side * (5.2 + dice.next() * 0.5), 0, (dice.next() * 2 - 1) * 19)))
        }
        for i in 0..<5 {
            root.addChildNode(lantern(at: SIMD3(i % 2 == 0 ? 5.0 : -5.0, 0, 17.5 - Float(i) * 7 - 3.5)))
        }

        // passers-by who need a phrase said for them
        for i in 0..<setup.strangers {
            let person = figure(body: UIColor.systemTeal, face: "🙋")
            let x: Float = i % 2 == 0 ? 1.6 : -1.8
            let z = 9 - Float(i) * 8
            person.simdPosition = SIMD3(x, 0, z)
            let stroll = SCNAction.sequence([
                .rotateTo(x: 0, y: 0, z: 0, duration: 0.3), .moveBy(x: 0, y: 0, z: 3.5, duration: 5), .wait(duration: 1.5),
                .rotateTo(x: 0, y: .pi, z: 0, duration: 0.3), .moveBy(x: 0, y: 0, z: -3.5, duration: 5), .wait(duration: 1.5),
            ])
            person.runAction(.repeatForever(stroll))
            let mark = emojiNode("💬", size: 0.6)
            mark.position.y = 2.6
            mark.runAction(Self.bob(0.15, 0.6))
            person.addChildNode(mark)
            root.addChildNode(person)
            spots.append(WorldSpot(id: "stranger-\(i)", kind: .stranger, node: person))
        }

        // red envelopes: a few 元 lying about, different every day
        var luck = Dice(state: UInt64(abs(setup.day.hashValueStable)) &+ UInt64(setup.districtIndex) &* 31)
        for i in 0..<5 {
            let id = "\(setup.day)-\(district.id)-\(i)"
            let position = SIMD3((luck.next() * 2 - 1) * 3.4, 0.55, (luck.next() * 2 - 1) * 18)
            guard !setup.collected.contains(id) else { continue }
            let node = emojiNode("🧧", size: 0.6)
            node.simdPosition = position
            node.runAction(Self.bob(0.18, 0.7))
            root.addChildNode(node)
            envelopes.append((id, node))
        }

        // the ways out: on to the next district at the far end, back (or home) at the near end
        let districts = CityMap.shared.districts
        if districts.indices.contains(setup.districtIndex + 1) {
            let next = districts[setup.districtIndex + 1]
            let node = gate(at: SIMD3(0, 0, -Self.halfLength - 0.5), sign: setup.opened.contains(next.id) ? next.emoji : "🔒")
            root.addChildNode(node)
            spots.append(WorldSpot(id: "gate-" + next.id, kind: .gate(next), node: node))
        }
        // (the near end is behind the camera, so what is there is a signpost at the side, not an arch)
        if setup.districtIndex > 0 {
            let before = districts[setup.districtIndex - 1]
            let node = signpost(at: SIMD3(-4.9, 0, Self.halfLength - 1), sign: before.emoji)
            root.addChildNode(node)
            spots.append(WorldSpot(id: "gate-" + before.id, kind: .gate(before), node: node))
        } else {
            let node = signpost(at: SIMD3(-4.9, 0, Self.halfLength - 1), sign: "🏠")
            root.addChildNode(node)
            spots.append(WorldSpot(id: "home", kind: .home, node: node))
        }
        nearID = "?"   // have the next frame announce again what the player is next to
    }

    // MARK: Pieces

    private func paint(_ geometry: SCNGeometry, _ color: UIColor) -> SCNNode {
        let material = SCNMaterial()
        material.diffuse.contents = color
        material.lightingModel = .lambert
        geometry.materials = [material]
        return SCNNode(geometry: geometry)
    }

    private func building(at position: SIMD3<Float>, facing: Float, wall: UIColor, roof: UIColor, height: Float, sign: String?) -> SCNNode {
        let node = SCNNode()
        node.simdPosition = position
        let body = paint(SCNBox(width: 5.4, height: CGFloat(height), length: 5.6, chamferRadius: 0.06), wall)
        body.position.y = height / 2
        body.castsShadow = true
        node.addChildNode(body)
        let top = paint(SCNPyramid(width: 6.2, height: 1.3, length: 6.4), roof)
        top.position.y = height
        node.addChildNode(top)
        let door = paint(SCNBox(width: 0.12, height: 1.9, length: 1.2, chamferRadius: 0), roof)
        door.simdPosition = SIMD3(facing * 2.7, 0.95, 0)
        node.addChildNode(door)
        for dz in [Float(-1.7), 1.7] {
            let window = paint(SCNBox(width: 0.1, height: 0.9, length: 0.9, chamferRadius: 0), UIColor(red: 0.75, green: 0.88, blue: 0.96, alpha: 1))
            window.simdPosition = SIMD3(facing * 2.71, min(height - 0.9, 1.9), dz)
            node.addChildNode(window)
        }
        if let sign {
            let board = emojiNode(sign, size: 1.7)
            board.simdPosition = SIMD3(facing * 3.0, min(height + 0.2, 3.3), 0)
            node.addChildNode(board)
        }
        return node
    }

    private func tree(at position: SIMD3<Float>) -> SCNNode {
        let node = SCNNode()
        node.simdPosition = position
        let trunk = paint(SCNCylinder(radius: 0.16, height: 1.4), UIColor(red: 0.45, green: 0.32, blue: 0.22, alpha: 1))
        trunk.position.y = 0.7
        node.addChildNode(trunk)
        let crown = paint(SCNSphere(radius: 0.95), UIColor(red: 0.30, green: 0.62, blue: 0.34, alpha: 1))
        crown.position.y = 2.0
        crown.castsShadow = true
        node.addChildNode(crown)
        return node
    }

    private func lantern(at position: SIMD3<Float>) -> SCNNode {
        let node = SCNNode()
        node.simdPosition = position
        let pole = paint(SCNCylinder(radius: 0.06, height: 2.6), UIColor.darkGray)
        pole.position.y = 1.3
        node.addChildNode(pole)
        let lamp = paint(SCNSphere(radius: 0.3), UIColor(red: 0.90, green: 0.16, blue: 0.14, alpha: 1))
        lamp.geometry?.firstMaterial?.emission.contents = UIColor(red: 0.6, green: 0.1, blue: 0.05, alpha: 1)
        lamp.position.y = 2.7
        node.addChildNode(lamp)
        return node
    }

    private func signpost(at position: SIMD3<Float>, sign: String) -> SCNNode {
        let node = SCNNode()
        node.simdPosition = position
        let pole = paint(SCNCylinder(radius: 0.08, height: 2.0), UIColor(red: 0.45, green: 0.32, blue: 0.22, alpha: 1))
        pole.position.y = 1.0
        node.addChildNode(pole)
        let board = emojiNode(sign, size: 1.5)
        board.position.y = 2.5
        board.runAction(Self.bob(0.12, 0.8))
        node.addChildNode(board)
        return node
    }

    private func gate(at position: SIMD3<Float>, sign: String) -> SCNNode {
        let node = SCNNode()
        node.simdPosition = position
        let red = UIColor(red: 0.78, green: 0.14, blue: 0.12, alpha: 1)
        for x in [Float(-3.6), 3.6] {
            let pillar = paint(SCNCylinder(radius: 0.3, height: 4.4), red)
            pillar.simdPosition = SIMD3(x, 2.2, 0)
            node.addChildNode(pillar)
        }
        let beam = paint(SCNBox(width: 9, height: 0.5, length: 0.8, chamferRadius: 0.1), red)
        beam.position.y = 4.4
        node.addChildNode(beam)
        let cap = paint(SCNBox(width: 10, height: 0.25, length: 1.3, chamferRadius: 0.1), UIColor(red: 0.20, green: 0.22, blue: 0.26, alpha: 1))
        cap.position.y = 4.85
        node.addChildNode(cap)
        let board = emojiNode(sign, size: 1.5)
        board.position.y = 3.3
        node.addChildNode(board)
        return node
    }

    /// A person: a rounded body with an emoji face that always looks at the camera.
    private func figure(body: UIColor, face: String) -> SCNNode {
        let node = SCNNode()
        let torso = paint(SCNCapsule(capRadius: 0.34, height: 1.2), body)
        torso.position.y = 0.6
        torso.castsShadow = true
        node.addChildNode(torso)
        let head = emojiNode(face, size: 1.0)
        head.position.y = 1.6
        node.addChildNode(head)
        return node
    }

    private func emojiNode(_ emoji: String, size: CGFloat) -> SCNNode {
        let plane = SCNPlane(width: size, height: size)
        let material = SCNMaterial()
        material.diffuse.contents = image(of: emoji)
        material.lightingModel = .constant
        material.isDoubleSided = true
        material.blendMode = .alpha
        material.writesToDepthBuffer = false
        plane.materials = [material]
        let node = SCNNode(geometry: plane)
        node.constraints = [SCNBillboardConstraint()]
        node.renderingOrder = 10
        node.castsShadow = false
        return node
    }

    private func image(of emoji: String) -> UIImage {
        if let made = images[emoji] { return made }
        let side: CGFloat = 160
        let format = UIGraphicsImageRendererFormat()
        format.opaque = false
        format.scale = 1
        let made = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).image { _ in
            let text = emoji as NSString
            let attributes: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: side * 0.8)]
            let size = text.size(withAttributes: attributes)
            text.draw(at: CGPoint(x: (side - size.width) / 2, y: (side - size.height) / 2), withAttributes: attributes)
        }
        images[emoji] = made
        return made
    }

    private static func bob(_ height: CGFloat, _ time: TimeInterval) -> SCNAction {
        let up = SCNAction.moveBy(x: 0, y: height, z: 0, duration: time)
        up.timingMode = .easeInEaseOut
        let down = SCNAction.moveBy(x: 0, y: -height, z: 0, duration: time)
        down.timingMode = .easeInEaseOut
        return .repeatForever(.sequence([up, down]))
    }

    // TEMPORARY, for screenshots
    func debugPlace(x: Float, z: Float) {
        player.simdPosition = SIMD3(x, 0, z)
        cameraNode.simdPosition = player.simdPosition + SIMD3(0, 7, 9.5)
    }
    func debugSpot(_ i: Int) -> WorldSpot? { spots.indices.contains(i) ? spots[i] : nil }

    // MARK: Talking

    /// Brings the camera in on a person while they are talked to.
    func closeIn(on spot: WorldSpot) {
        focus = spot.node
        input = SIMD2(0, 0)
        // straight there, so the person is in view the moment the conversation opens
        let (seat, lookAt) = Self.closeUp(of: spot.node)
        cameraNode.simdPosition = seat
        cameraNode.simdLook(at: lookAt)
    }

    /// Where the camera sits and looks for a conversation: from just under the ground (which can't be seen
    /// from below), looking level, so the person stands upright in the top of the screen, above the sheet.
    private static func closeUp(of node: SCNNode) -> (SIMD3<Float>, SIMD3<Float>) {
        let q = node.presentation.simdWorldPosition
        let towardsStreet: Float = abs(q.x) < 2.5 ? 0 : (q.x > 0 ? -1 : 1)
        let seat = SIMD3(q.x + towardsStreet * 5.6, -0.35, q.z + (towardsStreet == 0 ? 5.6 : 0))
        return (seat, SIMD3(q.x, -0.35, q.z))
    }

    func stepBack() { focus = nil }

    // MARK: Every frame

    func renderer(_ renderer: SCNSceneRenderer, updateAtTime time: TimeInterval) {
        let dt = Float(min(0.05, lastTime == 0 ? 0.016 : time - lastTime))
        lastTime = time

        var p = player.simdPosition
        let stick = input
        let push = simd_length(stick)
        if focus == nil && push > 0.1 {
            let direction = stick / max(push, 1)
            p.x += direction.x * Self.speed * dt
            p.z += direction.y * Self.speed * dt
            p.x = max(-Self.halfWidth, min(Self.halfWidth, p.x))
            p.z = max(-Self.halfLength, min(Self.halfLength, p.z))
            // people are solid: slide around them
            for spot in spots {
                switch spot.kind {
                case .errand, .stranger:
                    let q = spot.node.presentation.simdWorldPosition
                    let away = SIMD2(p.x - q.x, p.z - q.z)
                    let distance = simd_length(away)
                    if distance < 0.95 && distance > 0.001 {
                        let out = away / distance * 0.95
                        p.x = q.x + out.x
                        p.z = q.z + out.y
                    }
                default: break
                }
            }
            player.simdPosition = p
            player.simdEulerAngles.y = atan2(direction.x, direction.y)
            playerFigure.position.y = abs(sin(Float(time) * 11)) * 0.09
        } else {
            playerFigure.position.y = 0
        }

        // the camera follows from behind and above, or closes in on the person being talked to
        let seat: SIMD3<Float>
        let lookAt: SIMD3<Float>
        if let focus {
            (seat, lookAt) = Self.closeUp(of: focus)
        } else {
            seat = p + SIMD3(0, 7, 9.5)
            lookAt = p + SIMD3(0, 1.0, -1.5)
        }
        cameraNode.simdPosition += (seat - cameraNode.simdPosition) * min(1, dt * 4.5)
        cameraNode.simdLook(at: lookAt)

        // what is within reach
        var best: WorldSpot?
        var bestDistance: Float = 2.6
        for spot in spots {
            let q = spot.node.presentation.simdWorldPosition
            let reach: Float
            switch spot.kind {
            case .gate, .home: reach = abs(p.z - q.z) < 2.6 ? abs(p.z - q.z) : 99
            default: reach = simd_length(SIMD2(p.x - q.x, p.z - q.z))
            }
            if reach < bestDistance {
                bestDistance = reach
                best = spot
            }
        }
        if best?.id != nearID {
            nearID = best?.id
            DispatchQueue.main.async { self.near = best }
        }

        // red envelopes
        for (index, envelope) in envelopes.enumerated().reversed() {
            let q = envelope.node.simdPosition
            if simd_length(SIMD2(p.x - q.x, p.z - q.z)) < 0.9 {
                envelope.node.removeFromParentNode()
                envelopes.remove(at: index)
                let id = envelope.id
                Task { @MainActor in self.onCollect?(id) }
            }
        }
    }
}

private extension UIColor {
    func darker() -> UIColor {
        var h: CGFloat = 0, s: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        guard getHue(&h, saturation: &s, brightness: &b, alpha: &a) else { return self }
        return UIColor(hue: h, saturation: min(1, s * 1.2 + 0.1), brightness: b * 0.72, alpha: a)
    }
}

private extension String {
    /// The same number for the same text on every launch (unlike hashValue).
    var hashValueStable: Int {
        Int(unicodeScalars.reduce(UInt32(7)) { ($0 &* 31) &+ $1.value } & 0x7FFF_FFFF)
    }
}
