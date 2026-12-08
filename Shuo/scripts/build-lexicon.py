#!/usr/bin/env python3
"""Builds Shuo/Resources/lexicon.json from scripts/lexicon.txt, and checks it.

    build-lexicon.py            build and check
    build-lexicon.py --show     also print the pinyin the app will show for every word
    build-lexicon.py --sample   also print sentences made the way the app makes them (Study/Generator.swift follows
                                make() below step by step), to read through after changing the word list

Readings come from Resources/pinyin.tsv with Resources/pinyin-extra.tsv on top, as in the app.
"""
import json
import pathlib
import random
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
RES = ROOT / "Shuo" / "Resources"

# ---------------------------------------------------------------- pinyin, as Tones/Pinyin.swift reads it


def load_table():
    table = {}
    for name in ("pinyin.tsv", "pinyin-extra.tsv"):
        for line in (RES / name).read_text(encoding="utf-8").split("\n"):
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


def word_syllables(words):
    """Readings looked up word by word (so 喝酒 + 吧 never reads as 酒吧), then tone changes across each clause.
    A word is a string, or a token that may carry its own reading in "py"."""
    clauses = [[]]
    for w in words:
        w = {"zh": w} if isinstance(w, str) else w
        if not any(is_hanzi(c) for c in w["zh"]):
            if clauses[-1]:
                clauses.append([])
            continue
        known = w.get("py", "").split()
        found = [{"char": c, "numbered": n} for c, n in zip(w["zh"], known)] if len(known) == len(w["zh"]) else syllables(w["zh"])
        for x in found:
            clauses[-1].append({"char": x["char"], "numbered": x["numbered"], "spoken": tone_of(x["numbered"])})
    return [x for clause in clauses for x in sandhi(clause)]


def reading(words):
    out = []
    for s in word_syllables([words] if isinstance(words, str) else words):
        if s["numbered"] == "r5" and out:
            out[-1] += "r"
            continue
        shown = s["numbered"][:-1] + str(s["spoken"]) if s["char"] in "一不" else s["numbered"]
        out.append(marked(shown))
    return " ".join(out)


# ---------------------------------------------------------------- English verb forms

IRREGULAR = {  # base: (he/she form, past, past participle, -ing)
    "be": ("is", "was", "been", "being"), "have": ("has", "had", "had", "having"),
    "go": ("goes", "went", "gone", "going"), "do": ("does", "did", "done", "doing"),
    "eat": ("eats", "ate", "eaten", "eating"), "drink": ("drinks", "drank", "drunk", "drinking"),
    "see": ("sees", "saw", "seen", "seeing"), "speak": ("speaks", "spoke", "spoken", "speaking"),
    "buy": ("buys", "bought", "bought", "buying"), "come": ("comes", "came", "come", "coming"),
    "give": ("gives", "gave", "given", "giving"), "make": ("makes", "made", "made", "making"),
    "take": ("takes", "took", "taken", "taking"), "know": ("knows", "knew", "known", "knowing"),
    "write": ("writes", "wrote", "written", "writing"), "read": ("reads", "read", "read", "reading"),
    "sleep": ("sleeps", "slept", "slept", "sleeping"), "get": ("gets", "got", "gotten", "getting"),
    "think": ("thinks", "thought", "thought", "thinking"), "feel": ("feels", "felt", "felt", "feeling"),
    "meet": ("meets", "met", "met", "meeting"), "bring": ("brings", "brought", "brought", "bringing"),
    "put": ("puts", "put", "put", "putting"), "run": ("runs", "ran", "run", "running"),
    "send": ("sends", "sent", "sent", "sending"), "spend": ("spends", "spent", "spent", "spending"),
    "sell": ("sells", "sold", "sold", "selling"), "teach": ("teaches", "taught", "taught", "teaching"),
    "understand": ("understands", "understood", "understood", "understanding"),
    "forget": ("forgets", "forgot", "forgotten", "forgetting"), "pay": ("pays", "paid", "paid", "paying"),
    "lose": ("loses", "lost", "lost", "losing"), "tell": ("tells", "told", "told", "telling"),
    "find": ("finds", "found", "found", "finding"), "sit": ("sits", "sat", "sat", "sitting"),
    "leave": ("leaves", "left", "left", "leaving"), "drive": ("drives", "drove", "driven", "driving"),
    "sing": ("sings", "sang", "sung", "singing"), "swim": ("swims", "swam", "swum", "swimming"),
    "draw": ("draws", "drew", "drawn", "drawing"), "choose": ("chooses", "chose", "chosen", "choosing"),
    "keep": ("keeps", "kept", "kept", "keeping"), "let": ("lets", "let", "let", "letting"),
    "hear": ("hears", "heard", "heard", "hearing"), "wear": ("wears", "wore", "worn", "wearing"),
    "fall": ("falls", "fell", "fallen", "falling"), "stand": ("stands", "stood", "stood", "standing"),
    "say": ("says", "said", "said", "saying"), "lend": ("lends", "lent", "lent", "lending"),
    "hold": ("holds", "held", "held", "holding"), "shut": ("shuts", "shut", "shut", "shutting"),
    "catch": ("catches", "caught", "caught", "catching"),
}
DOUBLING = {"chat", "plan", "stop", "jog", "nod"}
AUX = {"can": "can't", "should": "shouldn't", "must": "must not", "may": "may not"}


def inflect(word):
    if word in IRREGULAR:
        return IRREGULAR[word]
    if re.search(r"(s|sh|ch|x|o)$", word):
        s = word + "es"
    elif re.search(r"[^aeiou]y$", word):
        s = word[:-1] + "ies"
    else:
        s = word + "s"
    if word in DOUBLING:
        past, ing = word + word[-1] + "ed", word + word[-1] + "ing"
    elif word.endswith("e"):
        past, ing = word + "d", word[:-1] + "ing"
    elif re.search(r"[^aeiou]y$", word):
        past, ing = word[:-1] + "ied", word + "ing"
    else:
        past, ing = word + "ed", word + "ing"
    return s, past, past, ing


def forms(base):
    """Every English form a pattern can ask for. pres/neg/q are [I, he/she, you/we/they]; q holds {s} for the subject."""
    head, _, rest = base.partition(" ")
    tail = (" " + rest) if rest else ""
    if head == "be":
        return {"base": base, "past": "was" + tail, "pp": "been" + tail, "ing": "being" + tail,
                "pres": ["am" + tail, "is" + tail, "are" + tail],
                "neg": ["am not" + tail, "isn't" + tail, "aren't" + tail],
                "q": ["am {s}" + tail, "is {s}" + tail, "are {s}" + tail], "be": True, "aux": False}
    if head in AUX:
        return {"base": base, "past": base, "pp": base, "ing": base, "pres": [base] * 3,
                "neg": [AUX[head] + tail] * 3, "q": [head + " {s}" + tail] * 3, "be": False, "aux": True}
    s, past, pp, ing = inflect(head)
    return {"base": base, "past": past + tail, "pp": pp + tail, "ing": ing + tail,
            "pres": [base, s + tail, base],
            "neg": ["don't " + base, "doesn't " + base, "don't " + base],
            "q": ["do {s} " + base, "does {s} " + base, "do {s} " + base], "be": False, "aux": False}


# ---------------------------------------------------------------- reading lexicon.txt

KNOWN_FLAGS = {"st", "np", "guo", "cnt", "with", "skill", "sim", "how", "res", "ba", "pot", "bei", "vp", "noneg",
               "mei", "sg", "inv", "loc", "adj", "nonp"}


def fail(message):
    sys.exit("lexicon.txt: " + message)


def parse():
    lex = {"subjects": [], "people": [], "times": [], "places": [], "companions": [], "durations": [], "adverbs": [],
           "reasons": [], "conditions": [], "counts": [], "numbers": [], "nouns": {}, "verbs": [], "patterns": [],
           "track": [], "comps": {}, "glosses": {}}
    funcs = {}
    for number, raw in enumerate((ROOT / "scripts" / "lexicon.txt").read_text(encoding="utf-8").split("\n"), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        tag, _, body = line.partition(" ")
        f = [p.strip() for p in body.split("|")]
        try:
            if tag == "S":
                person = {"zh": f[0].split(), "key": f[0].replace(" ", ""), "en": f[1], "obj": f[2],
                          "agr": {"1": 0, "3": 1, "2": 2, "0": -1}[f[3]], "pron": f[4],
                          "poss": f[5] if len(f) > 5 else "", "plural": len(f) > 6}
                lex["people"].append({"zh": person["zh"], "key": person["key"], "en": person["obj"]})
                if person["agr"] >= 0:
                    lex["subjects"].append(person)
            elif tag in ("T", "D"):
                kind, _, zh = f[0].partition(" ")
                lex["times" if tag == "T" else "durations"].append({"kind": kind, "zh": zh.split(), "en": f[1]})
            elif tag == "P":
                lex["places"].append({"zh": f[0].split(), "key": f[0].replace(" ", ""), "at": f[1], "to": f[2]})
            elif tag == "W":
                lex["companions"].append({"zh": f[0].split(), "key": f[0].replace(" ", ""), "en": f[1]})
            elif tag == "A":
                lex["adverbs"].append({"zh": f[0], "very": f[1], "more": f[2]})
            elif tag in ("X", "Y", "K"):
                lex[{"X": "reasons", "Y": "conditions", "K": "counts"}[tag]].append({"zh": f[0].split(), "en": f[1]})
            elif tag == "Q":
                lex["numbers"].append({"zh": f[0], "en": f[1]})
            elif tag == "F":
                funcs.setdefault(f[0], f[1])
            elif tag == "C":
                lex["comps"][f[0]] = f[1]
            elif tag == "N":
                f += [""] * (5 - len(f))
                lex["nouns"][f[0]] = {"gloss": f[1], "obj": f[2] or f[1], "mw": f[3], "plural": f[4]}
            elif tag == "G":
                opts, need, without = {}, [], []
                for c in f[4].split():
                    if c[0] == "+":
                        need.append(c[1:])
                    elif c[0] == "-":
                        without.append(c[1:])
                    else:
                        key, _, value = c.partition("=")
                        opts[key] = value
                lex["patterns"].append({"id": f[0], "title": f[1], "zh": f[2].split(), "en": f[3], "need": need,
                                        "not": without, "opts": opts, "note": f[5]})
            elif tag == "L":
                lex["track"].append("p:" + f[0])
            elif tag == "V":
                lex["verbs"].append({"zh": f[0], "gloss": f[1], "uses": []})
                lex["track"].append("v:" + f[0])
            elif tag == "U":
                lex["verbs"][-1]["uses"].append(parse_use(lex["verbs"][-1], f))
            else:
                fail(f"line {number}: unknown tag {tag}")
        except (IndexError, KeyError) as e:
            fail(f"line {number}: {e!r} in: {line}")
    lex["funcs"] = funcs
    return lex


def parse_use(verb, f):
    words = f[0].split()
    use = {"verb": verb["zh"], "head": words[0], "comps": [], "rest": [], "flags": [], "objects": [], "places": [],
           "adverbs": [], "dur": "", "ben": "", "need": "", "day": 0, "gloss": ""}
    for w in words[1:]:
        if w.startswith("+"):
            use["comps"].append(w[1:])
        else:
            use["rest"].append(w)
    for field in f[2:]:
        if field.startswith("O:"):
            for word in field[2:].split():
                if is_hanzi(word[0]):
                    key, _, en = word.partition("=")
                    use["objects"].append({"key": key, "en": en})
                else:
                    use["objects"][-1]["en"] += " " + word
        elif field.startswith("P:"):
            use["places"] = field[2:].split()
        elif field.startswith("A:"):
            use["adverbs"] = field[2:].split()
        elif field.startswith("g:"):
            use["gloss"] = field[2:].strip()
        elif field.startswith("py:"):
            use["headpy"] = field[3:].strip()
        else:
            for flag in field.split():
                key, _, value = flag.partition("=")
                if key in ("dur", "ben", "need"):
                    use[key] = value
                elif key == "day":
                    use["day"] = int(value)
                elif key in KNOWN_FLAGS:
                    use["flags"].append(key)
                else:
                    fail(f"unknown flag {flag} on {f[0]}")
    use["f"] = forms(f[1])
    use["id"] = "".join(("+" + c) for c in use["comps"]).join([use["head"], "".join(use["rest"])]) + "|" + f[1]
    if not use["gloss"]:
        use["gloss"] = re.sub(r"\s+", " ", f[1].replace("{O}", "…").replace("{R}", "someone").replace("{VP}", "…"))
    return use


def split_words(text, lex):
    """Cuts an object like 很累 or 这个字 into words the app can gloss."""
    known = lambda w: w in lex["nouns"] or w in lex["funcs"]
    if known(text):
        return [text]
    out, i = [], 0
    while i < len(text):
        for n in range(len(text) - i, 0, -1):
            if known(text[i:i + n]):
                out.append(text[i:i + n])
                i += n
                break
        else:
            fail(f"no meaning for {text[i:]} (in {text})")
    return out


def use_readings(u):
    """How each word of a use is read where it stands: 假 is jià in 放假, 觉 is jiào in 睡觉, 着 is zháo in 睡着."""
    out = {}
    runs, run = [], [u["head"]] + u["comps"]
    for w in u["rest"]:
        if w.startswith("{"):
            runs.append(run)
            run = []
        else:
            run.append(w)
    runs.append(run)
    for run in runs:
        sylls = [x["numbered"] for x in syllables("".join(run))]
        if len(sylls) != sum(len(w) for w in run):
            fail(f"{u['id']}: no reading for part of {''.join(run)}")
        for w in run:
            out[w] = " ".join(sylls[:len(w)])
            sylls = sylls[len(w):]
    if u.get("headpy"):
        out[u["head"]] = u.pop("headpy")
    return out


def finish(lex):
    """Works out the flags patterns ask about, fills in objects, and checks that everything has a meaning and a reading."""
    nouns, funcs = lex["nouns"], lex["funcs"]
    verbs = {v["zh"]: v for v in lex["verbs"]}
    place_keys = {p["key"] for p in lex["places"]}
    adverb_keys = {a["zh"] for a in lex["adverbs"]}
    ids = set()
    for v in lex["verbs"]:
        if not v["uses"]:
            fail(f"{v['zh']} has no uses")
        for u in v["uses"]:
            if u["id"] in ids:   # the same words and English twice (是 + nationality, 是 + job): number the later one
                u["id"] += "#2"
            if u["id"] in ids:
                fail(f"two uses with the id {u['id']}")
            ids.add(u["id"])
            fl = set(u["flags"])
            slots = [w for w in u["rest"] if w.startswith("{")]
            if "{VP}" in slots:
                fl.add("vp")
            if "vp" in fl and "st" not in fl:
                fail(f"{u['id']}: a use that takes another verb must be st")
            if u["f"]["be"] and "st" not in fl:
                fail(f"{u['id']}: 'be …' only works for a state (st)")
            if u["comps"]:
                fl.add("res")
            fl.add("st" if "st" in fl else "act")
            if u["rest"] == ["{O}"]:
                fl.add("obj")
            if "{O}" in slots:
                fl.add("o")
            if "{R}" in slots:
                fl.add("r")
            if u["places"]:
                fl.add("place")
            if u["adverbs"]:
                fl.add("deg")
            if not u["comps"]:
                fl.add("short")
            if u["f"]["be"]:
                fl.add("be")
            if u["f"]["aux"]:
                fl.add("aux")
            for key in ("dur", "ben", "day"):
                if u[key]:
                    fl.add(key)
            if fl & {"place", "with"} and "act" in fl:
                fl.add("plan")   # an ordinary thing to plan, for 如果 / 因为 / 虽然
            if ("{O}" in slots) != bool(u["objects"]):
                fail(f"{u['id']}: objects and {{O}} must come together")
            for needs, flag in (("o", "cnt"), ("res", "ba"), ("res", "pot"), ("res", "bei")):
                if flag in fl and needs not in fl:
                    fail(f"{u['id']}: {flag} needs {needs}")
            if "cnt" in fl and "obj" not in fl:
                fail(f"{u['id']}: cnt needs a plain object")
            for flag in ("ba", "bei"):
                if flag in fl and "o" not in fl:
                    fail(f"{u['id']}: {flag} needs an object")
            if "pot" in fl and len(u["comps"]) != 1:
                fail(f"{u['id']}: pot needs one complement")
            u["flags"] = sorted(fl)
            for o in u["objects"]:
                o["zh"] = split_words(o["key"], lex)
                noun = nouns.get(o["key"])
                if not o["en"]:
                    if not noun:
                        fail(f"{u['id']}: object {o['key']} needs English")
                    o["en"] = noun["obj"]
                o["mw"] = noun["mw"] if noun else ""
                o["plural"] = noun["plural"] if noun else ""
                if "(" in o["en"] or "," in o["en"]:
                    fail(f"{u['id']}: object {o['key']} needs plain English, not '{o['en']}'")
                if o["mw"] and not o["plural"]:
                    fail(f"noun {o['key']} has a measure word but no plural")
            if "cnt" in fl and not any(o["mw"] for o in u["objects"]):
                fail(f"{u['id']}: cnt but no object has a measure word")
            for p in u["places"]:
                if p not in place_keys:
                    fail(f"{u['id']}: unknown place {p}")
            for a in u["adverbs"]:
                if a not in adverb_keys:
                    fail(f"{u['id']}: unknown how-word {a}")
            for c in u["comps"]:
                if c not in lex["comps"]:
                    fail(f"{u['id']}: complement {c} has no C line")
            for w in u["rest"]:
                if not w.startswith("{") and w not in nouns and w not in funcs and w not in verbs:
                    fail(f"{u['id']}: no meaning for {w}")
            u["py"] = use_readings(u)

    # one table of meanings for words that stand in a sentence as they are
    glosses = {}
    for v in lex["verbs"]:
        glosses[v["zh"]] = v["gloss"]
    glosses.update(funcs)
    for zh, n in nouns.items():
        glosses[zh] = n["gloss"]
    for group in ("subjects", "people", "times", "places", "companions", "durations", "reasons", "conditions", "counts"):
        for item in lex[group]:
            for w in item["zh"]:
                if w not in glosses:
                    fail(f"no meaning for {w} (in {''.join(item['zh'])})")
    for a in lex["adverbs"]:
        if a["zh"] not in glosses:
            fail(f"no meaning for {a['zh']}")
    for n in lex["numbers"]:
        glosses.setdefault(n["zh"], n["en"])
    pattern_ids = {p["id"] for p in lex["patterns"]}
    slots = {"S", "S2", "V", "Vh", "Vc", "O", "VV", "NEG", "T", "P", "W", "D", "A", "X", "Y", "K", "Q", "OALT",
             "V2", "O2", "。", "？", "，"}
    for p in lex["patterns"]:
        for w in p["zh"]:
            if w not in slots and w not in glosses:
                fail(f"pattern {p['id']}: no meaning for {w}")
    for t in lex["track"]:
        if t.startswith("p:") and t[2:] not in pattern_ids:
            fail(f"L {t[2:]}: no such pattern")
    placed = {t[2:] for t in lex["track"] if t.startswith("p:")}
    for p in lex["patterns"]:
        if p["id"] != "svo" and p["id"] not in placed:
            fail(f"pattern {p['id']} has no L line")
    lex["glosses"] = glosses
    del lex["funcs"]

    # every character needs a reading
    words = set(glosses) | set(lex["comps"])
    for v in lex["verbs"]:
        for u in v["uses"]:
            words.add(u["head"] + "".join(u["comps"]))
            words.update(o["key"] for o in u["objects"])
    for w in sorted(words):
        if len(syllables(w)) != sum(1 for c in w if is_hanzi(c)):
            fail(f"no reading for part of {w}")
    lex["nouns"] = {zh: {"gloss": n["gloss"], "mw": n["mw"]} for zh, n in nouns.items()}

    # two-syllable words with two full tones, for the tone drills
    tone_words = []
    for zh in list(verbs) + list(nouns):
        s = syllables(zh)
        if len(zh) == 2 and len(s) == 2 and all(1 <= x["spoken"] <= 4 for x in s):
            tone_words.append({"zh": zh, "en": glosses[zh]})
    lex["toneWords"] = tone_words
    return words


# ---------------------------------------------------------------- making sentences (Study/Generator.swift mirrors this)

PUNCT = {"。", "？", "，"}


class Maker:
    def __init__(self, lex, rng):
        self.lex = lex
        self.rng = rng
        self.uses = [u for v in lex["verbs"] for u in v["uses"]]
        self.patterns = {p["id"]: p for p in lex["patterns"]}

    def fits(self, pattern, use):
        fl = set(use["flags"])
        if any(n not in fl for n in pattern["need"]) or any(n in fl for n in pattern["not"]):
            return False
        if "inv" in fl and pattern["opts"].get("inv") != "ok":
            return False
        if "res" in fl and not ({"res", "ba", "pot", "bei"} & set(pattern["need"])) and pattern["opts"].get("res") != "ok":
            return False
        if use["head"] in pattern["zh"]:   # 请请…, 要要…
            return False
        if pattern["opts"].get("obj") == "def" and "o" not in fl:
            return False
        if "P" in pattern["zh"] and pattern["opts"].get("P") == "to" and not self.places(use, True):
            return False
        if ("OALT" in pattern["zh"]) and len(use["objects"]) < 2:
            return False
        return True

    def places(self, use, need_to):
        return [p for p in self.lex["places"] if p["key"] in use["places"] and (p["to"] or not need_to)]

    def inner_ok(self, outer, inner):
        fl = set(inner["flags"])
        if "act" not in fl or "res" in fl or "vp" in fl or "inv" in fl or inner["verb"] == outer["verb"]:
            return False
        if outer["need"] == "skill" and "skill" not in fl:
            return False
        if "nonp" in outer["flags"] and "np" in fl:
            return False
        return True

    def fill(self, use, objform, taken, allowed, avoid_object=None):
        """The words after the verb, and what {O} {R} {VP} stand for in English. None if nothing can fill a slot."""
        tokens, en, nouns = [], {}, []
        chosen = None
        inner = None
        for w in use["rest"]:
            if w == "{O}":
                options = [o for o in use["objects"] if (objform != "qty" or o["mw"]) and o["key"] != avoid_object]
                if not options:
                    return None
                chosen = self.rng.choice(options)
                if objform == "qty":
                    n = self.rng.choice(self.lex["numbers"])
                    tokens.append({"zh": n["zh"] + chosen["mw"], "gloss": n["en"] + " (" + chosen["mw"] + " counts these)"})
                    en["O"] = n["en"] + " " + chosen["plural"]
                elif objform == "def":
                    en["O"] = re.sub(r"^(a|an) ", "the ", chosen["en"])
                else:
                    en["O"] = chosen["en"]
                tokens += [{"zh": z, "gloss": self.lex["glosses"][z]} for z in chosen["zh"]]
                nouns.append(chosen["key"])
            elif w == "{R}":
                options = [p for p in self.lex["people"] if p["key"] not in taken]
                person = self.rng.choice(options)
                taken = taken | clash(person["key"])
                tokens += [{"zh": z, "gloss": self.lex["glosses"][z]} for z in person["zh"]]
                en["R"] = person["en"]
            elif w == "{VP}":
                options = [u for u in allowed if self.inner_ok(use, u)]
                if not options:
                    return None
                inner = self.rng.choice(options)
                got = self.fill(inner, "", taken, allowed)
                if got is None:
                    return None
                tokens.append({"zh": inner["head"], "gloss": inner["gloss"], "verb": True, "py": inner["py"][inner["head"]]})
                tokens += got["tokens"]
                nouns += got["nouns"]
                en["VP"] = put(inner["f"]["base"], got["en"])
            else:
                tokens.append({"zh": w, "gloss": self.lex["glosses"][w], "py": use["py"][w]})
        return {"tokens": tokens, "en": en, "nouns": nouns, "object": chosen, "inner": inner}

    def make(self, pattern, use, allowed=None):
        """One sentence: `use` said in `pattern`. `allowed` are the uses other slots may draw on."""
        lex, rng = self.lex, self.rng
        allowed = self.uses if allowed is None else allowed
        if not self.fits(pattern, use):
            return None
        opts, fl, words = pattern["opts"], set(use["flags"]), pattern["zh"]
        subject = None
        taken = set()
        if opts.get("S") != "none":
            options = [s for s in lex["subjects"]
                       if not (opts.get("S") == "q" and s["agr"] == 0) and not (opts.get("S") == "i" and s["agr"] != 0)
                       and not ("sg" in fl and s["plural"])]
            subject = rng.choice(options)
            taken = clash(subject["key"])
        objform = "qty" if "Q" in words else opts.get("obj", "")
        got = self.fill(use, objform, taken, allowed)
        if got is None:
            return None
        other = None
        if "S2" in words:
            other = rng.choice([p for p in lex["people"] if p["key"] not in taken])
        second = got2 = None
        if "V2" in words:
            want = opts.get("2", "")
            options = []
            for u in allowed:
                f2 = set(u["flags"])
                if u["verb"] == use["verb"] or "act" not in f2 or "res" in f2 or "inv" in f2:
                    continue
                if want == "day<" and not (u["day"] > use["day"] > 0):
                    continue
                if want == "day>" and not (0 < u["day"] < use["day"]):
                    continue
                if want in ("sim", "skill") and want not in f2:
                    continue
                options.append(u)
            if not options:
                return None
            second = rng.choice(options)
            got2 = self.fill(second, "", taken, allowed)
            if got2 is None:
                return None
        alt = None
        if "OALT" in words:
            alt = rng.choice([o for o in use["objects"] if o["key"] != got["object"]["key"]])
        verb = {"zh": use["head"] + "".join(use["comps"]), "gloss": use["gloss"], "verb": True,
                "py": " ".join(use["py"][w] for w in [use["head"]] + use["comps"])}
        word = lambda z: {"zh": z, "gloss": lex["glosses"][z]}
        values = {}
        tokens = []
        for w in words:
            if w == "S":
                tokens += [word(z) for z in subject["zh"]]
            elif w == "S2":
                tokens += [word(z) for z in other["zh"]]
            elif w == "V":
                tokens.append(dict(verb))
            elif w == "Vh":
                tokens.append({"zh": use["head"], "gloss": lex["glosses"].get(use["head"], use["gloss"]), "verb": True,
                               "py": use["py"][use["head"]]})
            elif w == "Vc":
                tokens.append({"zh": use["comps"][0], "gloss": lex["comps"][use["comps"][0]],
                               "py": use["py"][use["comps"][0]]})
            elif w in ("O", "Q"):
                tokens += got["tokens"]
            elif w == "VV":
                tokens.append(dict(verb))
                if got["tokens"]:
                    tokens += got["tokens"] + [dict(verb)]
            elif w == "NEG":
                tokens.append(word("没" if "mei" in fl else "不"))
            elif w == "T":
                t = rng.choice([t for t in lex["times"] if t["kind"] == opts["T"]])
                tokens += [word(z) for z in t["zh"]]
                values["T"] = t["en"]
            elif w == "P":
                p = rng.choice(self.places(use, opts.get("P") == "to"))
                tokens += [word(z) for z in p["zh"]]
                values["P"], values["Pto"] = p["at"], p["to"]
            elif w == "W":
                c = rng.choice([c for c in lex["companions"] if c["key"] not in taken])
                tokens += [word(z) for z in c["zh"]]
                values["W"] = c["en"]
            elif w == "D":
                d = rng.choice([d for d in lex["durations"] if d["kind"] == use["dur"]])
                tokens += [word(z) for z in d["zh"]]
                values["D"] = d["en"]
            elif w == "A":
                pick = rng.choice(use["adverbs"])
                a = next(a for a in lex["adverbs"] if a["zh"] == pick)
                tokens.append(word(a["zh"]))
                values["A"], values["Aer"] = a["very"], a["more"]
            elif w in ("X", "Y", "K"):
                c = rng.choice(lex[{"X": "reasons", "Y": "conditions", "K": "counts"}[w]])
                tokens += [word(z) for z in c["zh"]]
                values[w] = c["en"]
            elif w == "OALT":
                tokens += [word(z) for z in alt["zh"]]
                values["Oalt"] = alt["en"]
            elif w == "V2":
                tokens.append({"zh": second["head"], "gloss": second["gloss"], "verb": True,
                               "py": second["py"][second["head"]]})
            elif w == "O2":
                tokens += got2["tokens"]
            elif w in PUNCT:
                tokens.append({"zh": w, "gloss": "", "punct": True})
            else:
                tokens.append(word(w))
        f = use["f"]
        agr = subject["agr"] if subject else 2
        if subject:
            values.update({"s": subject["en"], "so": subject["obj"], "he": subject["pron"],
                           "do": ["do", "does", "do"][agr], "be": ["am", "is", "are"][agr],
                           "have": ["have", "has", "have"][agr]})
        values["my"] = subject["poss"] if subject else opts.get("my", "your")
        for name in ("base", "past", "pp", "ing"):
            values[name] = put(f[name], got["en"])
        for name in ("pres", "neg", "q"):
            values[name] = put(f[name][agr], got["en"])
        values["pres3"] = put(f["pres"][1], got["en"])
        values["bare"] = put(f["base"], {})
        values["passive"] = put(f["pp"], {})
        values["Odef"] = got["en"].get("O", "")
        values["prep"] = use["ben"]
        if other:
            values["o2"] = other["en"]
        if second:
            f2 = second["f"]
            values["base2"] = put(f2["base"], got2["en"])
            values["ing2"] = put(f2["ing"], got2["en"])
            values["pres2"] = put(f2["pres"][agr], got2["en"])
        en = pattern["en"]
        for _ in range(2):  # {q} holds {s}, objects can hold {my}
            en = re.sub(r"\{(\w+)\}", lambda m: values.get(m.group(1), m.group(0)), en)
        en = re.sub(r"\s+", " ", en).strip()
        en = en[0].upper() + en[1:]
        if "{" in en:
            fail(f"pattern {pattern['id']} with {use['id']}: unfilled {en}")
        return {"zh": "".join(t["zh"] for t in tokens), "en": en, "tokens": tokens, "pattern": pattern["id"],
                "use": use["id"], "nouns": got["nouns"] + (got2["nouns"] if got2 else [])}


def clash(key):
    """The people who can't appear again beside this one (我 and 我们, the same person twice)."""
    out = {key}
    if key in ("我", "我们"):
        out |= {"我", "我们"}
    if key in ("他", "他们", "她"):
        out |= {key, "他们"} if key != "他们" else {"他", "她", "他们"}
    if key.startswith("我") and len(key) > 1 and key != "我们":
        out |= {key}
    return out


def put(form, en):
    out = form
    for slot in ("O", "R", "VP"):
        out = out.replace("{" + slot + "}", en.get(slot, ""))
    return re.sub(r"\s+", " ", out).strip()


def sample(lex, count):
    rng = random.Random(7)
    maker = Maker(lex, rng)
    for p in lex["patterns"]:
        fitting = [u for u in maker.uses if maker.fits(p, u)]
        print(f"\n== {p['id']}: {p['title']}   ({len(fitting)} uses)")
        if not fitting:
            fail(f"pattern {p['id']} fits no use")
        shown = 0
        for _ in range(count * 6):
            s = maker.make(p, rng.choice(fitting))
            if s:
                print(f"   {s['zh']}   {reading(s['tokens'])}\n      {s['en']}")
                shown += 1
                if shown == count:
                    break
    reachable = 0
    for u in maker.uses:
        if any(maker.fits(p, u) for p in lex["patterns"]):
            reachable += 1
        else:
            fail(f"no pattern fits {u['id']}")
    print(f"\nall {reachable} uses fit at least one pattern")


def main():
    lex = parse()
    words = finish(lex)
    if "--show" in sys.argv:
        for w in sorted(words):
            print(w, "\t", reading(w))
        for v in lex["verbs"]:
            for u in v["uses"]:
                print(u["id"], "\t", " ".join(marked(x) for w in u["py"].values() for x in w.split()))
    if "--sample" in sys.argv:
        after = sys.argv[sys.argv.index("--sample") + 1:]
        sample(lex, int(after[0]) if after and after[0].isdigit() else 5)
    # a self-check of every pattern against every use it fits, so a bad template can't reach the phone
    maker = Maker(lex, random.Random(1))
    made = 0
    for p in lex["patterns"]:
        for u in maker.uses:
            for _ in range(3):
                if maker.make(p, u):
                    made += 1
    out = RES / "lexicon.json"
    out.write_text(json.dumps(lex, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    uses = sum(len(v["uses"]) for v in lex["verbs"])
    print(f"{out.relative_to(ROOT)}: {len(lex['verbs'])} verbs, {uses} uses, {len(lex['nouns'])} nouns, "
          f"{len(lex['patterns'])} patterns, {len(lex['toneWords'])} tone words; {made} test sentences made",
          file=sys.stderr)


if __name__ == "__main__":
    main()
