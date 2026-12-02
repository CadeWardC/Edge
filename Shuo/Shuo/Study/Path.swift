import Foundation

/// One thing to reach before a stage of the path counts as done.
struct PathGoal: Identifiable {
    enum Kind {
        case unit(Int)            // every lesson of this unit of the course
        case ownLessons           // lessons made on request and finished
        case phrases              // phrases in review
        case solid                // phrases that have stuck: a week or more between reviews
        case tones                // tone-drill words answered, ever
        case stories              // stories listened to and answered, ever
        case talk                 // things said to the conversation partner, ever
    }

    let kind: Kind
    let target: Int
    let label: String
    var id: String { label }
}

/// A stage on the way from first phrases to holding your own in conversation.
struct PathStage: Identifiable {
    let id: Int
    let title: String
    /// What you can do once it is done.
    let outcome: String
    let goals: [PathGoal]
    /// What to add outside the app at this point.
    let outside: String
}

/// The road ahead, in order. A stage is done when all its goals are; the first one that isn't is where you are.
enum LearningPath {
    static let stages: [PathStage] = {
        let units = Course.shared.units
        func unit(_ i: Int) -> PathGoal {
            let count = units.indices.contains(i) ? units[i].lessons.count : 0
            let name = units.indices.contains(i) ? units[i].title : "Unit \(i + 1)"
            return PathGoal(kind: .unit(i), target: count, label: "Lessons of “\(name)”")
        }
        return [
            PathStage(id: 1, title: "First conversations",
                      outcome: "Greet people, introduce yourself, give numbers and times, and say so when you don't understand.",
                      goals: [unit(0),
                              PathGoal(kind: .tones, target: 40, label: "Tone-drill words"),
                              PathGoal(kind: .talk, target: 10, label: "Things said to your partner")],
                      outside: "Nothing yet. Get the sounds and the first phrases solid here first."),
            PathStage(id: 2, title: "Daily life",
                      outcome: "Order food, shop, ask the way, and talk about your family and your work.",
                      goals: [unit(1),
                              PathGoal(kind: .phrases, target: 80, label: "Phrases in review"),
                              PathGoal(kind: .stories, target: 3, label: "Stories listened to"),
                              PathGoal(kind: .tones, target: 120, label: "Tone-drill words")],
                      outside: "Start ten minutes a day of videos made for learners, at the easiest level you can find."),
            PathStage(id: 3, title: "About you",
                      outcome: "Talk about what you like, your day, what you did and what you plan to do.",
                      goals: [unit(2),
                              PathGoal(kind: .solid, target: 40, label: "Phrases that have stuck"),
                              PathGoal(kind: .stories, target: 8, label: "Stories listened to"),
                              PathGoal(kind: .talk, target: 60, label: "Things said to your partner")],
                      outside: "Keep the learner videos going and hear each one twice: once to follow, once to notice words."),
            PathStage(id: 4, title: "Getting things done",
                      outcome: "Compare, ask for help and permission, make arrangements, travel, and deal with problems.",
                      goals: [unit(3),
                              PathGoal(kind: .solid, target: 90, label: "Phrases that have stuck"),
                              PathGoal(kind: .stories, target: 15, label: "Stories listened to"),
                              PathGoal(kind: .talk, target: 150, label: "Things said to your partner")],
                      outside: "Book a first lesson with a tutor, or find a language partner: a real person finds the gaps a machine misses."),
            PathStage(id: 5, title: "Real conversation",
                      outcome: "Give opinions and reasons, react naturally, and keep a simple conversation going for several minutes.",
                      goals: [unit(4),
                              PathGoal(kind: .solid, target: 150, label: "Phrases that have stuck"),
                              PathGoal(kind: .talk, target: 300, label: "Things said to your partner")],
                      outside: "A tutor once a week, and easy podcasts or videos every day."),
            PathStage(id: 6, title: "Widening",
                      outcome: "Talk about the things that matter to you, with the words for your own life, work and interests.",
                      goals: [PathGoal(kind: .ownLessons, target: 12, label: "Lessons on your own topics"),
                              PathGoal(kind: .solid, target: 350, label: "Phrases that have stuck"),
                              PathGoal(kind: .stories, target: 40, label: "Stories listened to"),
                              PathGoal(kind: .talk, target: 600, label: "Things said to your partner")],
                      outside: "Most of your listening now happens outside the app: intermediate learner channels and podcasts, half an hour a day."),
            PathStage(id: 7, title: "On your own",
                      outcome: "Follow everyday speech at normal speed and say what you mean without planning each sentence.",
                      goals: [PathGoal(kind: .ownLessons, target: 30, label: "Lessons on your own topics"),
                              PathGoal(kind: .solid, target: 800, label: "Phrases that have stuck"),
                              PathGoal(kind: .talk, target: 1500, label: "Things said to your partner")],
                      outside: "Shows, vlogs and podcasts made for Chinese speakers, and regular conversation with people. The app becomes your review and your warm-up."),
        ]
    }()

    /// Topics to ask for once the course is done (and before, for variety).
    static let topicIdeas = [
        "at the gym", "my job", "a job interview", "renting a flat", "at the hairdresser", "the weather this week",
        "my home town", "cooking dinner", "at the bank", "a birthday party", "pets", "films and series",
        "music I like", "sport", "at the airport", "a hotel problem", "taking the train", "at the pharmacy",
        "talking about the news", "my weekend", "learning languages", "technology and phones", "money and prices",
        "making friends", "dating", "childhood memories", "plans for next year", "Chinese food", "festivals",
        "complaining politely",
    ]
}

extension Study {
    /// How many times something has been done, over all days.
    func total(_ activity: Activity) -> Int {
        days.values.reduce(0) { $0 + ($1[activity.rawValue] ?? 0) }
    }

    /// Phrases whose reviews are now a week or more apart.
    var solidCount: Int { cards.values.filter { $0.interval >= 7 }.count }

    func progress(_ goal: PathGoal) -> Int {
        let value: Int
        switch goal.kind {
        case .unit(let i):
            let units = Course.shared.units
            value = units.indices.contains(i) ? units[i].lessons.filter { finished.contains($0.id) }.count : 0
        case .ownLessons: value = myLessons.filter { finished.contains($0.id) }.count
        case .phrases: value = cards.count
        case .solid: value = solidCount
        case .tones: value = total(.tones)
        case .stories: value = total(.story)
        case .talk: value = total(.talk)
        }
        return min(value, goal.target)
    }

    func isDone(_ stage: PathStage) -> Bool {
        stage.goals.allSatisfy { progress($0) >= $0.target }
    }

    /// 0...1 over the stage's goals, each counting the same.
    func fraction(_ stage: PathStage) -> Double {
        guard !stage.goals.isEmpty else { return 1 }
        let parts = stage.goals.map { $0.target > 0 ? Double(progress($0)) / Double($0.target) : 1 }
        return parts.reduce(0, +) / Double(parts.count)
    }

    /// The stage being worked on: the first one not yet done (the last one once all are).
    var currentStage: PathStage {
        LearningPath.stages.first { !isDone($0) } ?? LearningPath.stages[LearningPath.stages.count - 1]
    }
}
