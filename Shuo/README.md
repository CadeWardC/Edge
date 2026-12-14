# Shuō 说: Mandarin vocab sheets, verbs first

A separate iPhone app from Edge. Shuō is a set of vocab sheets: mostly everyday verbs, with a few nouns that go with
them, most common first. A Watch tab adds your own Chinese videos with tappable subtitles. Everything is on the phone;
only Talk, and English translations in Watch, need a chat model or a connection.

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
- **Watch:** your own Chinese videos, swiped through one per page like a feed, with Chinese, pinyin and English
  under every line, timed to the audio. Tap any word and the video waits while its meaning shows over the line; save
  it and it joins Review. Slow a clip down, replay a line, step line by line, and choose pinyin on every word, on new
  words only, or none.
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

## Watch

Videos come from one of two places, and stay there:

- **A folder in Files** (iCloud Drive works best). The app downloads the clip on screen and the next two, and hands
  the others back to iCloud (`evictUbiquitousItem`) unless *Keep videos on this iPhone* is on. Google Drive, Dropbox
  and Nextcloud folders work through their own apps too, but those apps keep their own copies.
- **Nextcloud, or any WebDAV server** (`Watch/WebDAV.swift`): server address, username and an app password (kept in
  the Keychain), and a folder. The clip on screen streams; the next two download ahead into `Caches/WatchVideos`,
  and each is deleted once it is swiped past. The cache has a size limit (oldest first), can download ahead on
  Wi-Fi only, and the next 10 or 25 clips can be downloaded for watching offline. Transcripts are uploaded back into
  the folder. Plain `http://` works for servers on the local network (or Tailscale); anything else needs HTTPS.

**Choosing and keeping videos.** The list button (top right) shows every video by folder, with a search field and
*All / Not watched / Kept*. Tap one to go to it in the feed. The arrow next to a video keeps it on the phone (*Keep
all* for a folder): kept videos download one after the other, stay until they are let go, and play without a
connection. From a server they sit in `Application Support/WatchKept`, outside the cache and its size limit, and
the folder's last list is remembered (`watch-listing.json`), so when the server can't be reached the feed still
opens, with the videos on the phone first. From Files, a kept video simply isn't handed back to iCloud.

Videos can sit in folders inside the chosen one (up to four levels down), so each video can have a folder of its
own: the folder's name is then shown as its title, and its subtitle files and transcript sit next to it. Other
files (`.json`, `.txt`, manifests) are left alone.

Each video's subtitles are made once, in this order of preference:

1. **A subtitle file** next to it with the same name: `name.zh.srt` (or `.chs`, `.sc`, `.vtt` …), then `name.srt`,
   then any other `name.*.srt`; the first with Chinese in it is used. `name.en.srt` adds the English. Cues with a
   Chinese and an English line keep both, and a pinyin line between them (Chinese / pinyin / English) is skipped.
2. **Chinese subtitles in the picture**, read with Vision text recognition from the lower part of two frames a
   second (after a quick look at eight frames to see whether there are any). Text on screen most of the time, like a
   channel name, is left out.
3. **The speech**, cut at pauses into lines of up to 12 seconds and recognized with SenseVoice (or the iPhone's
   recognizer until it is downloaded).

Videos up to about 10 minutes work well. Subtitles show up while they are being made (every 20 seconds of video
read from the picture, every five spoken lines, every twenty translated lines), so a long video can be watched
before it is finished, and a scrub bar shows the time and lets you jump around.

With *Shorter lines* (on by default, Watch menu) a long line is shown in pieces of about twelve characters: cut at
its commas and full stops first, then between words, each piece on screen for its share of the line's time. The
English is cut the same way when it has as many clauses, and otherwise stays whole under each piece.

Lines are cut into words with the dictionary and given pinyin with the same readings and tone rules as the rest of
the app. With a DeepSeek or Kimi key, the chat model then translates each line and re-cuts it into words, each with
its meaning in that line (twenty lines a request). The transcript is kept in `Application Support/Watch/` and written
next to the video as `name.shuo.json`, so another phone, or a reinstall, doesn't make it again.

Tapping a word stops the video and shows the word over its line: pinyin, its meaning in the line, the dictionary's
senses, and what each character means on its own. It is said aloud (*Say a word when tapped*, Watch menu). Another
word of the line can be tapped straight away; tapping the video, or the same word again, carries on. From there:
the bookmark saves it, *Hear the line* plays the line again, and *More* opens a card with every dictionary entry,
the line word by word (tap one to switch to it), and the other lines of the video with the word in them, each
playable. Every tapped word is remembered (`Application Support/watch-lookups.json`, the latest 300): it gets dots
under it in later subtitles, the third tap suggests saving it, and Saved words lists the ones tapped and not saved,
with how often.

The dictionary is `Resources/cedict.tsv`, a shortened CC-CEDICT (CC BY-SA 4.0) made by `scripts/build-cedict.py`:

    python3 scripts/build-cedict.py path/to/cedict_ts.u8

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
