import Foundation

/// What research on language learning says works, and where each finding lives in the app.
struct GuidePrinciple: Identifiable {
    let title: String
    let icon: String
    /// The finding, with how sure it is.
    let finding: String
    /// What to do about it in Shuō.
    let inShuo: String
    let source: String
    var id: String { title }
}

struct OutsideResource: Identifiable {
    let name: String
    let what: String
    let url: String
    var id: String { name }
}

struct OutsideGroup: Identifiable {
    let title: String
    let when: String
    let items: [OutsideResource]
    var id: String { title }
}

enum Guide {
    static let principles: [GuidePrinciple] = [
        GuidePrinciple(
            title: "Space your reviews",
            icon: "calendar",
            finding: "Meeting a word again after a gap, just before you would forget it, beats repeating it many times in one sitting. This is one of the best-supported findings in vocabulary research; it is clearest for words and phrases and less studied for grammar.",
            inShuo: "Review does the spacing for you. Do it first each day and answer honestly: “Again” is not a failure, it is how the schedule learns what you need.",
            source: "Kim & Webb 2022 (meta-analysis, Language Learning); Ullman & Lovelett 2018"),
        GuidePrinciple(
            title: "Recall it, don't reread it",
            icon: "brain",
            finding: "Pulling an answer out of memory strengthens it far more than looking at it again. Repetition alone is weak; repetition where you have to produce the answer is strong.",
            inShuo: "Every card asks before it shows: you say what the Chinese meant, or say the Chinese for the English, and only then see the answer. Really answer, out loud, before you tap.",
            source: "Review of laboratory studies of adult vocabulary training, Studies in Second Language Acquisition"),
        GuidePrinciple(
            title: "Listen a lot, to things you mostly understand",
            icon: "headphones",
            finding: "You need large amounts of language you can follow. Material works as input when you know roughly 95 to 98 words in every 100; much harder than that and you are decoding, not listening. Studies of extensive reading find medium-sized gains; listening is less studied but rests on the same idea.",
            inShuo: "Listen to a story with the text hidden, more than once, then check. When the stories here feel easy, add learner videos from the list below: the app cannot hold as much listening as you need.",
            source: "Nation 2007, The Four Strands; Nakanishi 2015; Jeon & Day 2016"),
        GuidePrinciple(
            title: "Speak, and get corrected",
            icon: "bubble.left.and.bubble.right",
            finding: "Conversation with feedback on your mistakes produces medium to large gains, and the gains are still there (even larger) on tests weeks later. Effects are bigger in one-to-one settings than in classes.",
            inShuo: "Talk a little every day with “Correct my Chinese” on. When a correction appears, say the better sentence out loud and tap + to put it in your review.",
            source: "Mackey & Goo 2007 (meta-analysis of 28 interaction studies)"),
        GuidePrinciple(
            title: "Train your ear for tones",
            icon: "waveform.path",
            finding: "Tone perception can be trained directly. In the classic study, learners who identified tones in real words for eight short sessions over two weeks improved by 21 points, on new words and new speakers too, and kept it six months later. Hearing several different voices helped many learners; later studies found it can make things harder for some, so it is a choice.",
            inShuo: "Tones uses two-syllable words, because tones change next to each other, and can change the speaker with each word (with the Mandarin voice downloaded). If different voices throw you off, switch them off there and come back to them later.",
            source: "Wang, Spence, Jongman & Sereno 1999; Sadakata & McQueen 2014; Dong et al. 2019"),
        GuidePrinciple(
            title: "Say it right after you hear it",
            icon: "repeat",
            finding: "Repeating speech straight after a model (shadowing) improves listening, most of all for lower-level learners, and helps rhythm and fluency. The studies are small and the evidence for individual sounds is mixed.",
            inShuo: "In lessons, hear a phrase and say it at once, copying the melody, not just the words. In a story, turn on “Pause to repeat” and say each sentence in the gap.",
            source: "Hamada 2018; Foote & McDonough 2017"),
        GuidePrinciple(
            title: "Keep four kinds of practice in balance",
            icon: "square.grid.2x2",
            finding: "A good course gives roughly equal time to four things: understanding (listening), producing (speaking), studying the language itself, and getting faster with what you already know. Study of words and grammar should not be more than about a quarter of your time.",
            inShuo: "The daily plan is built on this: Listen is input, Talk is output, Lessons, Review and Tones are study. For speed, replay stories you have finished and say easy review cards quickly.",
            source: "Nation 2007, The Four Strands"),
        GuidePrinciple(
            title: "A little every day, and sleep on it",
            icon: "moon.zzz",
            finding: "New words settle into memory during sleep: in experiments, words learned in the evening behaved like known words the next morning, while words learned in the morning did not until the learner had slept. Short daily sessions also give the spacing effect room to work.",
            inShuo: "Twenty minutes every day beats two hours at the weekend. A session in the evening is a good one. The streak in the City is there to keep the days joined up.",
            source: "Dumay & Gaskell 2007, Psychological Science"),
        GuidePrinciple(
            title: "Expect it to take a while",
            icon: "hourglass",
            finding: "The US Foreign Service Institute puts Mandarin in its hardest group: about 2,200 class hours to professional working level, for full-time students. Everyday conversation comes far sooner, but nothing replaces hours. What you can choose is whether the hours are well spent.",
            inShuo: "Your path shows where you are and what comes next. Measure yourself against it, not against a date.",
            source: "US Department of State, Foreign Service Institute"),
    ]

    private static func youtube(_ query: String) -> String {
        "https://www.youtube.com/results?search_query=" + (query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")
    }

    static let outside: [OutsideGroup] = [
        OutsideGroup(title: "Easy listening", when: "From “Daily life” on", items: [
            OutsideResource(name: "Lazy Chinese", what: "Slow, clear talks with pictures and gestures. The usual first recommendation.", url: youtube("Lazy Chinese comprehensible input")),
            OutsideResource(name: "BlaBla Chinese", what: "Playlists sorted from super beginner to intermediate.", url: youtube("BlaBla Chinese super beginner")),
            OutsideResource(name: "Mandarin Click", what: "Short stories told in simple Chinese.", url: youtube("Mandarin Click stories")),
        ]),
        OutsideGroup(title: "Next step up", when: "From “Getting things done” on", items: [
            OutsideResource(name: "Comprehensible Chinese", what: "Everything in Chinese, built to make you stop translating.", url: youtube("Comprehensible Chinese")),
            OutsideResource(name: "Mandarin Corner", what: "Street interviews and conversations, with speakers from all over China.", url: youtube("Mandarin Corner")),
            OutsideResource(name: "Tea Time Chinese", what: "A podcast in slow, natural Mandarin.", url: youtube("Tea Time Chinese podcast")),
        ]),
        OutsideGroup(title: "People and tools", when: "Whenever you are ready", items: [
            OutsideResource(name: "italki", what: "One-to-one lessons with tutors. Ask them to correct your tones.", url: "https://www.italki.com"),
            OutsideResource(name: "Pleco", what: "The dictionary to keep on your phone.", url: "https://www.pleco.com"),
            OutsideResource(name: "Chinese Grammar Wiki", what: "Every pattern explained with examples. Look things up as you meet them.", url: "https://resources.allsetlearning.com/chinese/grammar/"),
            OutsideResource(name: "Du Chinese", what: "Graded reading with audio, for when you start on characters.", url: "https://duchinese.net"),
            OutsideResource(name: "Hacking Chinese", what: "Articles on how to learn Mandarin well.", url: "https://www.hackingchinese.com"),
        ]),
    ]
}
