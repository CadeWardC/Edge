import SwiftUI

/// Listening practice: short stories read aloud, with the text hidden until you want it and questions at the end.
struct StoriesView: View {
    @EnvironmentObject private var study: Study
    @State private var topic = ""
    @State private var making = false
    @State private var error: String?

    var body: some View {
        List {
            Section {
                TextField("A topic, e.g. a trip to the beach", text: $topic)
                    .submitLabel(.go)
                    .onSubmit(make)
                HStack {
                    Button("Make a story") { make() }
                        .disabled(topic.trimmingCharacters(in: .whitespaces).isEmpty || making)
                    if making { Spacer(); ProgressView() }
                }
                if let error { Text(error).font(.footnote).foregroundStyle(.orange) }
            } header: {
                Text("A story about anything")
            } footer: {
                Text("Written for your level by the chat model you set up in Settings.")
            }

            if !study.myStories.isEmpty {
                Section("Your stories") {
                    ForEach(study.myStories) { story in
                        StoryLink(story: story)
                    }
                    .onDelete { offsets in
                        for story in offsets.map({ study.myStories[$0] }) { study.delete(story) }
                    }
                }
            }

            Section("Stories") {
                ForEach(Course.shared.stories) { story in
                    StoryLink(story: story)
                }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("Listen")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func make() {
        let wanted = topic.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !wanted.isEmpty, !making else { return }
        making = true
        error = nil
        Task {
            do {
                let story = try await Generator.story(about: wanted)
                study.keep(story)
                topic = ""
            } catch {
                self.error = error.localizedDescription
            }
            making = false
        }
    }
}

private struct StoryLink: View {
    let story: Story

    var body: some View {
        NavigationLink {
            StoryView(story: story)
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(story.title)
                Text("\(story.english) · \(story.lines.count) sentences").font(.caption).foregroundStyle(.secondary)
            }
        }
    }
}

struct StoryView: View {
    let story: Story
    @EnvironmentObject private var study: Study
    @EnvironmentObject private var coach: Coach
    @State private var showText = false
    /// Leaves a gap after each sentence to say it back (shadowing).
    @AppStorage("storyGaps") private var gaps = false
    @State private var current: Int?            // the sentence being read
    @State private var playing = false          // the whole story is being read
    @State private var reading: Task<Void, Never>?
    /// For each question, the order its options are shown in.
    @State private var orders: [[Int]] = []
    /// For each question, the option picked (its position in the story's own list).
    @State private var picked: [Int: Int] = [:]
    @State private var counted = false
    @State private var addedToReview = false

    private var right: Int {
        story.questions.enumerated().filter { picked[$0.offset] == $0.element.answer }.count
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(story.title).font(.largeTitle.bold())
                    Text(story.english).font(.title3).foregroundStyle(.secondary)
                }
                HStack(spacing: 12) {
                    Button {
                        if playing { stopReading() } else { readAll() }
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
                Text("Listen first without the text, as often as you like. Tap a sentence to hear it alone. With the pause on, say each sentence back in the gap, copying its melody.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)

                VStack(spacing: 8) {
                    ForEach(Array(story.lines.enumerated()), id: \.offset) { index, line in
                        Button { read(index) } label: { lineRow(index, line) }
                            .buttonStyle(.plain)
                    }
                }

                if !story.questions.isEmpty {
                    Text("Did you follow?").font(.title2.bold()).padding(.top, 8)
                    ForEach(Array(story.questions.enumerated()), id: \.offset) { index, question in
                        questionView(index, question)
                    }
                    if picked.count == story.questions.count {
                        Text("\(right) of \(story.questions.count) right")
                            .font(.headline)
                            .foregroundStyle(right == story.questions.count ? Color.green : Color.primary)
                    }
                }

                Button {
                    study.add(story.lines)
                    addedToReview = true
                } label: {
                    Label(addedToReview ? "Sentences added to review" : "Add the sentences to my review",
                          systemImage: addedToReview ? "checkmark" : "plus.circle")
                }
                .disabled(addedToReview)
                .padding(.top, 4)
            }
            .padding()
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .onAppear {
            if orders.isEmpty { orders = story.questions.map { Array($0.options.indices).shuffled() } }
            addedToReview = story.lines.allSatisfy { study.has($0.zh) }
        }
        .onDisappear { stopReading() }
    }

    private func lineRow(_ index: Int, _ line: Phrase) -> some View {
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

    private func questionView(_ index: Int, _ question: StoryQuestion) -> some View {
        let order = orders.indices.contains(index) ? orders[index] : Array(question.options.indices)
        return VStack(alignment: .leading, spacing: 8) {
            Text(question.q).font(.headline)
            ForEach(order, id: \.self) { option in
                Button {
                    guard picked[index] == nil else { return }
                    picked[index] = option
                    if picked.count == story.questions.count { finished() }
                } label: {
                    Text(question.options[option])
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

    /// Listening to a story counts once for the day's plan: when its questions are answered,
    /// or when it has been heard to the end if it has none.
    private func finished() {
        guard !counted else { return }
        counted = true
        study.log(.story)
    }

    private func readAll() {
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

    private func read(_ index: Int) {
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
