import SwiftUI

/// The app's tabs: the day's plan, the lessons, review and conversation.
struct RootView: View {
    enum Tab: Hashable { case today, lessons, review, talk }

    @EnvironmentObject private var study: Study
    @State private var tab: Tab = .today

    // TEMPORARY (screenshots in the simulator)
    var body: some View {
        switch UserDefaults.standard.string(forKey: "debugScreen") {
        case "path": NavigationStack { PathView() }.onAppear { seed() }
        case "guide": NavigationStack { GuideView() }
        case "guide2": NavigationStack { ScrollViewReader { proxy in GuideView().onAppear { } } }
        case "lessons": LessonsView()
        case "tones": NavigationStack { ToneTrainerView() }
        case "story": NavigationStack { StoryView(story: Course.shared.stories[0]) }
        default: tabs.onAppear { seed() }
        }
    }

    private func seed() {
        guard UserDefaults.standard.bool(forKey: "debugSeed") else { return }
        for l in Course.shared.units[0].lessons { Study.shared.finish(l) }
        Study.shared.finish(Course.shared.units[1].lessons[0])
        Study.shared.log(.tones, 55); Study.shared.log(.talk, 12); Study.shared.log(.story, 1)
    }

    private var tabs: some View {
        TabView(selection: $tab) {
            TodayView(tab: $tab)
                .tabItem { Label("Today", systemImage: "sun.max") }
                .tag(Tab.today)
            LessonsView()
                .tabItem { Label("Lessons", systemImage: "book") }
                .tag(Tab.lessons)
            ReviewView()
                .tabItem { Label("Review", systemImage: "rectangle.stack") }
                .tag(Tab.review)
                .badge(study.dueCount)
            ChatView()
                .tabItem { Label("Talk", systemImage: "bubble.left.and.bubble.right") }
                .tag(Tab.talk)
        }
        .onChange(of: tab) {
            // the conversation and the practice screens each use the mic and the speaker: only one at a time
            if tab == .talk { Coach.shared.stop() } else { Conversation.shared.stopAll() }
        }
    }
}

/// What to do today (review, a lesson, tones, listening, talking), the streak, and every kind of practice.
struct TodayView: View {
    @Binding var tab: RootView.Tab
    @EnvironmentObject private var study: Study
    @State private var showSettings = false
    /// The lesson opened from the plan. Held here so it stays the same lesson while it is open
    /// (finishing it moves the plan on to the next one).
    @State private var openLesson: Lesson?

    private var due: Int { study.dueCount }
    private var reviewDone: Bool { due == 0 && study.count(.review) > 0 }
    private var stepsDone: Int {
        [reviewDone, study.count(.lesson) > 0, study.count(.tones) >= Study.tonesGoal,
         study.count(.story) > 0, study.count(.talk) >= Study.talkGoal].filter { $0 }.count
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    summary
                }

                Section {
                    NavigationLink { PathView() } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Label("Stage \(study.currentStage.id) of \(LearningPath.stages.count): \(study.currentStage.title)",
                                      systemImage: "map")
                                    .font(.subheadline.weight(.semibold))
                                Spacer(minLength: 4)
                                Text("\(Int((study.fraction(study.currentStage) * 100).rounded()))%")
                                    .font(.subheadline.monospacedDigit())
                                    .foregroundStyle(.secondary)
                            }
                            ProgressView(value: study.fraction(study.currentStage))
                            Text(study.currentStage.outcome).font(.caption).foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 2)
                    }
                    NavigationLink { GuideView() } label: {
                        Label("How to learn: what the research says", systemImage: "graduationcap")
                    }
                } header: {
                    Text("Your path")
                }

                Section {
                    Button { tab = .review } label: {
                        PlanRow(icon: "rectangle.stack", title: "Review",
                                detail: reviewDetail, done: reviewDone, chevron: true)
                    }
                    if let lesson = study.nextLesson {
                        Button { openLesson = lesson } label: {
                            PlanRow(icon: "book", title: "Lesson: \(lesson.title)", detail: lesson.goal,
                                    done: study.count(.lesson) > 0, chevron: true)
                        }
                    } else {
                        Button { tab = .lessons } label: {
                            PlanRow(icon: "book", title: "Lesson", detail: "You have finished the course. Make a lesson about anything.",
                                    done: study.count(.lesson) > 0, chevron: true)
                        }
                    }
                    NavigationLink { ToneTrainerView() } label: {
                        PlanRow(icon: "waveform.path", title: "Tones",
                                detail: "\(min(study.count(.tones), Study.tonesGoal)) of \(Study.tonesGoal) words",
                                done: study.count(.tones) >= Study.tonesGoal)
                    }
                    NavigationLink { StoriesView() } label: {
                        PlanRow(icon: "headphones", title: "Listen", detail: "One short story, text hidden",
                                done: study.count(.story) > 0)
                    }
                    Button { tab = .talk } label: {
                        PlanRow(icon: "bubble.left.and.bubble.right", title: "Talk",
                                detail: "\(min(study.count(.talk), Study.talkGoal)) of \(Study.talkGoal) things said to your partner",
                                done: study.count(.talk) >= Study.talkGoal, chevron: true)
                    }
                } header: {
                    Text("Today's plan")
                } footer: {
                    Text("About 20 minutes. Review first: it is what makes words stick. Then learn something new, train your ear, and use it all in conversation.")
                }
            }
            .navigationTitle("Shuō 说")
            .navigationDestination(item: $openLesson) { lesson in
                LessonView(lesson: lesson)
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }
                }
            }
            .sheet(isPresented: $showSettings) { SettingsView() }
        }
    }

    private var reviewDetail: String {
        if study.cards.isEmpty { return "Your phrases will come back here after your first lesson" }
        if due > 0 { return "\(due) phrases due" }
        let next = study.nextDue.map { ". Next " + $0.formatted(.relative(presentation: .named)) } ?? ""
        return (study.count(.review) > 0 ? "Done for now" : "Nothing due right now") + next
    }

    private var summary: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Image(systemName: "flame.fill").foregroundStyle(study.streak > 0 ? Color.orange : Color.secondary)
                Text(study.streak == 1 ? "1 day in a row" : "\(study.streak) days in a row").font(.title3.bold())
                Spacer()
                Text("\(stepsDone) of 5 today").font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            }
            HStack(spacing: 6) {
                ForEach(lastWeek, id: \.self) { day in
                    VStack(spacing: 4) {
                        Circle()
                            .fill(study.practised(on: day) ? Color.orange : Color(.tertiarySystemFill))
                            .frame(width: 14, height: 14)
                        Text(day.formatted(.dateTime.weekday(.narrow))).font(.caption2).foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            Text("\(study.cards.count) \(study.cards.count == 1 ? "phrase" : "phrases") learned · \(study.finished.count) \(study.finished.count == 1 ? "lesson" : "lessons") done")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
    }

    /// The last seven days, oldest first.
    private var lastWeek: [Date] {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: Date())
        return (0..<7).reversed().compactMap { calendar.date(byAdding: .day, value: -$0, to: today) }
    }
}

private struct PlanRow: View {
    let icon: String
    let title: String
    let detail: String
    let done: Bool
    /// Rows that switch tab draw their own chevron (links get one from the list).
    var chevron = false

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: done ? "checkmark.circle.fill" : icon)
                .font(.title3)
                .foregroundStyle(done ? Color.green : Color.accentColor)
                .frame(width: 30)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).foregroundStyle(Color.primary)
                Text(detail).font(.caption).foregroundStyle(Color.secondary)
            }
            Spacer(minLength: 0)
            if chevron {
                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
            }
        }
        .contentShape(Rectangle())
    }
}
