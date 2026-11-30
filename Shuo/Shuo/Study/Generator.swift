import Foundation

/// Lessons and listening stories on any topic, written by the chat model (DeepSeek or Kimi) at the learner's level.
enum Generator {
    private static var provider: Provider {
        Provider(rawValue: UserDefaults.standard.string(forKey: "provider") ?? "") ?? .deepseek
    }

    private static var level: Level {
        Level(rawValue: UserDefaults.standard.string(forKey: "level") ?? "") ?? .beginner
    }

    static func lesson(about topic: String) async throws -> Lesson {
        let system = """
        You write short Mandarin lessons for an English-speaking learner who is practising speaking. \(level.guidance) \
        Write a lesson of exactly 8 useful things to say about the topic the user gives: first 2 or 3 key words or \
        set phrases, then short natural sentences that use them, the way people really talk. Use simplified \
        characters only, with no pinyin. Add one short note in English that explains the most useful pattern or \
        word in the lesson, with a Chinese example. \
        Answer with a JSON object only: {"title": "short English title", "goal": "one short English sentence saying \
        what the learner will be able to do", "note": "…", "items": [{"chinese": "…", "english": "…"}]}
        """
        let obj = try await ask(system: system, topic: topic)
        let items = phrases(obj["items"])
        guard items.count >= 4 else { throw AppError("\(provider.title) didn't write a usable lesson. Try again.") }
        return Lesson(id: "mine-" + UUID().uuidString,
                      title: text(obj["title"], or: topic),
                      goal: text(obj["goal"], or: "Talk about \(topic)"),
                      note: text(obj["note"], or: ""),
                      items: Array(items.prefix(10)))
    }

    static func story(about topic: String) async throws -> Story {
        let system = """
        You write very short Mandarin listening stories for an English-speaking learner. \(level.guidance) \
        Write a story or a small dialogue of 6 to 8 short sentences about the topic the user gives, with a clear \
        beginning and end. Use simplified characters only, with no pinyin. Then write 3 questions in English that \
        check whether the listener understood, each with 3 short answers in English, one of them right. \
        Answer with a JSON object only: {"title": "Chinese title", "english": "English title", "lines": \
        [{"chinese": "one sentence", "english": "its translation"}], "questions": [{"question": "…", "options": \
        ["…", "…", "…"], "answer": 0}]} where "answer" is the position of the right option, counting from 0.
        """
        let obj = try await ask(system: system, topic: topic)
        let lines = phrases(obj["lines"])
        guard lines.count >= 3 else { throw AppError("\(provider.title) didn't write a usable story. Try again.") }
        var questions: [StoryQuestion] = []
        for item in obj["questions"] as? [[String: Any]] ?? [] {
            let options = (item["options"] as? [Any] ?? []).compactMap { $0 as? String }.filter { !$0.isEmpty }
            let answer = (item["answer"] as? Int) ?? Int((item["answer"] as? String) ?? "") ?? 0
            let question = text(item["question"], or: "")
            guard options.count >= 2, options.indices.contains(answer), !question.isEmpty else { continue }
            questions.append(StoryQuestion(q: question, options: options, answer: answer))
        }
        return Story(id: "mine-" + UUID().uuidString,
                     title: text(obj["title"], or: topic),
                     english: text(obj["english"], or: topic),
                     lines: lines,
                     questions: questions)
    }

    private static func ask(system: String, topic: String) async throws -> [String: Any] {
        let provider = self.provider
        let raw = try await ChatClient(provider: provider).complete(
            [.init(role: "system", content: system), .init(role: "user", content: "Topic: \(topic)")],
            model: provider.model, json: true, temperature: 0.8, maxTokens: 2_000)
        guard let start = raw.firstIndex(of: "{"), let end = raw.lastIndex(of: "}"), start < end,
              let data = String(raw[start...end]).data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw AppError("\(provider.title)'s answer couldn't be read. Try again.")
        }
        return obj
    }

    private static func text(_ value: Any?, or fallback: String) -> String {
        let s = (value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return s.isEmpty ? fallback : s
    }

    private static func phrases(_ value: Any?) -> [Phrase] {
        var seen = Set<String>()
        var out: [Phrase] = []
        for item in value as? [[String: Any]] ?? [] {
            // no pinyin or English the model may have added in brackets
            let zh = text(item["chinese"], or: "")
                .replacingOccurrences(of: #"\([^)]*\)|（[^）]*）"#, with: "", options: .regularExpression)
                .trimmingCharacters(in: .whitespacesAndNewlines)
            guard zh.contains(where: Pinyin.isHanzi), !seen.contains(zh) else { continue }
            seen.insert(zh)
            out.append(Phrase(zh: zh, en: text(item["english"], or: "")))
        }
        return out
    }
}
