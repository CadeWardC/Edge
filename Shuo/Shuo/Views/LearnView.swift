import SwiftUI

struct RootView: View {
    var body: some View {
        TabView {
            LearnView()
                .tabItem { Label("Learn", systemImage: "book") }
            StoriesView()
                .tabItem { Label("Listen", systemImage: "headphones") }
            TonesView()
                .tabItem { Label("Tones", systemImage: "waveform.path") }
            ChatView()
                .tabItem { Label("Talk", systemImage: "bubble.left.and.bubble.right") }
        }
    }
}

/// Home: the next lesson, what is due for review, and how far along you are.
struct LearnView: View {
    @EnvironmentObject private var learner: Learner
    @AppStorage("retakePlacement") private var retakePlacement = false
    @State private var session: LessonPlan?
    @State private var next: (title: String, subtitle: String, kind: LessonPlan.Kind)?
    @State private var showSettings = false
    @State private var showPlacement = false

    private var builder: LessonBuilder { LessonBuilder() }
    private var trackCount: Int { Lexicon.shared.track.count }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    stats
                    lessonCard
                    reviewCard
                    NavigationLink {
                        WordsView()
                    } label: {
                        HStack {
                            Label("Verbs and patterns", systemImage: "list.bullet")
                            Spacer()
                            Text("\(learner.visited.count) of \(trackCount)").foregroundStyle(.secondary)
                            Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
                        }
                        .padding(14)
                        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
                    }
                    .buttonStyle(.plain)
                }
                .padding()
            }
            .navigationTitle("Shuō 说")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }
                }
            }
            .sheet(isPresented: $showSettings) { SettingsView() }
            .fullScreenCover(item: $session, onDismiss: refresh) { SessionView(plan: $0) }
            .fullScreenCover(isPresented: $showPlacement, onDismiss: refresh) { PlacementView() }
            .onAppear {
                refresh()
                if !learner.placed { showPlacement = true }
            }
            .onChange(of: retakePlacement) {
                if retakePlacement {
                    retakePlacement = false
                    // Settings is still sliding away; one screen at a time
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { showPlacement = true }
                }
            }
            .onChange(of: learner.lessons) { refresh() }
        }
    }

    private func refresh() {
        let plan = builder.nextLesson()
        next = (plan.title, plan.subtitle, plan.kind)
    }

    private var stats: some View {
        HStack(spacing: 10) {
            stat("\(learner.streak)", learner.streak == 1 ? "day in a row" : "days in a row", "flame")
            stat("\(learner.knownVerbCount)", "verbs", "character.book.closed")
            stat("\(max(0, learner.knownPatterns.count - 1))", "patterns", "square.stack.3d.up")
        }
    }

    private func stat(_ value: String, _ label: String, _ icon: String) -> some View {
        VStack(spacing: 4) {
            Image(systemName: icon).foregroundStyle(Color.accentColor)
            Text(value).font(.title2.bold().monospacedDigit())
            Text(label).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 12)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
    }

    private var lessonCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(heading).font(.caption.bold()).foregroundStyle(.secondary)
            Text(next?.title ?? "").font(.system(size: next?.kind == .verb ? 44 : 26, weight: .bold))
            Text(next?.subtitle ?? "").foregroundStyle(.secondary)
            ProgressView(value: Double(learner.visited.count), total: Double(max(trackCount, 1)))
            BigButton(title: next?.kind == .practice ? "Practise" : "Start lesson") {
                session = builder.nextLesson()
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.accentColor.opacity(0.1), in: RoundedRectangle(cornerRadius: 16))
    }

    private var heading: String {
        switch next?.kind {
        case .verb: return "NEXT LESSON · A NEW VERB"
        case .pattern: return "NEXT LESSON · A NEW PATTERN"
        case .catchUp: return "NEXT LESSON"
        case .practice: return "YOU HAVE FINISHED THE COURSE"
        default: return "NEXT"
        }
    }

    private var reviewCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Review", systemImage: "arrow.triangle.2.circlepath").font(.headline)
                Spacer()
                Text(learner.dueCount == 0 ? "nothing due" : "\(learner.dueCount) due")
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(learner.dueCount == 0 ? Color.secondary : Color.orange)
            }
            Text(reviewLine).font(.footnote).foregroundStyle(.secondary)
            HStack(spacing: 10) {
                BigButton(title: "Review", prominent: learner.dueCount > 0) { session = builder.review() }
                    .disabled(learner.dueCount == 0)
                BigButton(title: "Practise", prominent: false) { session = builder.practice() }
                    .disabled(learner.items.isEmpty)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
    }

    private var reviewLine: String {
        if learner.items.isEmpty { return "What you learn comes back here just before you would forget it, each time in a new sentence." }
        if learner.dueCount > 0 { return "Each verb and pattern comes back in a sentence you haven't seen." }
        if let nextDue = learner.nextDue {
            return "Next review " + nextDue.formatted(.relative(presentation: .named)) + ". Practise goes over what has stuck least."
        }
        return ""
    }
}

/// Every verb and pattern in teaching order, with what has been learned.
struct WordsView: View {
    @EnvironmentObject private var learner: Learner
    @EnvironmentObject private var coach: Coach

    var body: some View {
        List {
            ForEach(Lexicon.shared.track, id: \.self) { entry in
                let name = String(entry.dropFirst(2))
                if entry.hasPrefix("v:"), let verb = Generator.shared.verbByZh[name] {
                    verbRow(verb)
                } else if let pattern = Generator.shared.patternByID[name] {
                    patternRow(pattern)
                }
            }
        }
        .navigationTitle("Verbs and patterns")
        .navigationBarTitleDisplayMode(.inline)
        .onDisappear { coach.stop() }
    }

    private func verbRow(_ verb: Lexicon.Verb) -> some View {
        let known = verb.uses.filter { learner.knows($0) }
        return DisclosureGroup {
            ForEach(verb.uses) { use in
                HStack(spacing: 8) {
                    Image(systemName: learner.knows(use) ? "checkmark.circle.fill" : "circle")
                        .foregroundStyle(learner.knows(use) ? Color.green : Color.secondary)
                        .font(.footnote)
                    Text(use.phrase)
                    Text(use.gloss).font(.footnote).foregroundStyle(.secondary)
                }
            }
        } label: {
            HStack(spacing: 10) {
                Text(verb.zh).font(.title3.weight(.semibold)).frame(minWidth: 44, alignment: .leading)
                VStack(alignment: .leading, spacing: 1) {
                    Text(Pinyin.romanize(verb.zh)).font(.footnote).foregroundStyle(.secondary)
                    Text(verb.gloss).font(.subheadline)
                }
                Spacer(minLength: 4)
                Text("\(known.count)/\(verb.uses.count)")
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(known.isEmpty ? Color.secondary : Color.green)
            }
            .opacity(known.isEmpty ? 0.55 : 1)
        }
    }

    private func patternRow(_ pattern: Lexicon.Pattern) -> some View {
        let known = learner.knows(pattern)
        return DisclosureGroup {
            Text(pattern.note).font(.footnote)
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "square.stack.3d.up").foregroundStyle(known ? Color.accentColor : Color.secondary)
                    .frame(minWidth: 44, alignment: .leading)
                Text(pattern.title).font(.subheadline)
                Spacer(minLength: 4)
                if known { Image(systemName: "checkmark").font(.footnote).foregroundStyle(.green) }
            }
            .opacity(known ? 1 : 0.55)
        }
    }
}
