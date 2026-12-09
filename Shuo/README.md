# Shuō 说: Mandarin vocab sheets, verbs first

A separate iPhone app from Edge. Shuō is a set of vocab sheets: mostly everyday verbs, with a few nouns that go with
them, most common first. Everything is on the phone; nothing but Talk needs a chat model or a connection.

## What is in it

- **Words:** fourteen sheets of about a dozen words each (eight verbs, up to five nouns), Chinese and pinyin on the
  left, English on the right.
  - **Cover and recall:** hide the English or the Chinese column and tap a row to check yourself, like folding a paper
    sheet. Tap any word to hear it.
  - **Quiz:** a short quiz on the sheet's words: pick the meaning, pick the word, and say a few aloud. A miss comes
    round once more. Finishing it ticks the sheet off.
  - **Practise in sentences (optional):** the sheet's verbs in sentences made on the spot, using the verbs of every
    sheet up to it. Later sheets bring harder patterns (了, 过, 把, 被, 因为…所以 …), longer sentences, more wrong
    tiles and a faster voice. Pinyin sits over each word and fades as the word sticks.
- **Review:** every quizzed word comes back on a spaced schedule for one quick question.
- **Listen:** short stories about someone's day, written from the verbs you know, read aloud with the text hidden
  until you want it, with questions at the end.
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
- **Order:** the V and L lines of the word list set the order. Verbs are cut into sheets of eight
  (`Shuo/Study/Sheets.swift`); a sheet's sentence practice uses the patterns that come before its last verb.
- **Review schedule:** a word first comes back ten minutes after its quiz, then after 1 day, 3 days, and from there
  each interval is the last one times the word's ease. A wrong answer brings it back in five minutes. Progress is kept
  in `Application Support/progress.json` on the phone.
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
