#!/usr/bin/env python3
"""Builds Shuo/Resources/cedict.tsv, the dictionary the Watch tab looks words up in, from CC-CEDICT.

    python3 scripts/build-cedict.py path/to/cedict_ts.u8

CC-CEDICT: https://www.mdbg.net/chinese/dictionary?page=cc-cedict (CC BY-SA 4.0). It is also in the `hanzi` npm
package as lib/data/cedict_ts.u8.js.

Each line of the output is `word<TAB>reading<TAB>meaning` (simplified characters, numbered pinyin, a few senses).
A word with several readings has several lines, most useful first. A traditional form that differs from the
simplified one gets a line `traditional<TAB>=<TAB>simplified`.
"""
import re
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "Shuo" / "Resources" / "cedict.tsv"
LINE = re.compile(r"^(\S+) (\S+) \[([^\]]*)\] /(.*)/\s*$")

MAX_SENSES = 4
MAX_CHARS = 110


def is_hanzi(c):
    v = ord(c)
    return 0x4E00 <= v <= 0x9FFF or 0x3400 <= v <= 0x4DBF


def clean_senses(raw):
    senses = []
    for s in raw.split("/"):
        s = s.strip()
        if not s or s.startswith(("CL:", "Taiwan pr.", "also pr.", "(Note", "abbr. for", "(Tw)")):
            continue
        # "[zhong1 guo2]" style readings inside a meaning are noise for a quick look-up
        s = re.sub(r"\[[a-zA-Z0-9: ]+\]", "", s)
        s = re.sub(r"\b(\S+)\|(\S+)", r"\2", s)   # 臺灣|台湾 -> 台湾
        s = re.sub(r"\s+", " ", s).strip()
        if s and s not in senses:
            senses.append(s)
    out = []
    length = 0
    for s in senses[:MAX_SENSES]:
        if out and length + len(s) > MAX_CHARS:
            break
        out.append(s)
        length += len(s) + 2
    return "; ".join(out)


def weak(meaning):
    """Entries that should come after the others for the same word."""
    m = meaning.lower()
    return (m.startswith("surname") or "variant of" in m or m.startswith("old variant")
            or m.startswith("used in") or m.startswith("see ") or m.startswith("(archaic)"))


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    entries = {}   # simplified -> [(reading, meaning, proper noun, order)]
    trad = {}
    order = 0
    for line in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines():
        if line.startswith("#"):
            continue
        m = LINE.match(line)
        if not m:
            continue
        t, s, reading, raw = m.groups()
        if not all(is_hanzi(c) for c in s):
            continue
        proper = reading[:1].isupper()
        reading = reading.lower().replace("u:", "v").strip()
        if len(reading.split()) != len(s):
            continue
        meaning = clean_senses(raw)
        if not meaning:
            continue
        order += 1
        entries.setdefault(s, []).append((reading, meaning, proper, order))
        if t != s and all(is_hanzi(c) for c in t) and len(t) == len(s):
            trad.setdefault(t, s)

    lines = []
    for word in sorted(entries):
        seen = set()
        # everyday senses first, then names (capitalised readings), then variants and surnames
        group = sorted(entries[word], key=lambda e: (weak(e[1]), e[2], e[3]))
        common = [e for e in group if not weak(e[1])] or group
        for reading, meaning, _, _ in common[:4]:
            if (reading, meaning) in seen:
                continue
            seen.add((reading, meaning))
            lines.append(f"{word}\t{reading}\t{meaning}")
    for t in sorted(trad):
        if t not in entries:
            lines.append(f"{t}\t=\t{trad[t]}")

    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    words = len(entries)
    print(f"{OUT.name}: {words} words, {len(trad)} traditional forms, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
