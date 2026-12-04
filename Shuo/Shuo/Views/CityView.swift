import SwiftUI

/// The app's tabs: the city (the game), the lessons, the phrasebook and free conversation.
struct RootView: View {
    enum Tab: Hashable { case city, lessons, review, talk }

    @EnvironmentObject private var study: Study
    @State private var tab: Tab = .city

    var body: some View {
        TabView(selection: $tab) {
            CityView(tab: $tab)
                .tabItem { Label("City", systemImage: "building.2") }
                .tag(Tab.city)
            LessonsView()
                .tabItem { Label("Lessons", systemImage: "book") }
                .tag(Tab.lessons)
            ReviewView()
                .tabItem { Label("Phrasebook", systemImage: "rectangle.stack") }
                .tag(Tab.review)
            ChatView()
                .tabItem { Label("Talk", systemImage: "bubble.left.and.bubble.right") }
                .tag(Tab.talk)
        }
        .onChange(of: tab) {
            // the conversation and the game each use the mic and the speaker: only one at a time
            if tab == .talk { Coach.shared.stop() } else { Conversation.shared.stopAll() }
        }
    }
}

/// Home: today's errands, the people who need a phrase from you, the districts, and the places to practise.
struct CityView: View {
    @Binding var tab: RootView.Tab
    @EnvironmentObject private var study: Study
    @EnvironmentObject private var city: City
    @State private var showSettings = false
    @State private var openScene: Errand?
    @State private var debugStrangers = false
    @State private var debugDistrict = false
    @State private var debugDone = false

    private var allDone: Bool {
        !city.errands.isEmpty && city.errands.allSatisfy { city.doneToday.contains($0) }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    header
                    errands
                    if study.dueCount > 0 { strangers }
                    districts
                    home
                }
                .padding()
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Shuō 说")
            .navigationDestination(item: $openScene) { scene in
                ErrandView(scene: scene)
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }
                }
            }
            .sheet(isPresented: $showSettings) { SettingsView() }
            .navigationDestination(isPresented: $debugStrangers) { StrangersView() }
            .navigationDestination(isPresented: $debugDistrict) { DistrictView(district: CityMap.shared.districts[0]) }
            .onAppear {
                // TEMPORARY, for screenshots
                let d = UserDefaults.standard
                if d.bool(forKey: "debugSeed"), !debugDone { city.seedForScreenshots(); study.seedForScreenshots() }
                city.beginDayIfNeeded()
                if !debugDone {
                    debugDone = true
                    switch d.string(forKey: "debugScreen") {
                    case "errand": openScene = city.scene(d.string(forKey: "debugScene") ?? "numbers")
                    case "strangers": debugStrangers = true
                    case "district": debugDistrict = true
                    default: break
                    }
                }
            }
        }
    }

    // MARK: Header

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Day \(max(1, city.daysPlayed)) in the city").font(.title2.bold())
                    Text(city.standing).font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer()
                Text("\(city.coins) 元").font(.title2.bold().monospacedDigit()).foregroundStyle(.orange)
            }
            HStack(spacing: 16) {
                Label("\(city.totalStars)", systemImage: "star.fill").foregroundStyle(.yellow)
                Label(study.streak == 1 ? "1 day" : "\(study.streak) days", systemImage: "flame.fill")
                    .foregroundStyle(study.streak > 0 ? Color.orange : Color.secondary)
                Label("\(study.cards.count) phrases", systemImage: "rectangle.stack").foregroundStyle(.secondary)
            }
            .font(.subheadline.monospacedDigit())
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20))
    }

    // MARK: Today's errands

    private var errands: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Today's errands").font(.title3.bold())
            ForEach(city.todaysErrands) { scene in
                Button { openScene = scene } label: {
                    ErrandCard(scene: scene, done: city.doneToday.contains(scene.id), best: city.stars[scene.id])
                }
                .buttonStyle(.plain)
            }
            if allDone {
                Button { city.addErrand() } label: {
                    Label("Take on another errand", systemImage: "plus.circle.fill")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.bordered)
                Text("That's the day done. Each errand is spoken: you listen, you answer aloud, and what you said comes back another day.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    // MARK: Strangers

    private var strangers: some View {
        NavigationLink { StrangersView() } label: {
            HStack(spacing: 14) {
                Text("🙋").font(.system(size: 40))
                VStack(alignment: .leading, spacing: 2) {
                    Text(study.dueCount == 1 ? "1 person needs you" : "\(study.dueCount) people need you")
                        .font(.headline).foregroundStyle(Color.primary)
                    Text("They need a phrase you know. Say it for them and earn 元.")
                        .font(.caption).foregroundStyle(.secondary)
                        .multilineTextAlignment(.leading)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
            }
            .padding(14)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18))
        }
        .buttonStyle(.plain)
    }

    // MARK: Districts

    private var districts: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("The city").font(.title3.bold())
            ForEach(CityMap.shared.districts) { district in
                if city.isOpen(district) {
                    NavigationLink { DistrictView(district: district) } label: {
                        DistrictRow(district: district)
                    }
                    .buttonStyle(.plain)
                } else {
                    DistrictRow(district: district)
                }
            }
        }
    }

    // MARK: Home

    private var home: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Around home").font(.title3.bold())
            VStack(spacing: 0) {
                NavigationLink { ToneTrainerView() } label: {
                    PlaceRow(emoji: "🕹️", title: "The tone arcade", detail: "Train your ear and your mouth on tone pairs")
                }
                Divider().padding(.leading, 58)
                NavigationLink { StoriesView() } label: {
                    PlaceRow(emoji: "📻", title: "The radio", detail: "Short stories to listen to, text hidden")
                }
                Divider().padding(.leading, 58)
                Button { tab = .lessons } label: {
                    PlaceRow(emoji: "👩‍🏫", title: "Lin's lessons", detail: "The phrases of each district, taught step by step")
                }
                Divider().padding(.leading, 58)
                Button { tab = .talk } label: {
                    PlaceRow(emoji: "☎️", title: "Call a friend", detail: "Free conversation with your partner")
                }
                Divider().padding(.leading, 58)
                NavigationLink { PathView() } label: {
                    PlaceRow(emoji: "🗺️", title: "Milestones", detail: "How far you have come, stage by stage")
                }
                Divider().padding(.leading, 58)
                NavigationLink { GuideView() } label: {
                    PlaceRow(emoji: "🎓", title: "How to learn", detail: "What the research says works")
                }
            }
            .buttonStyle(.plain)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18))
        }
    }
}

struct StarRow: View {
    let count: Int
    var size: Font = .caption

    var body: some View {
        HStack(spacing: 2) {
            ForEach(0..<3, id: \.self) { i in
                Image(systemName: i < count ? "star.fill" : "star")
                    .foregroundStyle(i < count ? Color.yellow : Color.secondary.opacity(0.5))
            }
        }
        .font(size)
        .accessibilityLabel("\(count) of 3 stars")
    }
}

private struct ErrandCard: View {
    let scene: Errand
    let done: Bool
    let best: Int?

    var body: some View {
        HStack(spacing: 14) {
            Text(scene.placeEmoji)
                .font(.system(size: 38))
                .frame(width: 62, height: 62)
                .background(Color.orange.opacity(0.18), in: RoundedRectangle(cornerRadius: 16))
            VStack(alignment: .leading, spacing: 3) {
                Text(scene.title).font(.headline).foregroundStyle(Color.primary)
                Text("\(scene.personEmoji) \(scene.person)").font(.caption).foregroundStyle(.secondary)
                if let best { StarRow(count: best) } else {
                    Text("New").font(.caption2.weight(.bold)).foregroundStyle(.orange)
                }
            }
            Spacer(minLength: 0)
            Image(systemName: done ? "checkmark.circle.fill" : "chevron.right")
                .font(done ? .title2 : .footnote.weight(.semibold))
                .foregroundStyle(done ? Color.green : Color.secondary)
        }
        .padding(12)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18))
    }
}

private struct DistrictRow: View {
    let district: District
    @EnvironmentObject private var city: City

    var body: some View {
        let open = city.isOpen(district)
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 14) {
                Text(open ? district.emoji : "🔒")
                    .font(.system(size: 32))
                    .frame(width: 54, height: 54)
                    .background(Color(.tertiarySystemFill), in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(district.zh) · \(district.name)").font(.headline).foregroundStyle(Color.primary)
                    Text(district.blurb).font(.caption).foregroundStyle(.secondary)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                if open {
                    VStack(alignment: .trailing, spacing: 2) {
                        Label("\(city.starsEarned(in: district))/\(district.scenes.count * 3)", systemImage: "star.fill")
                            .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                    }
                }
            }
            if !open {
                let missing = city.errandsMissing(for: district)
                if missing > 0, let before = city.districtBefore(district) {
                    Text("Do \(missing) more \(missing == 1 ? "errand" : "errands") in \(before.name) first. Then it costs \(district.cost) 元.")
                        .font(.caption).foregroundStyle(.secondary)
                } else {
                    Button { city.open(district) } label: {
                        Text(city.coins >= district.cost ? "Move in · \(district.cost) 元" : "\(district.cost) 元 to open (you have \(city.coins))")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 4)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(!city.canOpen(district))
                }
            }
        }
        .padding(12)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18))
        .opacity(open || city.errandsMissing(for: district) == 0 ? 1 : 0.7)
    }
}

private struct PlaceRow: View {
    let emoji: String
    let title: String
    let detail: String

    var body: some View {
        HStack(spacing: 12) {
            Text(emoji).font(.system(size: 28)).frame(width: 34)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).foregroundStyle(Color.primary)
                Text(detail).font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.leading)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .contentShape(Rectangle())
    }
}

/// Every errand of a district, to play again whenever you like.
struct DistrictView: View {
    let district: District
    @EnvironmentObject private var city: City

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text(district.blurb).font(.subheadline).foregroundStyle(.secondary)
                ForEach(district.scenes) { scene in
                    NavigationLink { ErrandView(scene: scene) } label: {
                        ErrandCard(scene: scene, done: false, best: city.stars[scene.id])
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("\(district.emoji) \(district.zh) \(district.name)")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// People in the street who need a phrase you already know: review, played as favours.
struct StrangersView: View {
    @EnvironmentObject private var study: Study
    @EnvironmentObject private var coach: Coach
    @EnvironmentObject private var city: City
    @Environment(\.dismiss) private var dismiss

    private static let people = ["🧑‍🦰", "👨‍🦱", "👩‍🦳", "🧓", "👧", "🧑‍🔧", "👩‍🎓", "🧑‍🍳", "👨‍🌾", "🧕"]
    private static let frames = [
        "A visitor is stuck and needs to say:",
        "The new arrival next door asks how to say:",
        "A tourist tugs your sleeve. They want to say:",
        "Someone at the bus stop needs your help to say:",
    ]
    static let perVisit = 8

    @State private var queue: [Card] = []
    @State private var index = 0
    @State private var misses = 0
    @State private var peeked = false
    @State private var solved = false
    @State private var gaveUp = false
    @State private var lastHeard = ""
    @State private var earned = 0
    @State private var helped = 0

    private var card: Card? { queue.indices.contains(index) ? queue[index] : nil }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(spacing: 16) {
                    if let card {
                        encounter(card)
                    } else {
                        finished
                    }
                }
                .padding()
            }
            if card != nil {
                BigButton(title: index + 1 < queue.count ? "Next person" : "Finish") { next() }
                    .disabled(!solved && !gaveUp)
                    .padding(.horizontal)
                    .padding(.vertical, 10)
                    .background(.bar)
            } else {
                BigButton(title: "Done") { dismiss() }
                    .padding(.horizontal)
                    .padding(.vertical, 10)
                    .background(.bar)
            }
        }
        .navigationTitle("People who need you")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .onAppear {
            if queue.isEmpty && helped == 0 { queue = Array(study.dueCards().prefix(Self.perVisit)) }
        }
        .onDisappear { coach.stop() }
    }

    @ViewBuilder private func encounter(_ card: Card) -> some View {
        Text("\(index + 1) of \(queue.count)").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
        Text(Self.people[index % Self.people.count]).font(.system(size: 76))
        Text(Self.frames[index % Self.frames.count]).font(.subheadline).foregroundStyle(.secondary)
        Text("“\(card.en)”").font(.title2.weight(.semibold)).multilineTextAlignment(.center)

        if solved || gaveUp || peeked {
            VStack(spacing: 4) {
                if solved {
                    Label("They got it. Thank you!", systemImage: "checkmark.circle.fill")
                        .font(.headline).foregroundStyle(.green)
                } else if gaveUp {
                    Label("Someone else helps them. This is how it goes:", systemImage: "arrow.uturn.backward.circle")
                        .font(.subheadline).foregroundStyle(.orange)
                }
                Text(card.zh).font(.title2).multilineTextAlignment(.center)
                Text(card.phrase.pinyin).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button { Task { await coach.speak(card.zh) } } label: {
                    Label("Hear it", systemImage: "speaker.wave.2")
                }
                .font(.footnote)
            }
            .padding(12)
            .frame(maxWidth: .infinity)
            .background((solved ? Color.green : Color.orange).opacity(0.12), in: RoundedRectangle(cornerRadius: 16))
        }
        if !solved && !gaveUp {
            if !lastHeard.isEmpty {
                Text("They heard: \(lastHeard) (\(Pinyin.romanize(lastHeard))). Try once more.")
                    .font(.footnote).foregroundStyle(.orange).multilineTextAlignment(.center)
            }
            SpeakTurn(accept: [card.phrase], distractors: wrongAnswers(for: card)) { hearing in
                judge(hearing, card)
            }
            HStack(spacing: 10) {
                if !peeked {
                    Button("Peek · 1 元") {
                        if city.spend(1) { peeked = true }
                    }
                    .disabled(city.coins < 1)
                }
                Button("I don't know it") { giveUp(card) }
            }
            .font(.caption)
            .buttonStyle(.bordered)
        }
    }

    private var finished: some View {
        VStack(spacing: 12) {
            Text("🙌").font(.system(size: 70))
            Text(helped == 0 ? "Nobody needs you right now" : "\(helped) \(helped == 1 ? "person" : "people") helped")
                .font(.title.bold())
                .multilineTextAlignment(.center)
            if earned > 0 {
                Text("+\(earned) 元").font(.title2.bold().monospacedDigit()).foregroundStyle(.orange)
            }
            Text(study.dueCount > 0
                 ? "\(study.dueCount) more are waiting."
                 : "The phrases you used will be needed again in a few days, just before you would forget them.")
                .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
        .padding(.top, 50)
    }

    private func wrongAnswers(for card: Card) -> [Phrase] {
        let mine: [Phrase] = study.cards.values.filter { $0.zh != card.zh }.shuffled().prefix(6).map { $0.phrase }
        let course: [Phrase] = Course.shared.lessons.prefix(3).flatMap { $0.items }.filter { $0.zh != card.zh }
        return mine + Array(course.shuffled().prefix(3))
    }

    private func judge(_ hearing: Hearing, _ card: Card) {
        guard !solved, !gaveUp else { return }
        if hearing.spoken && hearing.heard.isEmpty { return }
        lastHeard = hearing.spoken ? hearing.heard : ""
        if hearing.score >= 0.8 || (hearing.score >= 0.5 && misses >= 1) {
            solved = true
            helped += 1
            let gain = (hearing.spoken ? 2 : 1) + (hearing.clean ? 1 : 0)
            earned += gain
            city.earn(gain)
            study.grade(card.zh, peeked || misses > 0 ? .hard : (hearing.clean ? .easy : .good))
            Haptic.good()
        } else {
            misses += 1
            Haptic.bad()
            if misses >= 3 { giveUp(card) }
        }
    }

    private func giveUp(_ card: Card) {
        gaveUp = true
        study.grade(card.zh, .again)
        Task { await coach.speak(card.zh) }
    }

    private func next() {
        coach.stop()
        coach.clearAttempt()
        misses = 0
        peeked = false
        solved = false
        gaveUp = false
        lastHeard = ""
        index += 1
    }
}
