# Shuō 说: learn to speak and understand Mandarin

A separate iPhone app from Edge. Shuō is a game: you live in a city where everyone speaks only Mandarin, and you get
through each day by understanding what people say and answering aloud. Around it are lessons, a spaced review, tone
drills, stories to listen to, and a conversation partner who answers out loud and corrects you.

## What is in it

- **City:** the game, and the first tab. Each district is a 3D street (SceneKit) that you walk with a thumb stick:
  its people stand outside their places, passers-by with a speech bubble need a phrase from you, red envelopes lie
  about (1 元 each, new every day), and a gate at the far end leads to the next district. Walk up to someone and
  tap Talk; the notebook button lists everything without walking. Each day brings three errands, drawn from 25 in five districts (Old Street,
  the Market, the Park, the Station, the Teahouse). In an errand a person speaks to you with no text on screen, and you
  answer into the mic or act on what they said. Being understood earns 元, clean tones and a first-try answer earn
  more, and seeing the words, the meaning or what to say costs 元. Each person has three hearts of patience; not being
  understood costs one. Phrases you don't have yet are taught by your friend Lin before the errand, and everything you
  say goes into review. Phrases due for review come back as **people who need you**: someone in the street needs
  that phrase said for them. 元 and errands done open the next district. **Can't talk right now?** swaps the mic for
  three Chinese sentences to pick from, for less money.
- **Milestones:** seven stages from first phrases to holding your own in conversation. Each lists what it takes
  (lessons, phrases that have stuck, stories, tone words, things said) with your progress, and what to add outside
  the app at that point.
- **How to learn:** nine findings from research on language learning (spaced review, recall, lots of input you mostly
  understand, corrected speaking, tone training, shadowing, the four strands, sleep, how long it takes), how sure each
  is, where it lives in the app, and learner videos, podcasts and tools to use alongside it.
- **Lessons:** 25 lessons in five units, 200 things to say, each with a short note on the pattern it teaches. You
  hear each phrase (also slowly), say it back, see whether you were understood and get a tone check of every syllable.
  A listening quiz ends the lesson. **A lesson about anything:** type a topic, or tap one of the suggested ones, and the
  chat model writes a lesson at your level.
- **Phrasebook:** every phrase you have learned comes back on a spaced schedule (again, hard, good, easy). Cards alternate
  between hearing the Chinese and saying what it means, and seeing the English and saying it in Chinese.
- **Tones:** two-syllable words, because tones change next to each other. Hear a word and pick the tone of each
  syllable, or say it and have it checked. With the Mandarin voice downloaded, each word can come in a different voice.
- **Listen:** short stories read aloud with the text hidden until you want it, a tap on any sentence to hear it alone,
  questions at the end, and an optional pause after each sentence to say it back. Five come with the app; the chat model writes more on any topic.
- **Talk:** speak Mandarin; Shuō understands you on the phone, a DeepSeek or Kimi model replies in Mandarin (with
  pinyin and English), the reply is spoken, and every syllable you said gets a tone check. When something you said was
  off, a better way to say it appears under your message with the reason (**Correct my Chinese**, on by default; one
  small extra request per message). **+** on a reply or a correction puts the sentence in your review.

The city, lessons, review, tones and the stories that come with the app work without an API key. The course lives in
`scripts/course.txt` and the city in `scripts/city.txt`; `scripts/build-course.py` turns them into
`Shuo/Resources/course.json` and `city.json` and checks every line against the pinyin dictionary (`--show` prints the
readings, `--show --city` only the city's).

## How it works

- **Recognition:** [SenseVoice-Small](https://github.com/FunAudioLLM/SenseVoice) (int8, 2025-09-09) on device via
  sherpa-onnx; the iPhone's Mandarin recognizer until it is downloaded.
- **Replies:** DeepSeek (`api.deepseek.com`) or Kimi (`api.moonshot.ai`, or `.cn`) with your own API key, any model on
  your account. The prompt and level are adjustable.
- **Voice:** [Kokoro v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) on device (20 voices to pick from);
  the iPhone's Chinese voice until it is downloaded.
- **Tone check:** pitch tracking (YIN) of your recording, split into syllables and matched against the four tone
  shapes, compared with the dictionary tones (`Resources/pinyin.tsv`, from mozillazg's pinyin data) after tone sandhi.
  `Resources/pinyin-extra.tsv` corrects everyday words (neutral tones, 儿 as -r) and wins over the main table. In
  lessons and review the check is against the phrase you were asked to say, not against what was recognized.
- **Review schedule:** a phrase first comes back ten minutes after its lesson, then after 1 day, 3 days, and from
  there each interval is the last one times the card's ease (2.5 to start; lower after "again" or "hard", higher after
  "easy"). Progress is kept in `Application Support/study.json` on the phone.
- **Hands-free:** the mic reopens after every reply; it pauses itself after 20 seconds of silence.
- **Suggest what to say** (off by default): three short answers under each reply, with pinyin and English, to hear and repeat or send.
- **Balance & usage:** Settings shows what is left on the DeepSeek (`/user/balance`) or Kimi (`/users/me/balance`)
  account and the tokens Shuō has used this month and in total.
- **Speed:** the reply streams from the chat model and each sentence is spoken as soon as it arrives; both models are
  loaded and warmed up at launch, run on the two performance cores, and the voice can optionally use the Neural Engine
  (Core ML). Each message shows its timing (recognition time; first spoken word after you stopped).

Every push to `Shuo/` builds `Shuo-unsigned.ipa` into a `shuo-build-N` release. The speech models come from the
`models-shuo-v1` release (`.github/workflows/mirror-shuo-models.yml`).

Build locally: `./scripts/fetch-sherpa-ios.sh && cd Shuo && xcodegen generate && open Shuo.xcodeproj`.
