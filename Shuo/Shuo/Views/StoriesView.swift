import SwiftUI

/// Listening: short stories written on the spot from the verbs you have learned, read aloud with the text hidden
/// until you want it, and a few questions at the end.
struct StoriesView: View {
    @EnvironmentObject private var learner: Learner
    @EnvironmentObject private var coach: Coach
    @State private var story: Story?
    @State private var showText = false
    /// Leaves a gap after each sentence to say it back (shadowing).
    @AppStorage("storyGaps") private var gaps = false
    @State private var current: Int?
    @State private var playing = false
    @State private var reading: Task<Void, Never>?
    @State private var picked: [Int: Int] = [:]
    @State private var counted = false

    private var maker: StoryMaker { StoryMaker() }

    var body: some View {
        NavigationStack {
            ScrollView {
                if let story {
                    storyView(story)
                } else {
                    VStack(spacing: 12) {
                        Image(systemName: "headphones").font(.system(size: 46)).foregroundStyle(.secondary)
                        Text("Stories come from your verbs").font(.title3.bold())
                        Text("Once you know a few verbs for everyday actions, Shuō writes short stories with them for you to listen to. Finish the quiz of your first vocab sheet first.")
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                    .padding(.top, 60)
                    .padding(.horizontal)
                }
            }
            .navigationTitle("Listen")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { newStory() } label: { Label("New story", systemImage: "arrow.clockwise") }
                        .disabled(!maker.ready)
                }
            }
            .onAppear { if story == nil { newStory() } }
            .onDisappear { stopReading() }
        }
    }

    private func newStory() {
        stopReading()
        picked = [:]
        counted = false
        showText = false
        story = maker.make()
    }

    private func right(_ story: Story) -> Int {
        story.questions.enumerated().filter { picked[$0.offset] == $0.element.answer }.count
    }

    private func storyView(_ story: Story) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(story.title).font(.largeTitle.bold())
            HStack(spacing: 12) {
                Button {
                    if playing { stopReading() } else { readAll(story) }
                } label: {
                    Label(playing ? "Stop" : "Play the story", systemImage: playing ? "stop.fill" : "play.fill")
                        .font(.headline)
                        .padding(.vertical, 4)
                }
                .buttonStyle(.borderedProminent)
                Spacer()
                Toggle("Show text", isOn: $showText)
                    .fixedSize()
            }
            Toggle("Pause to repeat each sentence", isOn: $gaps)
                .font(.subheadline)
            Text("Listen first without the text, as often as you like. Tap a sentence to hear it alone. Every story is new, built from verbs you have learned.")
                .font(.footnote)
                .foregroundStyle(.secondary)

            VStack(spacing: 8) {
                ForEach(Array(story.lines.enumerated()), id: \.offset) { index, line in
                    Button { read(index, story) } label: { lineRow(index, line) }
                        .buttonStyle(.plain)
                }
            }

            if !story.questions.isEmpty {
                Text("Did you follow?").font(.title2.bold()).padding(.top, 8)
                ForEach(Array(story.questions.enumerated()), id: \.offset) { index, question in
                    questionView(index, question, total: story.questions.count)
                }
                if picked.count == story.questions.count {
                    Text("\(right(story)) of \(story.questions.count) right")
                        .font(.headline)
                        .foregroundStyle(right(story) == story.questions.count ? Color.green : Color.primary)
                }
            }
            BigButton(title: "Another story", prominent: false) { newStory() }
                .padding(.top, 4)
        }
        .padding()
    }

    private func lineRow(_ index: Int, _ line: Sentence) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: current == index ? "speaker.wave.2.fill" : "speaker.wave.1")
                .foregroundStyle(current == index ? Color.accentColor : Color.secondary)
                .frame(width: 24)
                .padding(.top, 2)
            if showText {
                VStack(alignment: .leading, spacing: 2) {
                    Text(line.zh).font(.title3)
                    Text(line.pinyin).font(.callout).foregroundStyle(.secondary)
                    Text(line.en).font(.footnote).foregroundStyle(.secondary)
                }
            } else {
                Text("Sentence \(index + 1)").foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(current == index ? Color.accentColor.opacity(0.12) : Color(.secondarySystemBackground),
                    in: RoundedRectangle(cornerRadius: 12))
    }

    private func questionView(_ index: Int, _ question: StoryQuestion, total: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(question.q).font(.headline)
            ForEach(Array(question.options.enumerated()), id: \.offset) { option, text in
                Button {
                    guard picked[index] == nil else { return }
                    picked[index] = option
                    if picked.count == total { finished() }
                } label: {
                    Text(text)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 10)
                        .padding(.horizontal, 12)
                        .background(optionColor(index, option, question.answer), in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func optionColor(_ index: Int, _ option: Int, _ answer: Int) -> Color {
        guard let mine = picked[index] else { return Color(.secondarySystemBackground) }
        if option == answer { return Color.green.opacity(0.3) }
        if option == mine { return Color.red.opacity(0.3) }
        return Color(.secondarySystemBackground)
    }

    /// A story counts once: when its questions are answered, or when it has been heard to the end if it has none.
    private func finished() {
        guard !counted else { return }
        counted = true
        learner.log(.story)
    }

    private func readAll(_ story: Story) {
        stopReading()
        playing = true
        reading = Task {
            for index in story.lines.indices {
                if Task.isCancelled { break }
                current = index
                let completed = await coach.speak(story.lines[index].zh)
                if !completed || Task.isCancelled { break }
                // with gaps: about as long as the sentence took, to say it back
                let pause = gaps ? 1.2 + 0.28 * Double(story.lines[index].zh.count) : 0.35
                try? await Task.sleep(nanoseconds: UInt64(pause * 1_000_000_000))
            }
            if !Task.isCancelled {
                current = nil
                playing = false
                if story.questions.isEmpty { finished() }
            }
        }
    }

    private func read(_ index: Int, _ story: Story) {
        stopReading()
        reading = Task {
            current = index
            let completed = await coach.speak(story.lines[index].zh)
            if completed && !Task.isCancelled { current = nil }
        }
    }

    private func stopReading() {
        reading?.cancel()
        reading = nil
        coach.stop()
        current = nil
        playing = false
    }
}
