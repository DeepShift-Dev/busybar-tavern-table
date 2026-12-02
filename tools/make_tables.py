#!/usr/bin/env python3
"""
Turns TABLES.md into src/tables.ts, and checks that everything fits the BUSY Bar's displays.

    python3 tools/make_tables.py        (standard library only; run from the app's folder or anywhere)

Checks, with the fonts' own letter widths (read from busy-lib's font maps):
  - every top line, in its widest possible roll, fits the front display's 70 pixels in the small font;
  - a whole roll fits the back display: its top line in the normal font, then its line and gm lines in the small
    font, wrapped to 140 pixels, at most BACK_LINES lines;
  - every {list} a template names exists, every list is used, and no entry is empty or has non-ASCII letters;
  - every line of TABLES.md is understood: a typo such as "lines:" stops the script instead of being dropped;
  - with either tone (the Tone setting: Light leaves out [dark] entries, Dark leaves out [light] ones), every list
    still has at least MIN_ENTRIES entries to roll from.

A failed check stops the script with the reason; src/tables.ts is written only when all pass.

The lists go into the app each as one string, entries separated by newlines: the app finds an entry by counting
newlines, so the lists cost little more memory than their letters. Each list is written light entries first, then
the untagged ones, then the dark ones, and TONES gives how many light and dark entries a list has: a tone is then just
a range of places to roll from, at no cost in memory.
"""

import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
SOURCE = APP / "TABLES.md"
OUT = APP / "src/tables.ts"
FONTS = APP / "node_modules/@busy-app/busy-lib/dist/Utils/font/maps"

FRONT_ROOM = 70
BACK_ROOM = 140
BACK_LINES = 6
MIN_ENTRIES = 8
TAGS = ("light", "dark")


def font_widths(name):
    """How far each printable ASCII letter moves the pen in a font, in pixels."""
    raw = json.loads((FONTS / f"{name}.json").read_text())["fonts"][name]
    runs, table, prev = raw["runs"], [], raw["firstCode"]
    for i in range(0, len(runs), 5):
        first = prev + runs[i]
        last = first + runs[i + 1]
        table.append((first, last, runs[i + 2]))
        prev = last
    return {chr(c): next((w for a, b, w in table if a <= c <= b), raw["fallback"][0]) for c in range(32, 127)}


SMALL = font_widths("small")
NORMAL = font_widths("normal")


def width(text, widths):
    return sum(widths[c] for c in text) - 1 if text else 0


def wrap(text, room, widths):
    lines, line = [], ""
    for word in text.split(" "):
        longer = word if line == "" else f"{line} {word}"
        if line and width(longer, widths) > room:
            lines.append(line)
            line = word
        else:
            line = longer
    if line:
        lines.append(line)
    return lines


def parse():
    tables, lists = [], {}
    table = form = current = None
    for number, raw in enumerate(SOURCE.read_text().splitlines(), 1):
        line = raw.rstrip()
        where = f"TABLES.md line {number}"
        if line.startswith("## "):
            table = {"name": line[3:].strip(), "forms": []}
            tables.append(table)
            form = current = None
        elif line.startswith("### "):
            current = line[4:].strip()
            if current in lists:
                sys.exit(f"{where}: list {current} is defined twice")
            lists[current] = {"light": [], "": [], "dark": []}
        elif line.startswith("key:") and table is not None:
            for part in line.split("|"):
                k, _, v = part.partition(":")
                table[k.strip()] = v.strip()
        elif line.startswith("top:") and table is not None:
            form = {"top": line[4:].strip(), "line": "", "gm": []}
            table["forms"].append(form)
        elif line.startswith("line:") and form is not None:
            form["line"] = line[5:].strip()
        elif line.startswith("gm:") and form is not None:
            form["gm"].append(line[3:].strip())
        elif line.startswith("- ") and current is not None:
            entry = line[2:].strip()
            tag = ""
            if entry.startswith("["):
                tag, _, entry = entry[1:].partition("]")
                entry = entry.strip()
                if tag not in TAGS:
                    sys.exit(f"{where}: a tag is [light] or [dark], not [{tag}]")
            if not entry or any(not (32 <= ord(c) <= 126) for c in entry):
                sys.exit(f"{where}: an entry must be printable ASCII and not empty")
            if "{" in entry or "}" in entry:
                sys.exit(f"{where}: an entry cannot hold braces")
            lists[current][tag].append(entry)
        elif table is not None and line.strip() and not line.startswith(("# ", "**", "-")) and current is None:
            sys.exit(f"{where}: not understood (expected key:, top:, line:, gm: or a ### list): {line}")
        elif current is not None and line.strip():
            sys.exit(f"{where}: a list holds only '- ' entries: {line}")
    for t in tables:
        if not t["forms"]:
            sys.exit(f"TABLES.md: the table {t['name']} has no top: line")
    tones = {name: (len(parts["light"]), len(parts["dark"])) for name, parts in lists.items()}
    flat = {name: parts["light"] + parts[""] + parts["dark"] for name, parts in lists.items()}
    return tables, flat, tones


def names_in(template):
    return re.findall(r"\{(\w+)\}", template)


def widest(template, lists, widths):
    """The template filled with the entry of each list that is widest in this font."""
    return re.sub(r"\{(\w+)\}", lambda m: max(lists[m.group(1)], key=lambda e: width(e, widths)), template)


def check(tables, lists, tones):
    used = set()
    problems = []
    for table in tables:
        for key in ("key", "color", "note"):
            if key not in table:
                problems.append(f"{table['name']}: no {key}")
        if width(table["name"], NORMAL) > 56:
            problems.append(f"{table['name']}: the name is too wide for the picker")
        if width(table.get("note", ""), SMALL) > 56:
            problems.append(f"{table['name']}: the note '{table.get('note')}' is wider than 56 px")
        for form in table["forms"]:
            for template in [form["top"], form["line"], *form["gm"]]:
                for name in names_in(template):
                    if name not in lists:
                        problems.append(f"{table['name']}: no list called {name}")
                    used.add(name)
            if any(name not in lists for t in [form["top"], form["line"], *form["gm"]] for name in names_in(t)):
                continue
            for name in names_in(form["top"]):
                for entry in lists[name]:
                    alone = form["top"].replace("{" + name + "}", entry)
                    filled = widest(alone, lists, SMALL)
                    if width(filled, SMALL) > FRONT_ROOM:
                        problems.append(f"{table['name']}: top line too wide ({width(filled, SMALL)} px): {filled}")
                        break
            top = widest(form["top"], lists, NORMAL)
            if width(top, NORMAL) > BACK_ROOM:
                problems.append(f"{table['name']}: top line too wide for the back display: {top}")
            rows = sum(len(wrap(widest(t, lists, SMALL), BACK_ROOM, SMALL)) for t in [form["line"], *form["gm"]])
            if rows > BACK_LINES:
                problems.append(f"{table['name']}: a roll can take {rows} lines on the back display, more than {BACK_LINES}")
    for name in lists:
        if name not in used:
            problems.append(f"list {name} is not used by any table")
        light, dark = tones[name]
        for tone, count in (("Light", len(lists[name]) - dark), ("Dark", len(lists[name]) - light)):
            if count < MIN_ENTRIES:
                problems.append(f"list {name} has only {count} entries in the {tone} tone")
        if len(set(lists[name])) != len(lists[name]):
            dupes = sorted({e for e in lists[name] if lists[name].count(e) > 1})
            problems.append(f"list {name} repeats: {', '.join(dupes)}")
    if problems:
        sys.exit("TABLES.md does not fit:\n  " + "\n  ".join(problems))


def ts_string(text):
    return json.dumps(text)


def write(tables, lists, tones):
    widths = "".join(chr(48 + SMALL[chr(c)]) for c in range(32, 127))
    normal = "".join(chr(48 + NORMAL[chr(c)]) for c in range(32, 127))
    out = [
        "// Made by tools/make_tables.py from TABLES.md: edit that file, not this one.",
        "",
        "export interface Form {",
        "  /** The front display's first line; it always fits. */",
        "  readonly top: string;",
        "  /** The second line: scrolled by the bar when it is long. */",
        "  readonly line: string;",
        "  /** Lines for the game master, on the back display only. */",
        "  readonly gm: readonly string[];",
        "}",
        "",
        "export interface Table {",
        "  readonly key: string;",
        "  readonly name: string;",
        "  /** Under the name in the picker. */",
        "  readonly note: string;",
        "  readonly color: string;",
        "  readonly forms: readonly Form[];",
        "}",
        "",
        "/** How far each letter moves the pen, codes 32 to 126, as the character's code less 48, in three fonts. */",
        f"export const SMALL_WIDTHS = {ts_string(widths)};",
        f"export const NORMAL_WIDTHS = {ts_string(normal)};",
        "",
        "/** Each list, its entries separated by newlines. */",
        "export const LISTS: Record<string, string> = {",
    ]
    for name, entries in lists.items():
        out.append(f"  {name}: {ts_string(chr(10).join(entries))},")
    out += [
        "};",
        "",
        "/**",
        " * How many entries at the start of a list are light and at its end dark, for the lists that have any: the Light",
        " * tone rolls from all but the dark ones, the Dark tone from all but the light ones.",
        " */",
        "export const TONES: Record<string, readonly [number, number]> = {",
    ]
    for name, (light, dark) in tones.items():
        if light or dark:
            out.append(f"  {name}: [{light}, {dark}],")
    out += ["};", "", "export const TABLES: readonly Table[] = ["]
    for t in tables:
        forms = ", ".join(
            f"{{ top: {ts_string(f['top'])}, line: {ts_string(f['line'])}, gm: [{', '.join(ts_string(g) for g in f['gm'])}] }}"
            for f in t["forms"]
        )
        color = t["color"].lstrip("#").upper() + "FF"
        out.append(
            f"  {{ key: {ts_string(t['key'])}, name: {ts_string(t['name'])}, note: {ts_string(t['note'])}, color: \"#{color}\", forms: [{forms}] }},"
        )
    out += ["];", ""]
    OUT.write_text("\n".join(out))


def product(names, lists):
    n = 1
    for name in names:
        n *= len(lists[name])
    return n


def combos(form, lists):
    """How many different whole rolls a template can make."""
    return product(names_in(form["top"] + form["line"] + "".join(form["gm"])), lists)


def top_lines(form, lists):
    """How many different top lines a template can make."""
    return product(names_in(form["top"]), lists)


def main():
    tables, lists, tones = parse()
    check(tables, lists, tones)
    write(tables, lists, tones)
    total = sum(len(v) for v in lists.values())
    light = sum(t[0] for t in tones.values())
    dark = sum(t[1] for t in tones.values())
    letters = sum(len(e) + 1 for v in lists.values() for e in v)
    print(f"src/tables.ts: {len(tables)} tables, {len(lists)} lists, {total} entries ({light} light, {dark} dark), {letters} letters")
    for t in tables:
        rolls = sum(combos(f, lists) for f in t["forms"])
        tops = sum(top_lines(f, lists) for f in t["forms"])
        print(f"  {t['name']:<10} {tops:>6} top lines, {rolls:.2e} whole rolls")


if __name__ == "__main__":
    main()
