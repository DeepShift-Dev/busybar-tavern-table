#!/usr/bin/env python3
"""
Makes Tavern Table's sounds: every .snd under src/sounds.

    python3 tools/make_sounds.py        (standard library only)

A .snd file is plain sound samples with no header: 16-bit, little-endian, one channel, 44100 a second (what the
BUSY Bar firmware's own converter writes). These sounds are computed outright; nothing else is needed.

roll goes with the roll animation: dice rattle in a cup, then the die bounces three times (frames 6, 11 and 15
of the animation, at 25 frames a second) and a two-note chime rings as it lands.
quill is for "keep the top line, roll the rest": a pen scratching twice and a tick.
edge is for a wheel turn past the end of the history: one soft, low wooden knock (soft level, like quill).
intro goes with the intro animation (tools/make_art.py): the latch and the door's low thud as it swings (frame 10),
soft footsteps across the room (frames 46 to 78), a chair scraped and sat on (frame 88), and two wooden tankards
knocking together with a bright ring as the drinks meet (frame 114); then the title's chains jingle (frame 133), its
board lands with a wooden thud (frame 140) and a soft rising shimmer follows the gleam across its letters (frame 150).

Each sound's length in ms goes into src/soundLengths.ts, which src/sound.ts reads. The bar starts a sound about 45 ms after it is
asked for, which the timings below allow for.
"""

import math
import random
import struct
from pathlib import Path

RATE = 44100
APP = Path(__file__).resolve().parent.parent
OUT = APP / "src/sounds"
LENGTHS = APP / "src/soundLengths.ts"
LATE = 0.045


def ring(hz, seconds, volume=0.5):
    """A struck note that dies away, like a small bell."""
    count = int(RATE * seconds)
    fade_in = int(RATE * 0.002)
    return [
        volume * min(1.0, i / fade_in) * math.exp(-4.5 * i / count)
        * (math.sin(2 * math.pi * hz * i / RATE) + 0.3 * math.sin(2 * math.pi * hz * 2.01 * i / RATE)) / 1.3
        for i in range(count)
    ]


def clack(hz, volume=0.5, seed=1, seconds=0.045):
    """Bone or wood on a table: a hard click with a short hollow note in it."""
    noise = random.Random(seed)
    count = int(RATE * seconds)
    return [
        volume * math.exp(-11.0 * i / count)
        * (0.55 * math.sin(2 * math.pi * hz * i / RATE) + 0.45 * noise.uniform(-1, 1))
        for i in range(count)
    ]


def scratch(seconds, volume=0.25, seed=5):
    """A pen on paper: rough noise, filtered, that swells and fades."""
    noise = random.Random(seed)
    count = int(RATE * seconds)
    out, last = [], 0.0
    for i in range(count):
        envelope = math.sin(math.pi * i / count)
        last = 0.3 * last + 0.7 * noise.uniform(-1, 1)
        grain = 1.0 if (i // 300) % 3 else 0.5
        out.append(volume * envelope * last * grain)
    return out


def at(parts):
    """Lays sounds on a timeline: parts are (start in seconds, samples)."""
    length = max(int(RATE * start) + len(samples) for start, samples in parts)
    out = [0.0] * length
    for start, samples in parts:
        offset = int(RATE * start)
        for i, value in enumerate(samples):
            out[offset + i] += value
    return out


def frame(n):
    return max(0.0, n / 25 - LATE)


# The rattle: quick, uneven clicks of dice knocking together in a cup.
_r = random.Random(11)
RATTLE = [(0.012 * i + _r.uniform(0, 0.006), clack(_r.uniform(1400, 2600), 0.22, seed=30 + i, seconds=0.02)) for i in range(16)]
BOUNCES = [(frame(6), clack(900.0, 0.55, 2)), (frame(11), clack(950.0, 0.42, 3)), (frame(15), clack(1000.0, 0.32, 4))]
CHIME = [(frame(15) + 0.05, ring(1046.5, 0.18, 0.38)), (frame(15) + 0.17, ring(1568.0, 0.48, 0.45))]

# The intro's footsteps: soft and low, one each step's bob of the animation (every 5 frames), the last a little louder.
STEPS = [(frame(46 + 5 * i), clack(160.0 + 15 * (i % 2), 0.16 + 0.01 * i, seed=40 + i, seconds=0.05)) for i in range(7)]
INTRO = (
    [(frame(9), clack(2400.0, 0.18, 50, 0.02)), (frame(10), clack(140.0, 0.34, 51, 0.09)), (frame(10), ring(98.0, 0.3, 0.22))]
    + STEPS
    + [(frame(86), scratch(0.16, 0.12, seed=52)), (frame(90), clack(200.0, 0.3, 53, 0.07))]
    + [(frame(114), clack(520.0, 0.5, 54, 0.05)), (frame(114) + 0.012, clack(610.0, 0.42, 55, 0.05)),
       (frame(114) + 0.02, ring(1318.5, 0.5, 0.3)), (frame(114) + 0.03, ring(1760.0, 0.6, 0.26))]
    + [(frame(133) + 0.03 * i, clack(3000.0 + 300 * (i % 3), 0.08, seed=60 + i, seconds=0.015)) for i in range(6)]
    + [(frame(140), clack(120.0, 0.42, 66, 0.1)), (frame(140), ring(82.4, 0.35, 0.25))]
    + [(frame(150) + 0.09 * i, ring(hz, 0.5, 0.12)) for i, hz in enumerate((1046.5, 1318.5, 1568.0, 2093.0))]
)

SOUNDS = {
    "intro": at(INTRO),
    "roll": at(RATTLE + BOUNCES + CHIME),
    "edge": at([(0.0, clack(330.0, 0.18, 21, 0.03)), (0.0, ring(196.0, 0.22, 0.29))]),
    "quill": at([(0.0, scratch(0.12)), (0.15, scratch(0.14, seed=6)), (0.33, clack(2200.0, 0.3, 9, 0.03)), (0.34, ring(1318.5, 0.08, 0.2))]),
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    lengths = {}
    for name, samples in SOUNDS.items():
        data = b"".join(struct.pack("<h", int(max(-1.0, min(1.0, value)) * 32767)) for value in samples)
        (OUT / f"{name}.snd").write_bytes(data)
        lengths[name] = round(1000 * len(samples) / RATE)
        print(f"  src/sounds/{name}.snd: {lengths[name]} ms, {len(data)} bytes")
    pairs = ", ".join(f"{name}: {ms}" for name, ms in lengths.items())
    LENGTHS.write_text(
        "// Made by tools/make_sounds.py: how long each of the app's own sounds lasts, in ms.\n\n"
        f"export const SOUND_MS = {{ {pairs} }} as const;\n"
    )
    print(f"  {LENGTHS.relative_to(APP)}")


if __name__ == "__main__":
    main()
