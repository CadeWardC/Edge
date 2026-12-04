#!/usr/bin/env python3
"""Builds Shuo/Resources/course.json from scripts/course.txt.

Also reads every line the way the app does (Resources/pinyin.tsv, then Resources/pinyin-extra.tsv on top,
longest phrase first, then tone sandhi) so the readings can be checked: run with --show to print them.
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
RES = ROOT / "Shuo" / "Resources"


def load_table():
    table = {}
    for name in ("pinyin.tsv", "pinyin-extra.tsv"):
        path = RES / name
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8").split("\n"):
            if "\t" not in line or line.startswith("#"):
                continue
            key, reading = line.split("\t", 1)
            table[key] = reading.strip()
    return table


TABLE = load_table()
ORDINAL = set("第十零一二三四五六七八九百千万周期")
MARKS = {"a": "āáǎà", "e": "ēéěè", "i": "īíǐì", "o": "ōóǒò", "u": "ūúǔù", "ü": "ǖǘǚǜ"}


def is_hanzi(c):
    return 0x4E00 <= ord(c) <= 0x9FFF or 0x3400 <= ord(c) <= 0x4DBF


def tone_of(numbered):
    return int(numbered[-1]) if numbered[-1].isdigit() else 5


def sandhi(clause):
    s = [dict(x) for x in clause]
    for i, x in enumerate(s):
        nxt = tone_of(s[i + 1]["numbered"]) if i + 1 < len(s) else None
        if x["char"] == "不" and tone_of(x["numbered"]) == 4 and nxt == 4:
            x["spoken"] = 2
        if x["char"] == "一" and tone_of(x["numbered"]) == 1 and nxt is not None:
            prev = s[i - 1]["char"] if i > 0 else ""
            if prev not in ORDINAL:
                x["spoken"] = 2 if nxt in (4, 5) else 4
    i = 0
    while i < len(s):
        if s[i]["spoken"] != 3:
            i += 1
            continue
        j = i
        while j + 1 < len(s) and s[j + 1]["spoken"] == 3:
            j += 1
        for k in range(i, j):
            s[k]["spoken"] = 2
        i = j + 1
    return s


def syllables(text):
    clauses = [[]]
    i = 0
    while i < len(text):
        if not is_hanzi(text[i]):
            if clauses[-1]:
                clauses.append([])
            i += 1
            continue
        matched = False
        for n in range(min(4, len(text) - i), 1, -1):
            piece = text[i:i + n]
            if not all(is_hanzi(c) for c in piece) or piece not in TABLE:
                continue
            sylls = TABLE[piece].split(" ")
            if len(sylls) != n:
                continue
            for c, s in zip(piece, sylls):
                clauses[-1].append({"char": c, "numbered": s, "spoken": tone_of(s)})
            i += n
            matched = True
            break
        if not matched:
            if text[i] in TABLE:
                s = TABLE[text[i]]
                clauses[-1].append({"char": text[i], "numbered": s, "spoken": tone_of(s)})
            i += 1
    return [x for clause in clauses for x in sandhi(clause)]


def marked(numbered):
    tone = tone_of(numbered)
    base = list(numbered[:-1].replace("v", "ü"))
    if tone == 5:
        return "".join(base)
    target = next((k for k, c in enumerate(base) if c in "ae"), None)
    if target is None:
        target = next((k for k, c in enumerate(base) if c == "o" and k + 1 < len(base) and base[k + 1] == "u"), None)
    if target is None:
        found = [k for k, c in enumerate(base) if c in "iouü"]
        target = found[-1] if found else None
    if target is None:
        return "".join(base)
    base[target] = MARKS[base[target]][tone - 1]
    return "".join(base)


def reading(text):
    """The pinyin the app shows (一 and 不 with their changed tone, -r joined on), plus other tone changes in brackets."""
    out = []
    for s in syllables(text):
        if s["numbered"] == "r5" and out:
            out[-1] += "r"
            continue
        shown = s["numbered"][:-1] + str(s["spoken"]) if s["char"] in "一不" else s["numbered"]
        out.append(marked(shown) + ("" if s["spoken"] == tone_of(shown) else f"({s['spoken']})"))
    return " ".join(out)


def parse():
    units, stories, tone_words = [], [], []
    lesson = story = None
    for raw in (ROOT / "scripts" / "course.txt").read_text(encoding="utf-8").split("\n"):
        line = raw.strip()
        if not line or line.startswith("# ") or line == "#":
            continue
        tag, rest = line[:2], [p.strip() for p in line[2:].split("|")]
        if tag == "==":
            units.append({"title": rest[0], "lessons": []})
            story = None
        elif tag == "##":
            lesson = {"id": rest[0], "title": rest[1], "goal": rest[2], "note": "", "items": []}
            units[-1]["lessons"].append(lesson)
            story = None
        elif tag == "!!":
            lesson["note"] = line[2:].strip()
        elif tag == "~~":
            story = {"id": "story-" + rest[0], "title": rest[1], "english": rest[2], "lines": [], "questions": []}
            stories.append(story)
            lesson = None
        elif tag == "??":
            story["questions"].append({"q": rest[0], "options": rest[1:], "answer": 0})
        elif tag == "%%":
            tone_words.append({"zh": rest[0], "en": rest[1]})
        else:
            zh, en = [p.strip() for p in line.split("|")]
            (story["lines"] if story is not None else lesson["items"]).append({"zh": zh, "en": en})
    return {"units": units, "stories": stories, "toneWords": tone_words}


def parse_city():
    """scripts/city.txt: the districts of the game, each with errands (scenes) made of beats."""
    districts = []
    scene = None
    said = None        # what the person says before the next thing the player does

    def close():
        # a line from the person with nothing after it is their goodbye
        nonlocal said
        if said is not None:
            scene["farewell"] = said
            said = None

    for raw in (ROOT / "scripts" / "city.txt").read_text(encoding="utf-8").split("\n"):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        tag, body = line[:2], line[2:].strip()
        parts = [p.strip() for p in body.split("|")]
        if tag in ("@@", ">>"):
            close()
        if tag == "@@":
            districts.append({"id": parts[0], "zh": parts[1], "name": parts[2], "emoji": parts[3],
                              "cost": int(parts[4]), "blurb": parts[5], "scenes": []})
        elif tag == ">>":
            scene = {"id": parts[0], "title": parts[1], "place": parts[2], "placeEmoji": parts[3],
                     "personEmoji": parts[4], "person": parts[5], "situation": "", "beats": [], "farewell": None}
            districts[-1]["scenes"].append(scene)
        elif tag == "::":
            scene["situation"] = body
        elif tag == "N:":
            assert said is None, f"two lines in a row from the person in {scene['id']}"
            said = {"zh": parts[0], "en": parts[1]}
        elif tag == "S:":
            goal, rest = body.split("|", 1)
            accept = []
            for pair in rest.split(";"):
                zh, en = [p.strip() for p in pair.split("|")]
                accept.append({"zh": zh, "en": en})
            scene["beats"].append({"says": said, "kind": "say", "goal": goal.strip(), "accept": accept, "options": []})
            said = None
        elif tag == "A:":
            assert said is not None and len(parts) == 3, f"an action needs a line to act on, and three options: {scene['id']}"
            scene["beats"].append({"says": said, "kind": "act", "goal": "", "accept": [], "options": parts})
            said = None
        else:
            raise AssertionError("city.txt: " + line)
    close()
    for d in districts:
        for s in d["scenes"]:
            assert s["situation"] and len(s["beats"]) >= 3, s["id"]
            assert any(b["kind"] == "say" for b in s["beats"]), s["id"]
    return districts


def city_lines(districts):
    out = []
    for d in districts:
        for s in d["scenes"]:
            for b in s["beats"]:
                if b["says"]:
                    out.append(b["says"])
                out += b["accept"]
            if s["farewell"]:
                out.append(s["farewell"])
    return out


def main():
    course = parse()
    city = parse_city()
    lessons = [l for u in course["units"] for l in u["lessons"]]
    assert len({l["id"] for l in lessons}) == len(lessons), "lesson ids must be unique"
    for l in lessons:
        assert l["items"] and l["note"], l["id"]
        assert len({i["zh"] for i in l["items"]}) == len(l["items"]), l["id"]
    for s in course["stories"]:
        assert s["lines"] and len(s["questions"]) >= 2, s["id"]
        assert all(len(q["options"]) == 3 for q in s["questions"]), s["id"]
    for w in course["toneWords"]:
        sylls = syllables(w["zh"])
        assert len(sylls) == 2 and all(1 <= s["spoken"] <= 4 for s in sylls), w["zh"]
    every = [i for l in lessons for i in l["items"]] + [i for s in course["stories"] for i in s["lines"]] + course["toneWords"]
    scenes = [s for d in city for s in d["scenes"]]
    assert len({s["id"] for s in scenes}) == len(scenes), "scene ids must be unique"
    if "--city" in sys.argv:
        every = []
    every += city_lines(city)
    for item in every:
        count = sum(1 for c in item["zh"] if is_hanzi(c))
        assert len(syllables(item["zh"])) == count, f"no reading for part of {item['zh']}"
    if "--show" in sys.argv:
        for item in every:
            print(item["zh"], "\t", reading(item["zh"]))
    (RES / "city.json").write_text(json.dumps({"districts": city}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Shuo/Resources/city.json: {len(city)} districts, {len(scenes)} errands, "
          f"{sum(len(s['beats']) for s in scenes)} beats", file=sys.stderr)
    out = RES / "course.json"
    out.write_text(json.dumps(course, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{out.relative_to(ROOT)}: {len(lessons)} lessons, {sum(len(l['items']) for l in lessons)} phrases, "
          f"{len(course['stories'])} stories, {len(course['toneWords'])} tone words", file=sys.stderr)


if __name__ == "__main__":
    main()
