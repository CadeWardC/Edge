import SwiftUI

/// The road ahead: seven stages from first phrases to holding your own, with what each one takes.
struct PathView: View {
    @EnvironmentObject private var study: Study

    var body: some View {
        List {
            Section {
                Text("Each stage is done when everything in it is. Work on the one marked “You are here”; the day's plan on Today always points at it.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            ForEach(LearningPath.stages) { stage in
                Section {
                    StageCard(stage: stage, state: state(of: stage))
                }
            }
            Section {
                NavigationLink { GuideView() } label: {
                    Label("How to learn: what the research says", systemImage: "graduationcap")
                }
            }
        }
        .navigationTitle("Your path")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func state(of stage: PathStage) -> StageCard.Status {
        if study.isDone(stage) { return .done }
        return stage.id == study.currentStage.id ? .current : .ahead
    }
}

private struct StageCard: View {
    enum Status { case done, current, ahead }

    let stage: PathStage
    let state: Status
    @EnvironmentObject private var study: Study

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Image(systemName: state == .done ? "checkmark.circle.fill" : "\(stage.id).circle.fill")
                    .foregroundStyle(state == .done ? Color.green : (state == .current ? Color.accentColor : Color.secondary))
                    .font(.title3)
                Text(stage.title).font(.headline)
                Spacer(minLength: 0)
                if state == .current {
                    Text("You are here")
                        .font(.caption.bold())
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(Color.accentColor.opacity(0.15), in: Capsule())
                        .foregroundStyle(Color.accentColor)
                }
            }
            Text(stage.outcome).font(.subheadline).foregroundStyle(state == .ahead ? Color.secondary : Color.primary)
            if state != .done {
                ForEach(stage.goals) { goal in
                    GoalRow(goal: goal, value: study.progress(goal), dimmed: state == .ahead)
                }
                Label(stage.outside, systemImage: "arrow.up.right.square")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .padding(.top, 2)
            }
        }
        .padding(.vertical, 4)
    }
}

private struct GoalRow: View {
    let goal: PathGoal
    let value: Int
    let dimmed: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(goal.label).font(.caption)
                Spacer(minLength: 4)
                Text("\(value) of \(goal.target)").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            ProgressView(value: Double(value), total: Double(max(goal.target, 1)))
                .tint(value >= goal.target ? Color.green : (dimmed ? Color.secondary : Color.accentColor))
        }
    }
}

/// What works in learning a language, where it is in the app, and what to add from outside.
struct GuideView: View {
    var body: some View {
        List {
            Section {
                Text("Nine findings from research on language learning, how sure each one is, and what to do about it here.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            ForEach(Guide.principles) { p in
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Label(p.title, systemImage: p.icon).font(.headline)
                        Text(p.finding).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("In Shuō").font(.caption.bold()).foregroundStyle(.secondary)
                            Text(p.inShuo).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.accentColor.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                        Text(p.source).font(.caption2).foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)
                }
            }
            ForEach(Guide.outside) { group in
                Section {
                    ForEach(group.items) { item in
                        if let url = URL(string: item.url) {
                            Link(destination: url) {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(item.name).foregroundStyle(Color.primary)
                                        Text(item.what).font(.caption).foregroundStyle(Color.secondary)
                                    }
                                    Spacer(minLength: 8)
                                    Image(systemName: "arrow.up.right").font(.footnote).foregroundStyle(Color.secondary)
                                }
                            }
                        }
                    }
                } header: {
                    Text("Outside Shuō: \(group.title)")
                } footer: {
                    Text(group.when)
                }
            }
        }
        .navigationTitle("How to learn")
        .navigationBarTitleDisplayMode(.inline)
    }
}
