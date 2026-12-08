# Shuō 说: learn Mandarin through its most useful verbs

A separate iPhone app from Edge. Shuō teaches one verb at a time, every way that verb is used, and builds every
lesson on the phone: sentences are put together fresh from a word list, so no two lessons or reviews are the same and
none of it needs a chat model or a connection.

## What is in it

- **Learn:** the next lesson, what is due for review, and how far along you are.
  - **A verb lesson** takes one high-use verb and up to four of its uses (打: 打电话 make a call, 打车 take a taxi,
    打篮球 play, 打开 open), with a few nouns that go with them. You meet each use in a sentence, say it aloud and get a
    tone check, then practise: hear a sentence and pick its meaning, build the Chinese from word tiles, say which
    meaning the verb has here, pick the verb that belongs in a set phrase, and later say the Chinese from the English.
  - **A pattern lesson** adds one piece of grammar (不, 吗, 了, 过, 把, 被, 得, 比, 因为…所以, 一边…一边 …) and drills
    it with verbs you already know. Patterns start simple and get harder; sentences get longer as they come in.
  - Uses that need a pattern (吃完 needs result complements) come back as a **More uses** lesson once it is learned.
- **Placement check:** on first launch, sentences from each stretch of the course, harder and harder, until they are
  too hard. You start there, and everything before it turns up in review.
- **Review:** every use and pattern comes back on a spaced schedule, each time in a sentence made then. The exercise
  gets harder as the item sticks: pick the meaning, then tiles, then tiles from listening alone, then speaking.
- **Less help as you go:** pinyin sits over each word and fades once you have got that word right a few times (tap a
  word to see its pinyin and meaning). Later on there are more wrong tiles, the voice speaks faster, and more answers
  are spoken from memory.
- **Listen:** short stories about someone's day, written from the verbs you know, read aloud with the text hidden
  until you want it, with questions at the end.
- **Tones:** two-syllable words from the lessons. Hear a word and pick the tone of each syllable, or say it and have
  it checked.
- **Talk:** speak Mandarin with a DeepSeek or Kimi model (your own API key). It replies out loud, checks your tones,
  corrects you, and is told which verbs you have studied. This is the only part that needs a key.

## The word list

`scripts/lexicon.txt` holds everything the app teaches, in teaching order: about 110 verbs with 260 uses, 200 nouns
and 55 sentence patterns. `scripts/build-lexicon.py` checks it (every word has a meaning and a reading, every pattern
fits some use, every use fits some pattern, a few thousand test sentences) and writes `Shuo/Resources/lexicon.json`.

    python3 scripts/build-lexicon.py            # build and check
    python3 scripts/build-lexicon.py --sample   # print sentences for every pattern, made the way the app makes them
    python3 scripts/build-lexicon.py --show     # print the pinyin of every word and use

The script makes sentences with the same steps as `Shuo/Study/Generator.swift`; change the two together. After editing
the word list, read through `--sample` for sentences that are grammatical but silly, and tighten the flags.

## How it works

- **Sentences:** a use of a verb (its objects, places, how-words and English forms) is dropped into a pattern (a
  Chinese template and an English one). Flags on the use say which patterns make sense for it.
- **Order:** the V and L lines of the word list are the course. A lesson teaches the next verb or pattern; sentences
  only use verbs and patterns already learned, and prefer nouns already met.
- **Review schedule:** a new item first comes back ten minutes after its lesson, then after 1 day, 3 days, and from
  there each interval is the last one times the item's ease. A wrong answer brings it back in five minutes.
  Progress is kept in `Application Support/progress.json` on the phone.
- **Recognition:** [SenseVoice-Small](https://github.com/FunAudioLLM/SenseVoice) on device via sherpa-onnx; the
  iPhone's Mandarin recognizer until it is downloaded.
- **Voice:** [Kokoro v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) on device; the iPhone's Chinese voice
  until it is downloaded.
- **Tone check:** pitch tracking (YIN) of your recording, split into syllables and matched against the four tone
  shapes, compared with the tones the sentence calls for after tone sandhi. Readings come from `Resources/pinyin.tsv`
  with `Resources/pinyin-extra.tsv` on top; generated sentences are read word by word, and each use carries the
  reading of its own words (假 is jià in 放假).
- **Talk:** DeepSeek (`api.deepseek.com`) or Kimi (`api.moonshot.ai`, or `.cn`) with your own key; replies stream and
  are spoken sentence by sentence.

Every push to `Shuo/` builds `Shuo-unsigned.ipa` into a `shuo-build-N` release. The speech models come from the
`models-shuo-v1` release (`.github/workflows/mirror-shuo-models.yml`).

Build locally: `./scripts/fetch-sherpa-ios.sh && cd Shuo && xcodegen generate && open Shuo.xcodeproj`.
