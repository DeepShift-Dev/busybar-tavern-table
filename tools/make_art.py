#!/usr/bin/env python3
"""
Draws Tavern Table's animations: every .anim under src/animations.

    BUSY_FIRMWARE_SCRIPTS=<busybar-firmware>/scripts python3 tools/make_art.py [--sheets <folder>]

Everything is drawn by this code, pixel by pixel. It needs Pillow, and packs the frames with the BUSY Bar
firmware's own encoder, scripts/seq2anim.py of https://github.com/busy-app/busybar-firmware: point
BUSY_FIRMWARE_SCRIPTS at that folder (the author's checkout sits next to the app, in ../.tools/firmware-encoder).

--sheets also writes each animation as an enlarged picture, a frame after another, to look at without a bar.

What is here:
  - an icon for each table (12x14), looping beside the table's name in the picker: a quill writing a name, a
    face under a hat, a tankard foaming over, a speech bubble filling with dots, rain from a cloud, a chest that
    opens, a flickering flame, a signpost with footsteps, a swaying shop sign, a notice pinned to a post, a broken
    arch dropping a pebble, a horned beast that blinks, roofs whose windows light at dusk, a dark doorway with a
    torch and eyes inside; each icon's first frame also goes to src/stills.ts, shown while the wheel turns;
  - the roll (72x16), one for each table: a many-sided die in the table's color bounces in from the left,
    spinning, lands with a flash and turns into the table's emblem. Black where it plays; its last frame is clear;
  - the wipe (72x8), one in each table's color: a band of light crosses the second line while the rest of a
    roll is rolled again;
  - the intro (72x16, about seven seconds), played as the app opens: through a tavern's door at night, across the
    room and down at a table with a dwarf, an elf, a wizard and an orc, where the drinks meet in a toast; then the
    title, TAVERN TABLE in gold on a signboard that drops in on chains.
The first launch's hint cards picture the buttons with src/buttons.ts (one xpmbitmap each), not with animations.
"""

import json
import math
import os
import sys
import tempfile
import types
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
APP = HERE.parent
ENCODER = Path(os.environ.get("BUSY_FIRMWARE_SCRIPTS", APP.parent / ".tools/firmware-encoder/scripts"))
OUT = APP / "src/animations"

FPS = 25
WIDTH, HEIGHT = 12, 14

CLEAR = (0, 0, 0, 0)
COLORS = {
    "W": "#FFFFFF", "w": "#C8D0E0", "D": "#70788A", "d": "#3A3F4C", "X": "#000000",
    # Each table's color, and a darker one. Kept the same as the colors in TABLES.md.
    "Y": "#FFD84A", "y": "#B88A10",
    "K": "#FF86B4", "k": "#B04070",
    "O": "#FF9A40", "o": "#B05A10",
    "P": "#C89CFF", "p": "#7848C0",
    "B": "#62BCFF", "b": "#2468B8",
    "G": "#6CE08A", "g": "#2C8848",
    "R": "#FF5060", "r": "#A82838",
    "T": "#40E0D0", "t": "#1E8C80",
    "H": "#B8E04A", "h": "#6A8C1C",
    "J": "#7C8CFF", "j": "#3A46B0",
    "U": "#D0C4AC", "u": "#7C7260",
    "M": "#FF66E0", "m": "#A82890",
    "E": "#C8A060", "e": "#7C5C2C",
    "V": "#8EA0B4", "v": "#4C5A6C",
    # What else the pictures need: foam, wood, skin, ink.
    "F": "#FFF6E0", "N": "#8A5A30", "n": "#5C3A1C", "S": "#F0C8A0", "L": "#FFF6C0",
}
# Each table's key, with its color and that color's darker one.
TABLES = {"name": "Yy", "char": "Kk", "tavern": "Oo", "rumor": "Pp", "weather": "Bb", "loot": "Gg", "trouble": "Rr", "road": "Tt",
          "shop": "Hh", "job": "Jj", "ruin": "Uu", "monster": "Mm", "town": "Ee", "room": "Vv"}


def color(letter):
    h = COLORS[letter].lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


class Frame:
    """One frame: a grid of letters, '.' for nothing (the display shows through)."""

    def __init__(self, width=WIDTH, height=HEIGHT, fill="."):
        self.width, self.height = width, height
        self.cells = [[fill] * width for _ in range(height)]

    def dot(self, x, y, letter):
        if 0 <= x < self.width and 0 <= y < self.height:
            self.cells[y][x] = letter
        return self

    def box(self, x, y, w, h, letter):
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.dot(xx, yy, letter)
        return self

    def rows(self, text, dx=0, dy=0, swap=None):
        """Paints a picture written as rows of letters; '.' leaves what is there. swap renames letters."""
        for y, row in enumerate(text.strip("\n").split("\n")):
            for x, letter in enumerate(row):
                if letter != ".":
                    self.dot(x + dx, y + dy, (swap or {}).get(letter, letter))
        return self

    def image(self):
        im = Image.new("RGBA", (self.width, self.height), CLEAR)
        for y, row in enumerate(self.cells):
            for x, letter in enumerate(row):
                if letter != ".":
                    im.putpixel((x, y), color(letter))
        return im


def sparkle(frame, x, y, size, letter="W"):
    """A twinkle: size 1 is a dot, 2 a plus."""
    if size <= 0:
        return
    frame.dot(x, y, letter)
    if size >= 2:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            frame.dot(x + dx, y + dy, letter)


def twinkle(t, start, hold=4):
    """How big a twinkle that starts at frame `start` is at frame t: it grows, holds and shrinks."""
    steps = [1, 2, 2, 1]
    i = (t - start) // hold
    return steps[i] if 0 <= i < len(steps) else 0


# ---------------------------------------------------------------- the tables' icons


def name_icon():
    """A name tag, and a quill that writes a wavy line across it, lifts, and starts over."""
    frames = []
    wave = [0, -1, -1, 0, 1, 1, 0, -1]
    for t in range(80):
        f = Frame()
        f.box(0, 6, 12, 7, "y").box(1, 7, 10, 5, "L")
        f.box(0, 6, 12, 1, "Y")
        written = min(8, t // 6) if t < 64 else 8
        for i in range(written):
            f.dot(2 + i, 9 + wave[i], "n")
        if t >= 64:
            # Done: the line blinks once in the table's color, then the tag is wiped for the next name.
            if 64 <= t < 70:
                for i in range(8):
                    f.dot(2 + i, 9 + wave[i], "y")
        # The quill: its tip where the line has reached, its feather up and to the right.
        tip = 2 + min(written, 7)
        lift = 0 if t < 48 else -2
        ty = 9 + wave[min(written, 7)] + lift
        f.dot(tip, ty, "D").dot(tip + 1, ty - 1, "W").dot(tip + 2, ty - 2, "W").dot(tip + 2, ty - 3, "w").dot(tip + 3, ty - 3, "W")
        f.dot(tip + 3, ty - 4, "w").dot(tip + 4, ty - 5, "W")
        frames.append(f)
    return frames


def char_icon():
    """A face under a wide-brimmed hat, which blinks, glances left and right and raises an eyebrow."""
    frames = []
    for t in range(90):
        f = Frame()
        f.rows("""
...KKKKK....
...KKKKK....
..kkkkkkk...
KKKKKKKKKKKK
""", 0, 0)
        f.rows("""
.SSSSSSSS.
SSSSSSSSSS
SSSSSSSSSS
SSSSSSSSSS
SSSSSSSSSS
.SSSSSSSS.
..SSSSSS..
""", 1, 4)
        blink = t % 45 in (20, 21)
        look = -1 if 50 <= t < 62 else 1 if 66 <= t < 78 else 0
        brow = 30 <= t < 40
        if blink:
            f.box(3, 7, 2, 1, "n").box(7, 7, 2, 1, "n")
        else:
            f.dot(4 + look, 6, "X").dot(4 + look, 7, "X").dot(8 + look, 6, "X").dot(8 + look, 7, "X")
        f.box(3, 5 - (1 if brow else 0), 2, 1, "n").box(7, 5, 2, 1, "n")
        f.box(5, 10, 3, 1, "k")
        frames.append(f)
    return frames


def tavern_icon():
    """A tankard of ale whose foam bubbles up, spills a drop down the side, and settles."""
    frames = []
    for t in range(75):
        f = Frame()
        f.rows("""
.OOOOOOO...
.OooOooO.OO
.OooOooO..O
.OooOooO..O
.OooOooO..O
.OooOooO.OO
.OooOooO...
.OOOOOOO...
""", 0, 6)
        rise = (0, 1, 2, 2, 1)[min(4, (t % 75) // 10)] if t < 50 else 0
        f.box(1, 5 - rise, 7, 2 + rise, "F")
        f.dot(0, 5, "F").dot(8, 6 - rise, "F")
        if 2 <= rise:
            f.dot(3, 4 - rise, "F").dot(5, 3 - rise, "F")
        # A drop of foam runs down the side.
        if 20 <= t < 44:
            f.dot(1, 7 + (t - 20) // 4, "F")
        # Bubbles rise in the ale.
        for i, start in enumerate((0, 9, 17)):
            y = 13 - ((t + start) // 3) % 7
            f.dot(3 + 2 * i, y, "L")
        frames.append(f)
    return frames


def rumor_icon():
    """A speech bubble whose three dots appear one by one, as if someone leans in to whisper."""
    frames = []
    for t in range(60):
        f = Frame()
        f.rows("""
.PPPPPPPPPP.
PPPPPPPPPPPP
PPPPPPPPPPPP
PPPPPPPPPPPP
PPPPPPPPPPPP
PPPPPPPPPPPP
.PPPPPPPPPP.
..PPP.......
..PP........
..P.........
""", 0, 2)
        shown = min(3, t // 10) if t < 46 else 0
        for i in range(shown):
            f.box(2 + 3 * i, 5, 2, 2, "W")
        if t >= 46:
            # A finger to the lips: the dots go, a hush mark blinks.
            f.box(5, 4, 2, 4, "p" if (t // 4) % 2 else "W")
        frames.append(f)
    return frames


def weather_icon():
    """A cloud that drifts a little, with rain falling from it in slanting lines."""
    frames = []
    cloud = """
...WWW......
..WWWWW.WW..
.WWWWWWWWWW.
WWWWWWWWWWWW
.wwwwwwwwww.
"""
    for t in range(48):
        f = Frame()
        drift = (0, 0, 1, 1, 1, 0)[(t // 8) % 6]
        f.rows(cloud, drift - 0, 0)
        for i, x in enumerate((2, 5, 8, 11)):
            for k in range(2):
                y = 6 + ((t + i * 5 + k * 4) % 8)
                f.dot(x - (y - 6) // 3 + drift - 1, y, "B" if k == 0 else "b")
        frames.append(f)
    return frames


def loot_icon():
    """A chest: its lid lifts, a glint comes out, the lid shuts again."""
    frames = []
    for t in range(80):
        f = Frame()
        opened = 0
        if 20 <= t < 26:
            opened = 1
        elif 26 <= t < 58:
            opened = 2
        elif 58 <= t < 62:
            opened = 1
        # The box.
        f.box(0, 8, 12, 6, "N").box(0, 8, 12, 1, "n").box(1, 9, 10, 4, "N")
        f.box(0, 11, 12, 1, "G")
        f.box(5, 9, 2, 2, "Y")
        # The lid: shut, ajar, open.
        if opened == 0:
            f.box(0, 5, 12, 3, "N").box(0, 5, 12, 1, "G").box(1, 7, 10, 1, "n")
        elif opened == 1:
            f.box(0, 3, 12, 3, "N").box(0, 3, 12, 1, "G").box(1, 7, 10, 1, "Y")
        else:
            f.box(0, 0, 12, 2, "N").box(0, 0, 12, 1, "G").box(1, 6, 10, 2, "Y").box(2, 5, 8, 1, "L")
            sparkle(f, 3, 3, twinkle(t, 28), "W")
            sparkle(f, 8, 3, twinkle(t, 38), "W")
            sparkle(f, 6, 2, twinkle(t, 46), "L")
        frames.append(f)
    return frames


def trouble_icon():
    """A flame that flickers and leans, throwing a spark now and then."""
    frames = []
    shapes = [
        """
.....R......
....RR......
....RRR.....
...RRRR..R..
...RRRRR.R..
..RRRRRRRR..
..RRRYRRRR..
.RRRYYYRRR..
.RRYYYYYRR..
.RRYYLYYRR..
.RRYLLLYRR..
..RRYLYRR...
...rrrrr....
""",
        """
......R.....
......RR....
.....RRR....
..R..RRRR...
..R.RRRRR...
..RRRRRRRR..
..RRRRYRRR..
..RRRYYYRRR.
..RRYYYYYRR.
..RRYYLYYRR.
..RRYLLLYRR.
...RRYLYRR..
....rrrrr...
""",
    ]
    for t in range(60):
        f = Frame()
        f.rows(shapes[(t // 5) % 2], 0, 1)
        if t % 20 >= 14:
            f.dot(9 - (t % 20 - 14) // 2, 3 - (t % 20 - 14) // 2, "Y")
        frames.append(f)
    return frames


def road_icon():
    """A signpost with two arms, and footsteps that walk past it along the road."""
    frames = []
    for t in range(64):
        f = Frame()
        f.box(5, 2, 2, 12, "n")
        f.rows("""
TTTTTTT..
TTTTTTTT.
TTTTTTT..
""", 4, 2)
        f.rows("""
..TTTTTTT
.TTTTTTTT
..TTTTTTT
""", -2, 6)
        for k in range(3):
            x = (t // 4 + k * 4) % 16 - 2
            y = 13 if k % 2 == 0 else 12
            f.dot(x, y, "w")
        frames.append(f)
    return frames


def shop_icon():
    """A shop sign hanging from its bracket, swaying a little in the breeze, a coin painted on it that glints."""
    frames = []
    sway = (0, 0, 0, 1, 1, 1, 1, 0, 0, 0, -1, -1, -1, -1, 0, 0)
    for t in range(80):
        f = Frame()
        f.box(0, 0, 12, 1, "n").box(0, 0, 1, 3, "n").dot(1, 1, "n")
        s = sway[(t // 5) % len(sway)]
        # The chains, then the board: its edge dark, the coin in the middle.
        f.dot(3, 1, "D").dot(3 + (s > 0), 2, "D").dot(9, 1, "D").dot(9 + (s > 0), 2, "D")
        f.box(1 + s, 3, 11, 9, "h").box(2 + s, 4, 9, 7, "H")
        f.rows("""
.YYY.
YYyYY
YyYYY
YYyYY
.YYY.
""", 4 + s, 5)
        sparkle(f, 7 + s, 5, twinkle(t, 52, 3), "W")
        frames.append(f)
    return frames


def job_icon():
    """A notice pinned to a post, its loose corner lifting in a breeze; a tick is written in its box."""
    frames = []
    for t in range(80):
        f = Frame()
        f.box(0, 0, 2, 14, "n").box(10, 0, 2, 14, "n")
        f.box(2, 1, 8, 11, "L")
        f.box(5, 1, 2, 2, "J").dot(5, 1, "j")
        for y in (5, 7, 9):
            f.box(3, y, 4 if y != 7 else 5, 1, "D")
        # A box for a tick, and the tick drawn in it now and then.
        f.box(7, 8, 2, 2, "j")
        if 30 <= t < 64:
            f.dot(7, 9, "J").dot(8, 8, "J")
        # The bottom corner lifts and falls.
        if (t // 6) % 6 in (2, 3):
            f.dot(9, 11, "w").dot(8, 11, "w").dot(9, 10, "w")
        frames.append(f)
    return frames


def ruin_icon():
    """A broken arch of old stones with ivy on it; now and then a pebble drops from the top and bounces."""
    frames = []
    arch = """
..UUUU......
.UUuuuU.....
UUu...uU....
UUu.........
UUu.........
UUu......U..
UUu.....UUu.
UUu.....UUu.
UUu.....UUu.
UUu.....UUu.
UUu.....UUu.
uuuuu..uuuuu
"""
    for t in range(72):
        f = Frame()
        f.rows(arch, 0, 2)
        # Ivy up the standing side, and a fallen stone by the stump.
        f.dot(0, 5, "g").dot(1, 6, "G").dot(0, 8, "G").dot(1, 10, "g").dot(0, 11, "G").dot(8, 9, "G").dot(9, 10, "g")
        f.box(10, 12, 2, 1, "u")
        # A leaf of the ivy stirs.
        if (t // 9) % 4 == 1:
            f.dot(2, 6, "G")
        # A pebble drops from the broken end of the arch, and bounces once.
        fall = [0, 1, 2, 4, 6, 8, 9, 8, 9]
        k = t - 40
        if 0 <= k < len(fall):
            f.dot(7, 4 + fall[k], "w")
        frames.append(f)
    return frames


def monster_icon():
    """A round, shaggy beast with two horns: it blinks, looks about, and its feet shuffle."""
    frames = []
    body = """
.m........m.
.Mm......mM.
..MMMMMMMM..
.MMMMMMMMMM.
MMMMMMMMMMMM
MMMMMMMMMMMM
MMMMMMMMMMMM
MMMMMMMMMMMM
mMMMMMMMMMMm
.mMMMMMMMMm.
..mmmmmmmm..
"""
    for t in range(90):
        f = Frame()
        f.rows(body, 0, 1)
        # Eyes: white with a dark pupil that looks about; shut for a blink.
        look = -1 if 30 <= t < 42 else 1 if 50 <= t < 62 else 0
        if t % 45 in (14, 15):
            f.box(3, 6, 2, 1, "m").box(7, 6, 2, 1, "m")
        else:
            f.box(3, 5, 2, 2, "W").box(7, 5, 2, 2, "W")
            px = 0 if look < 0 else 1
            f.dot(3 + px, 6, "X").dot(7 + px, 6, "X")
        # A grin with two teeth.
        f.box(4, 9, 4, 1, "m").dot(4, 9, "W").dot(7, 9, "W")
        # Feet: one lifts, then the other.
        step = (t // 8) % 4
        f.box(2, 12, 2, 1 if step == 1 else 2, "m").box(8, 12, 2, 1 if step == 3 else 2, "m")
        frames.append(f)
    return frames


def town_icon():
    """Two roofs and a bell tower; windows light one by one at dusk, and smoke curls from a chimney."""
    frames = []
    town = """
.........e..
........eEe.
........EEE.
...e....EwE.
..eEe...EEE.
.eEEEe..EEE.
eEEEEEe.EEE.
.EEEEE.eEEEe
.EEEEEeEEEEE
.EEEEE.EEEEE
.EEEEE.EEEEE
eeeeeeeeeeee
"""
    windows = [(2, 8), (4, 8), (8, 9), (10, 9), (3, 10)]
    smoke = [(1, 3), (0, 2), (1, 1), (0, 0)]
    for t in range(80):
        f = Frame()
        f.rows(town, 0, 2)
        # The chimney, and its smoke rising a puff at a time.
        f.dot(1, 6, "n")
        for i, (x, y) in enumerate(smoke):
            if (t // 6 + i) % 4 != 3 and t // 6 % 8 >= i:
                f.dot(x, y + 1, "D" if i else "w")
        # Windows light up one after another, hold, then go dark together.
        lit = min(len(windows), t // 10) if t < 70 else 0
        for i, (x, y) in enumerate(windows):
            f.dot(x, y + 2, "L" if i < lit else "n")
        frames.append(f)
    return frames


def room_icon():
    """A stone doorway into the dark, a torch flickering beside it, and two eyes that open inside, now and then."""
    frames = []
    door = """
..vVVVVVv...
.vVVvvvVVv..
vVv.....vVv.
VVv.....vVV.
VVv.....vVV.
VVv.....vVV.
VVv.....vVV.
VVv.....vVV.
VVv.....vVV.
VVv.....vVV.
vvvvvvvvvvv.
"""
    for t in range(75):
        f = Frame()
        f.rows(door, 0, 3)
        # The torch on the right: a handle and a flame that flickers.
        f.dot(11, 8, "N").dot(11, 9, "n")
        flick = (t * 7) % 5
        f.dot(11, 7, "O" if flick < 3 else "Y").dot(11, 6 if flick % 2 else 5, "Y" if flick < 2 else "O")
        # Eyes in the dark of the doorway: they open, look, and close.
        if 30 <= t < 48 and t not in (38, 39):
            f.dot(4, 8, "W").dot(7, 8, "W")
        frames.append(f)
    return frames


ICONS = {
    "name": name_icon, "char": char_icon, "tavern": tavern_icon, "rumor": rumor_icon,
    "weather": weather_icon, "loot": loot_icon, "trouble": trouble_icon, "road": road_icon,
    "shop": shop_icon, "job": job_icon, "ruin": ruin_icon, "monster": monster_icon,
    "town": town_icon, "room": room_icon,
}


def save_stills(drawn):
    """
    Each icon's first frame as an XPM picture, in src/stills.ts: the picker shows it while the wheel turns, so a fast
    turn does not make the bar open an animation file at every table it passes. The animation follows once the
    wheel rests.
    """
    out = [
        "// Made by tools/make_art.py: each table's icon, its first frame, as an XPM picture. Edit the script, not this.",
        "",
        "export const STILLS: Record<string, string> = {",
    ]
    for key, frames in drawn.items():
        cells = frames[0].cells
        used = sorted({c for row in cells for c in row if c != "."})
        lines = [f"{WIDTH} {HEIGHT} {len(used) + 1} 1", ". c none", *[f"{c} c {COLORS[c]}" for c in used], *["".join(r) for r in cells]]
        out.append(f"  {key}: {json.dumps(chr(10).join(lines))},")
    out += ["};", ""]
    (APP / "src/stills.ts").write_text("\n".join(out))
    print(f"  src/stills.ts: {len(drawn)} stills")

# ---------------------------------------------------------------- the roll
#
# A die with many sides, seen as a hexagon with a facet drawn on it, bounces in from the left: three bounces,
# each lower, spinning as it goes. It lands in the middle of the strip with a ring of light and four sparks, and
# in the flash it turns into the table's own emblem (the tankard for Tavern, the chest for Loot), which holds for
# a moment. Then the frames go clear and the roll is drawn.

DIE_FACES = [
    """
..AAAAA..
.AaaWaaA.
AaaWaWaaA
AaWaaaWaA
AWWWWWWWA
.AaaaaaA.
..AAAAA..
""",
    """
..AAAAA..
.AWWWWWA.
AaWaaaWaA
AaaWaWaaA
AaaaWaaaA
.AaaaaaA.
..AAAAA..
""",
    """
..AAAAA..
.AWaaaaA.
AaWWaaaaA
AaWaWWaaA
AaWaaaWWA
.AWWWWWA.
..AAAAA..
""",
]
DIE_W, DIE_H = 9, 7
LAND_AT = 14
# The emblem shows as a white silhouette for one frame, then in color, then holds until the last frame.
EMBLEM_AT = LAND_AT + 2
ROLL_FRAMES = 28
CENTER = 31
GROUND = 8
# Where the die touches the table, and how high each bounce is: three, each lower and shorter.
BOUNCES = [(0, 6, 8), (6, 10, 4), (10, 14, 2)]


def die_at(t):
    """Where the die's top left corner is at frame t, and which face it shows."""
    if t >= LAND_AT:
        return CENTER, GROUND, 0
    # Across the strip, slowing down as it goes.
    p = t / LAND_AT
    x = round(-DIE_W + (CENTER + DIE_W) * (1 - (1 - p) ** 2))
    y = GROUND
    for a, b, h in BOUNCES:
        if a <= t < b:
            s = (t - a) / (b - a)
            y = GROUND - round(h * 4 * s * (1 - s))
    return x, y, t % len(DIE_FACES)


def emblem(f, key, white):
    """The table's icon (its first frame) in the middle of the strip; all white for the flash."""
    picture = ICONS[key]()[0]
    left, top = CENTER + DIE_W // 2 - WIDTH // 2, 1
    for y, row in enumerate(picture.cells):
        for x, letter in enumerate(row):
            if letter != ".":
                f.dot(left + x, top + y, "W" if white else letter)


def burst(f, k, main, dark):
    """The landing, k frames after: a ring of light grows round the die, and four sparks fly out."""
    cx, cy = CENTER + DIE_W // 2, GROUND + DIE_H // 2
    if k < 4:
        r = 6 + k * 2
        for a in range(0, 360, 12):
            f.dot(round(cx + r * 1.6 * math.cos(math.radians(a))), round(cy + r * 0.6 * math.sin(math.radians(a))), main if k < 2 else dark)
    size = 2 if k < 3 else 1 if k < 6 else 0
    for i, (dx, dy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        d = 2 + k * 2
        sparkle(f, cx + dx * (d + 4), cy + dy * (d // 2 + 1), size, "W" if i % 2 else main)


def roll(key, main, dark):
    frames = []
    for t in range(ROLL_FRAMES - 1):
        f = Frame(72, 16, "X")
        # Dust where the die touched the table.
        for touch in [b for _, b, _ in BOUNCES]:
            if touch <= t < touch + 3:
                tx, _, _ = die_at(touch)
                spread = t - touch + 1
                f.dot(tx - spread, 15, "D").dot(tx + DIE_W - 1 + spread, 15, "D")
        if t >= LAND_AT:
            burst(f, t - LAND_AT, main, dark)
        if t < EMBLEM_AT:
            x, y, face = die_at(t)
            f.rows(DIE_FACES[face], x, y, {"A": main, "a": dark})
        else:
            emblem(f, key, white=t == EMBLEM_AT)
        frames.append(f)
    frames.append(Frame(72, 16))
    return frames


def wipe(main, dark):
    """A band of light crosses the second line, left to right, with a fading tail."""
    frames = []
    total = 10
    for t in range(total):
        f = Frame(72, 8)
        if t < total - 1:
            head = round(80 * (t + 1) / (total - 1)) - 4
            for x in range(head - 14, head + 1):
                tail = head - x
                letter = "W" if tail < 2 else main if tail < 6 else dark
                for y in range(1, 7):
                    if tail < 6 or (x + y) % 2 == 0:
                        f.dot(x, y, letter)
        frames.append(f)
    return frames


def wide_animations():
    """The roll and the wipe of every table, by file name."""
    out = {}
    for key, (main, dark) in TABLES.items():
        out[f"roll_{key}"] = lambda k=key, m=main, d=dark: roll(k, m, d)
        out[f"wipe_{key}"] = lambda m=main, d=dark: wipe(m, d)
    return out


# ---------------------------------------------------------------- the intro
#
# Played once as the app opens (the Intro setting turns it off), about seven and a half seconds:
#   1. Night outside a tavern: stars, a moon, a roof, two glowing windows, a lantern by the door.
#   2. The door swings in and warm light spills onto the path; the view moves in through the doorway.
#   3. Inside, walking past the fire, the shelves of bottles and the bar, the near things gliding faster than the
#      far wall (a step's bob as it goes), to a table where four strangers sit with their drinks: a dwarf in a
#      horned helmet, an elf, a wizard in a pointed hat and an orc.
#   4. The view lowers as you sit down; your own tankard comes up from below, all five meet over the candle, clink,
#      and foam flies.
#   5. The title: a wooden signboard drops in on two chains, bounces and settles; on it TAVERN TABLE in raised gold
#      letters. A gleam crosses the letters and sparkles twinkle round them. Then the frames go clear and the app draws.
# Lit from the top right like the die: each thing in a light, a middle and a dark tone.

INTRO_COLORS = {
    "Q": "#060A22", "q": "#141C44",            # night sky, and the path under it
    "C": "#7A7F92", "c": "#44485C",            # stone, light and dark
    "Z": "#FFC860", "z": "#B86E24",            # warm light, and its glow
    "l": "#C08A50",                            # wood in the light
    "f": "#D8642A",                            # a red beard
    "x": "#6AA040", "s": "#3E6A24",            # an orc's skin, and its shadow
    "i": "#FFE890",                            # the brightest flame
    "a": "#2E1C0E",                            # the far wall in shadow
}
COLORS.update(INTRO_COLORS)

INTRO_DOOR = (31, 7, 10)          # the door's left edge, its top and its width, on the outside picture
DOOR_OPEN = (10, 26)              # the door swings from this frame to that
ZOOM = (26, 42)                   # then the view moves in through the doorway
PAN = (42, 84)                    # walking through the room to the table
SIT = (84, 96)                    # sitting down
RAISE = (96, 108)                 # your tankard comes up
CLINK = 114                       # all the tankards meet
SIGN = (132, 146)                 # the title's signboard drops in and settles
GLEAM = (150, 166)                # a gleam crosses its letters
INTRO_FRAMES = 186
ROOM_W = 160                      # the room, as wide as the near things are laid out
TABLE_X = 122                     # the middle of the table, in the room
FAR = 0.55                        # how fast the far wall moves against the near things


def ease(p):
    p = max(0.0, min(1.0, p))
    return p * p * (3 - 2 * p)


def span(t, ab):
    return (t - ab[0]) / (ab[1] - ab[0])


def stars(f, t, dx=0):
    for i, (x, y) in enumerate(((3, 1), (11, 3), (20, 0), (63, 1), (68, 4), (59, 3), (7, 5), (66, 0))):
        f.dot(x + dx, y, "W" if (t // 6 + i) % 5 else "D")


def outside(t, opened):
    """The tavern from the path at night; the door `opened` from 0 (shut) to 1 (wide)."""
    f = Frame(72, 16, "Q")
    stars(f, t)
    f.rows("""
.LL
L..
L..
.LL
""", 4, 0, {"L": "L"})
    # A low building: the roof's slope in dark wood, the wall in stone with mortar lines.
    for y in range(0, 4):
        f.box(14 - y * 2 + 6, y, 44 - 12 + y * 4, 1, "n" if y else "N")
    f.box(12, 4, 48, 12, "c")
    for y in range(5, 15, 3):
        for x in range(12 + (y % 2) * 3, 60, 6):
            f.box(x, y, 4, 1, "C")
    # Two windows, glowing; the light flickers now and then.
    for wx in (17, 49):
        glow = "Z" if (t + wx) % 23 else "z"
        f.box(wx - 1, 6, 8, 6, "n").box(wx, 7, 6, 4, glow).box(wx + 2, 7, 2, 4, "n").box(wx, 8, 6, 1, "n")
    # The door in an arch of light stone; a lantern beside it.
    left, top, width = INTRO_DOOR
    f.box(left - 1, top - 1, width + 2, 17 - top, "C")
    f.box(left + 1, top - 2, width - 2, 1, "C")
    f.box(left, top, width, 16 - top, "Z")
    f.box(left + 1, top - 1, width - 2, 1, "Z")
    # Inside, beyond the door: the room's glow, brightest in the middle.
    f.box(left, top + 6, width, 3, "z").box(left + 3, top + 2, 4, 3, "i")
    swing = round((width - 1) * (1 - opened)) + 1
    if opened < 1:
        f.box(left, top, swing, 16 - top, "N")
        for x in range(left + 2, left + swing, 3):
            f.box(x, top, 1, 16 - top, "n")
        f.box(left + 1, top - 1, max(0, swing - 2), 1, "N")
        if swing > 6:
            f.dot(left + swing - 3, top + 4, "Y")
    else:
        f.box(left, top, 1, 16 - top, "n")
    lamp = "i" if t % 7 < 4 else "Y"
    f.box(left - 3, top - 1, 1, 1, "D").box(left - 4, top, 3, 2, "O").dot(left - 3, top, lamp)
    # The path, and the light falling on it from the door.
    f.box(0, 15, 72, 1, "q")
    reach = round(opened * 8)
    for y, r in ((14, reach // 2), (15, reach)):
        if opened > 0:
            f.box(left - r, y, width + 2 * r, 1, "z")
    if opened > 0:
        f.box(left, 15, width, 1, "Z")
    return f


def zoomed(src, s, cx, cy):
    """The picture enlarged s times around (cx, cy), which slides to the middle of the display as it grows."""
    out = Frame(72, 16, "Z")
    k = min(1.0, (s - 1) / 3)
    tx, ty = cx + (36 - cx) * k, cy + (8 - cy) * k
    for y in range(16):
        for x in range(72):
            sx, sy = math.floor(cx + (x + 0.5 - tx) / s), math.floor(cy + (y + 0.5 - ty) / s)
            if 0 <= sx < 72 and 0 <= sy < 16:
                letter = src.cells[sy][sx]
                if letter != ".":
                    out.cells[y][x] = letter
    return out


def fire(f, x, y, t):
    """A small fire 5 wide, flickering."""
    tops = [(2, 4, 3, 5, 2), (3, 5, 4, 3, 2), (2, 3, 5, 4, 3)][t // 3 % 3]
    for i, h in enumerate(tops):
        for j in range(h):
            letter = "i" if j < h - 3 else "Y" if j < h - 2 else "O" if j < h - 1 else "R"
            f.dot(x + i, y - j, letter if j else "R")
    for i in range(5):
        f.dot(x + i, y + 1, "n")


def far_wall(t):
    """The far wall of the room, wider than the display: a fire, shelves of bottles, lanterns, a shield."""
    w = ROOM_W
    f = Frame(w, 16, "a")
    for x in range(0, w, 5):
        f.box(x, 1, 1, 12, "n")
    f.box(0, 0, w, 2, "N").box(0, 2, w, 1, "n")
    for x in range(8, w, 26):
        f.box(x, 0, 2, 3, "l")
    # The fireplace: a stone arch with a fire in it, and its light on the floor.
    f.box(4, 4, 15, 10, "C").box(5, 4, 13, 1, "W").box(7, 7, 9, 7, "X").box(3, 3, 17, 1, "c")
    fire(f, 9, 12, t)
    # Shelves of bottles in many colors.
    for sy in (6, 10):
        f.box(26, sy, 22, 1, "l")
        for i, x in enumerate(range(27, 47, 3)):
            c = "GPBRYK"[(i + sy) % 6]
            f.box(x, sy - 2, 1, 2, c).dot(x, sy - 3, "D")
    # A round shield on the wall, and a lantern.
    f.rows("""
.VVV.
VvRvV
VRRRV
VvRvV
.VVV.
""", 49, 4)
    for lx, phase in ((57, 0), (111, 3)):
        f.box(lx, 3, 1, 2, "D").box(lx - 1, 5, 3, 3, "O").dot(lx, 6, "i" if (t + phase) % 8 < 5 else "Y")
    # A window onto the night, seen while walking past.
    f.box(122, 4, 14, 8, "e").box(123, 5, 12, 6, "q").box(128, 5, 1, 6, "e").box(123, 7, 12, 1, "e")
    f.dot(126, 6, "W").dot(132, 9, "D")
    # The floor.
    f.box(0, 13, w, 3, "e")
    for x in range(0, w, 7):
        f.box(x, 14, 1, 2, "n")
    f.box(5, 13, 13, 1, "z")
    return f


TANKARD = """
FWF.
NlNN
VwVN
NlN.
"""

BIG_TANKARD = """
.FFWFF...
FFFFFFF..
NlNNNlN..
VwVVVwVVV
NlNNNlN.V
NlNNNlN.V
VwVVVwVVV
NlNNNlN..
NlNNNlN..
"""

DWARF = """
w......w
w.VVVV.w
.VWVVVVv
.vvvvvvv
.SXSSXS.
.SSSSSS.
.fffffff
ffSffff.
.fffff..
VvfffVV.
VvvfvVV.
"""

ELF = """
..YYYY..
.YYYYYY.
.YSSSSY.
SYXSSXY.
.YSSSSY.
.Y.SS.Y.
.YGGGGY.
GGgGGGGG
GGgGGGGG
GGgGGGGG
"""

WIZARD = """
....PP..
...PPP..
...PPp..
..PPPp..
PPPPPPPP
..SXXS..
..SwwS..
.pwwwwp.
ppwwwwPP
ppwwwwPP
ppp.wwPP
"""

ORC = """
..nn....
.xxxxx..
xxRxxRxx
xxxxxxxs
xWxxxWxs
.xxxxxs.
uUUUUUUu
uUuUUUuU
uUuUUuUU
uUuUUuUU
"""

# Who sits at the table: the picture, how far left of its middle and how high its top is, by the table's middle.
FOLK = [(DWARF, -22, 1), (ELF, -10, 1), (WIZARD, 2, 0), (ORC, 14, 2)]


def table_scene(f, ox, t, raised):
    """The table and the four at it, drawn on a frame whose x 0 is room x `ox`. `raised` 0 to 1 lifts their drinks."""
    cx = TABLE_X - ox
    for picture, dx, top in FOLK:
        f.rows(picture, cx + dx, top)
    # The table: a round top seen from the side, its top in the candle's light, its front edge in shadow.
    f.box(cx - 25, 9, 50, 1, "l").box(cx - 27, 10, 54, 1, "l").box(cx - 27, 11, 54, 2, "N")
    f.box(cx - 25, 13, 50, 1, "n").box(cx - 2, 14, 4, 2, "n").box(cx - 6, 15, 12, 1, "n")
    for x in range(cx - 24, cx + 26, 8):
        f.box(x, 11, 1, 2, "n")
    f.box(cx, 7, 1, 2, "F")
    f.dot(cx, 6, "i" if t % 6 < 3 else "Y").dot(cx, 5, "O" if t % 4 < 2 else ".")
    f.box(cx - 2, 9, 5, 1, "Z")
    # A drink before each of them; raised, it goes up and in toward the middle.
    for _, dx, _ in FOLK:
        home = cx + dx + 6
        lift = round(raised * 6)
        toward = round(raised * (cx - 2 - home) * 0.4)
        f.rows(TANKARD, home + toward, 6 - lift)
    return f


def inside(t, cam, dy, raised=0.0):
    """The room with the view's left edge at room x `cam`, lowered dy rows (standing, or a step's bob)."""
    back = far_wall(t)
    f = Frame(72, 16, "n")
    off = round(cam * FAR)
    for y in range(16):
        for x in range(72):
            sy = y - dy
            if 0 <= sy < 16 and 0 <= x + off < back.width:
                f.cells[y][x] = back.cells[sy][x + off]
            elif sy >= 16:
                f.cells[y][x] = "e"
    near = Frame(72, 16)
    ox = round(cam)
    # The bar along the left: its counter, a barkeep behind it, a patron on a stool; barrels by it.
    bar = 24 - ox
    near.rows("""
.nnnn.
nSSSSn
.SXSX.
.SSSS.
.RFFR.
RRFFRR
""", bar + 10, 3)
    near.box(bar, 9, 34, 1, "l").box(bar, 10, 34, 6, "N")
    for x in range(bar + 3, bar + 34, 6):
        near.box(x, 10, 1, 6, "n")
    near.rows(TANKARD, bar + 22, 2)
    near.rows("""
..jj...
.jJJJ..
.jJJJj.
jjJJJJj
jJJJJJj
jjJJJjj
.nnnnn.
..n..n.
.n....n
""", bar + 38, 3)
    for bx, by in ((66, 9), (73, 9), (69, 3)):
        x = bx - ox
        near.box(x + 1, by, 5, 7 if by > 5 else 6, "N").box(x, by + 1, 7, 4 if by > 5 else 4, "N")
        near.box(x, by + 2, 7, 1, "V").box(x + 5, by + 1, 1, 5, "l")
    table_scene(near, ox, t, raised)
    for y in range(16):
        for x in range(72):
            sy = y - dy
            if 0 <= sy < 16 and near.cells[sy][x] != ".":
                f.cells[y][x] = near.cells[sy][x]
    return f


# The title's letters, 5 wide and 7 high, raised: each lit along its top, with a dark edge below and to the left.
LETTERS = {
    "T": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "V": ["#...#", "#...#", "#...#", "#...#", ".#.#.", ".#.#.", "..#.."],
    "E": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    "R": ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    "N": ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
    "B": ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
}
TITLE = "TAVERN TABLE"
TITLE_LEFT, TITLE_TOP = 2, 5
BOARD_TOP, BOARD_H = 2, 13


def title_cells():
    """Where the title's letters are lit: a set of (x, y) on the board, the board's top at row 0."""
    cells, x = set(), TITLE_LEFT
    for ch in TITLE:
        if ch == " ":
            x += 4
            continue
        for y, row in enumerate(LETTERS[ch]):
            for dx, c in enumerate(row):
                if c == "#":
                    cells.add((x + dx, TITLE_TOP - BOARD_TOP + y))
        x += 6
    return cells


def sign(f, top, t):
    """The signboard with its top at row `top`, hung on two chains from the top of the display."""
    for cx in (9, 62):
        for y in range(0, top):
            f.dot(cx, y, "D" if (y + t) % 2 else "w")
    f.box(0, top, 72, BOARD_H, "N")
    f.box(0, top, 72, 1, "l").box(0, top + BOARD_H - 1, 72, 1, "n").box(0, top, 1, BOARD_H, "n").box(71, top, 1, BOARD_H, "l")
    for y in (3, 7, 10):
        for x in range((y * 7) % 11, 70, 13):
            f.box(x + 1, top + y, 5, 1, "n")
    for cx in (9, 62):
        f.dot(cx, top + 1, "V").dot(cx, top, "w")
    cells = title_cells()
    # The depth first: the dark edge where a letter stands out from the board.
    for x, y in cells:
        if (x - 1, y + 1) not in cells:
            f.dot(x - 1, top + y + 1, "o")
    for x, y in cells:
        f.dot(x, top + y, "L" if (x, y - 1) not in cells else "Y")
    # The gleam: a slanting band of light that crosses the letters left to right.
    if GLEAM[0] <= t < GLEAM[1]:
        head = round(-6 + 84 * span(t, GLEAM))
        for x, y in cells:
            if head - 3 <= x + y // 2 <= head:
                f.dot(x, top + y, "W")
    if t >= GLEAM[1] - 4:
        for i, (x, y) in enumerate(((2, 3), (70, 12), (38, 2), (24, 13), (54, 4))):
            sparkle(f, x, top + y - 2, twinkle(t, GLEAM[1] - 4 + i * 4, 3))


def sign_top(t):
    """Where the signboard's top is at frame t: it falls in, bounces once and settles at BOARD_TOP."""
    p = span(t, SIGN)
    if p >= 1:
        return BOARD_TOP
    if p < 0.6:
        return round(-BOARD_H + (BOARD_TOP + BOARD_H) * (p / 0.6) ** 2)
    q = (p - 0.6) / 0.4
    return BOARD_TOP - round(3 * 4 * q * (1 - q))


def intro():
    frames = []
    end_cam = TABLE_X - 36
    for t in range(INTRO_FRAMES - 1):
        if t < ZOOM[0]:
            opened = ease(span(t, DOOR_OPEN)) if t >= DOOR_OPEN[0] else 0.0
            f = outside(t, opened)
        elif t < ZOOM[1]:
            s = 1.0 + 7.0 * ease(span(t, ZOOM)) ** 1.6
            left, top, width = INTRO_DOOR
            f = zoomed(outside(t, 1.0), s, left + width / 2, top + 5)
        elif t < SIT[0]:
            p = ease(span(t, PAN))
            cam = end_cam * p
            bob = 1 if (t - PAN[0]) % 10 < 5 and p < 0.95 else 0
            f = inside(t, cam, 2 + bob)
            if t < PAN[0] + 3:
                # Stepping in out of the dark: a moment of glare.
                for row in f.cells:
                    for x, letter in enumerate(row):
                        if letter in "nNeXqc":
                            row[x] = "z" if t == PAN[0] else "e" if letter in "nX" else letter
        else:
            dy = round(2 * (1 - ease(span(t, SIT))))
            f = inside(t, end_cam, dy, ease(span(t, (RAISE[1], CLINK))))
            # Your own tankard, near and large, comes up from below and meets theirs.
            rise = ease(span(t, RAISE))
            meet = ease(span(t, (RAISE[1], CLINK)))
            y = round(16 - 8 * rise - 5 * meet)
            if rise > 0:
                f.rows(BIG_TANKARD, 32, y)
            if t >= CLINK:
                k = t - CLINK
                sparkle(f, 36, 1, 2 if k < 4 else 1 if k < 8 else 0)
                for dx, up in ((-1, 1), (1, 1), (-2, 0), (2, 0), (-3, -1), (3, -1)):
                    x = 36 + dx * (2 + k)
                    yy = 3 - up * 2 + (k * k) // 6
                    if k < 14:
                        f.dot(x, yy, "F" if k < 8 else "w")
            if t >= SIGN[0]:
                # The room goes dark behind the sign, in a dither, as the sign comes down.
                k = t - SIGN[0]
                for y, row in enumerate(f.cells):
                    for x in range(72):
                        if (x * 3 + y * 5) % 8 < k:
                            row[x] = "X"
                sign(f, sign_top(t), t)
        frames.append(f)
    frames.append(Frame(72, 16))
    return frames


# ---------------------------------------------------------------- packing


def encoder():
    """The firmware's converter. Its command line part wants colorlog, which the converter itself does not use."""
    sys.modules.setdefault("colorlog", types.ModuleType("colorlog"))
    sys.path.insert(0, str(ENCODER))
    try:
        from seq2anim import BSBAnimConverter
    except ImportError as e:
        raise SystemExit(f"The firmware's encoder was not found in {ENCODER} ({e}). Set BUSY_FIRMWARE_SCRIPTS.")
    return BSBAnimConverter()


def save_anim(convert, name, frames):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.anim"
    with tempfile.TemporaryDirectory(prefix="tavern-art-") as tmp:
        folder = Path(tmp)
        for i, frame in enumerate(frames):
            frame.image().save(folder / f"frame_{i}.png")
        meta = {"fps": FPS, "color_mode": "argb8888", "sections": []}
        (folder / "meta.json").write_text(json.dumps(meta))
        convert.convert_dir(folder, path)
    print(f"  {path.relative_to(APP)}: {len(frames)} frames, {path.stat().st_size} bytes")


def save_overview(folder, drawn, scale=6, shown=8):
    """Every icon on one sheet: a row each, `shown` frames spread over its loop."""
    sheet = Image.new("RGBA", (shown * (WIDTH + 1) * scale, len(drawn) * (HEIGHT + 1) * scale), (0, 0, 0, 255))
    for row, frames in enumerate(drawn.values()):
        for i in range(shown):
            im = frames[i * len(frames) // shown].image().resize((WIDTH * scale, HEIGHT * scale), Image.NEAREST)
            sheet.alpha_composite(im, (i * (WIDTH + 1) * scale, row * (HEIGHT + 1) * scale))
    folder.mkdir(parents=True, exist_ok=True)
    sheet.save(folder / "overview.png")


def save_strip(folder, name, frames, scale=4):
    """The frames of an animation as large as the display, one under another, over a gray that stands for text."""
    width, height = frames[0].width, frames[0].height
    sheet = Image.new("RGBA", (width * scale, len(frames) * (height + 1) * scale), (40, 40, 40, 255))
    for i, frame in enumerate(frames):
        im = Image.new("RGBA", (width, height), (60, 60, 80, 255))
        im.alpha_composite(frame.image())
        sheet.paste(im.resize((width * scale, height * scale), Image.NEAREST), (0, i * (height + 1) * scale))
    folder.mkdir(parents=True, exist_ok=True)
    sheet.save(folder / f"{name}.png")


# ---------------------------------------------------------------- the app's icons in the bar's menu

# A wooden tankard with two metal hoops, a metal handle and a head of foam. Each material in three tones lit from
# the top right: highlight on the top and right edges, shadow on the bottom and left.
APP_ICON_COLORS = {
    "F": "#FFFFFF", "f": "#E6D6B0", "e": "#A08860",  # foam
    "W": "#F0B070", "w": "#B06A2C", "v": "#5C3014",  # wood
    "M": "#E4ECF4", "m": "#8C98AC", "n": "#4C5668",  # metal
}
APP_ICON_FRONT = (
    ".ffFF...",
    "effffF..",
    "vwwwwWMM",
    "nmmmmM.M",
    "vwwwwW.M",
    "vwwwwW.m",
    "nmmmmMnn",
    ".vvvvv..",
)
# The same tankard with fewer details, in the one gray BUSY asks for: foam spilling over, the body, the handle.
BACK_GRAY = 0x88
APP_ICON_BACK = (
    ".##.###....",
    "#########..",
    "#########..",
    ".##########",
    ".#######..#",
    ".#######..#",
    ".#######..#",
    ".##########",
    ".#######...",
    ".#######...",
    "..#####....",
)


def app_icons():
    """The two menu icons: the front one in color (RGBA), the back one in one gray (LA); every pixel opaque or clear."""
    front = Image.new("RGBA", (8, 8), CLEAR)
    for y, row in enumerate(APP_ICON_FRONT):
        for x, mark in enumerate(row):
            if mark != ".":
                h = APP_ICON_COLORS[mark]
                front.putpixel((x, y), (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255))
    back = Image.new("LA", (11, 11), (0, 0))
    for y, row in enumerate(APP_ICON_BACK):
        for x, mark in enumerate(row):
            if mark == "#":
                back.putpixel((x, y), (BACK_GRAY, 255))
    return front, back


def save_app_icons(sheets):
    """Writes src/appmeta's icons; with --sheets also an 8x sheet, on black, of the icons there before and after."""
    meta = APP / "src/appmeta"
    old = [Image.open(meta / n).convert("RGBA") for n in ("icon_front_8x8.png", "icon_back_11x11.png")] if sheets else []
    front, back = app_icons()
    front.save(meta / "icon_front_8x8.png")
    back.save(meta / "icon_back_11x11.png")
    print("  src/appmeta/icon_front_8x8.png, src/appmeta/icon_back_11x11.png")
    if sheets:
        scale, gap = 8, 16
        cell = 11 * scale
        sheet = Image.new("RGBA", (4 * cell + 5 * gap, cell + 2 * gap), (0, 0, 0, 255))
        for i, im in enumerate([old[0], old[1], front, back.convert("RGBA")]):
            big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
            sheet.alpha_composite(big, (gap + i * (cell + gap) + (cell - big.width) // 2, gap + (cell - big.height) // 2))
        sheets.mkdir(parents=True, exist_ok=True)
        sheet.save(sheets / "app-icons-before-after.png")
        print(f"  {sheets / 'app-icons-before-after.png'}: before (front, back), after (front, back)")


def main():
    args = sys.argv[1:]
    sheets = Path(args[args.index("--sheets") + 1]) if "--sheets" in args else None
    if "--icons" in args:
        save_app_icons(sheets)
        return
    convert = encoder()
    drawn = {}
    for name, draw in ICONS.items():
        frames = draw()
        drawn[name] = frames
        save_anim(convert, name, frames)
    save_stills(drawn)
    if sheets:
        save_overview(sheets, drawn)
    for name, draw in wide_animations().items():
        frames = draw()
        save_anim(convert, name, frames)
        if sheets and name in ("roll_tavern", "wipe_tavern"):
            save_strip(sheets, name, frames)
    frames = intro()
    save_anim(convert, "intro", frames)
    if sheets:
        save_strip(sheets, "intro", frames[::3])


if __name__ == "__main__":
    main()
