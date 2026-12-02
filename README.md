# Tavern Table

A game master's improv generator for tabletop RPGs, on the BUSY Bar. Stand the bar on the table with its front
display toward the players. When they ask the barkeep's name or open a chest you forgot to stock, turn the
wheel to the table you need and press Start.

- An intro as the app opens: through a tavern's door at night, across the room past the fire and the bar, and
  down at a table with a dwarf, an elf, a wizard and an orc, where the drinks meet in a toast; then the title drops
  in on a signboard (about seven seconds, with sound). Any button skips it; the Intro setting turns it off.
- Fourteen tables: **Name**, **NPC**, **Tavern**, **Rumor**, **Weather**, **Loot**, **Trouble**, **Road**,
  **Shop**, **Job**, **Ruin**, **Monster**, **Town** and **Room** (a dungeon room). More than 2,700 hand-written
  entries, combined for each roll, so results almost never repeat.
- A **Tone** setting: Light (funny and warm), Dark (grim and eerie, never explicit) or Both. Each table can be
  switched off in the settings, so the wheel only passes the tables your game uses.
- The front display shows the players the headline; the back display shows the game master the whole roll,
  with the lines only the GM should see (whether a rumor is true, what a stranger hides, what the loot is worth).
- OK keeps the top line and rolls the rest again: the same tavern with a new keeper, menu and event.
- Two help lines at the foot of the back display name every control on the screen that shows, Back included.
- Behind the tables, the back display lists your latest rolls, each wrapped into whole lines so it reads in full.
- The last 12 rolls are kept, also after the app is closed. Turn the wheel on a roll to step back through them;
  the back display says where you are ("LATEST", "3 BACK"); past either end, a soft knock and a short note ("No older
  rolls") say there is no further to go.

Everything is built in: no Wi-Fi, no account, nothing sent off the bar.

## Controls

| Control | In the tables | On a roll |
| --- | --- | --- |
| Wheel turn | pick a table | step back through earlier rolls, and forward again |
| Start | roll it | roll the same table again |
| OK (press the wheel) | roll it | keep the top line, roll the rest again |
| Back | leave the app | back to the tables |

## Settings

| Setting | Default |
| --- | --- |
| Sounds | on |
| Status lights (one blink as a roll lands) | on |
| Intro as the app opens | on |
| Scroll speed of a long second line | Medium |
| Show tips (Once: the first time the app opens; Always: every time) | Once |
| Tone (Light, Both or Dark) | Both |
| Name table, NPC table, ... Room table: show each table in the picker | on (with every table off, all show) |

## How it is built

The app is plain TypeScript for the bar's JavaScript engine, in small modules with one job each:

| File | Its job |
| --- | --- |
| `src/main.ts` | wires the parts together: the two screens, what each control does there, when to save |
| `src/input.ts` | what a control means on the screen that is showing (pure) |
| `src/roller.ts` | rolling: an entry of each list a template names, never one its list gave lately |
| `src/tables.ts` | the tables, made from `TABLES.md` by `tools/make_tables.py` (not edited by hand) |
| `src/views.ts` | what each display shows, as plain lists of elements |
| `src/text.ts` | measuring, wrapping and shortening text with the fonts' own letter widths |
| `src/hints.ts` | the first launch's four hint cards: each control moves on one card, Back puts them away |
| `src/buttons.ts` | pictures of the bar's buttons for the hint cards, and control names drawn in button blue |
| `src/stills.ts` | each table icon's first frame, shown still while the wheel turns (made by `tools/make_art.py`) |
| `src/content.ts` | the Tone and which tables the picker shows (pure) |
| `src/screen.ts` | one draw request in flight, only changed elements sent; a screen changes in one request (what leaves is moved off the display in the same request, then cleared); a refused frame is sent again |
| `src/timer.ts` | every timer of the app: one that is never cleared after it has fired |
| `src/store.ts` | the last rolls and the first-launch hint, validated when read |
| `src/throttle.ts` | when to save: a change at once, then at most every 2 seconds |
| `src/config.ts` | the settings, read again every 4 seconds |
| `src/sound.ts` | the app's three sounds: the roll, the quill, and a soft knock where the history ends |
| `shared/device.ts` | the five calls the app makes to the bar (draw, clear, play and stop a sound, read the settings), with plain `fetch` |
| `shared/settings.ts` | reads the app's settings from the bar |

A roll is a template filled from lists: Tavern's top line is `{tavern_word} {tavern_thing}`, its second line
`{tavern_feature}`, and its game master's lines name the keeper, the menu and tonight's event. Each list is held
as one string with an entry per line, so the entries cost little more memory than their letters. Each list holds
its light entries first and its dark ones last, so a tone is just a range of places to roll from. OK rolls
the same template again with the top line kept.

**Memory.** The app asks for a 192 KiB heap (`heap_size_kib` in `src/appmeta/manifest.json`): the 2,700 entries
are about 55 KB of text. It talks to the bar through its own small client (`shared/device.ts`) instead of the
device library's, which loads all 52 of the bar's API calls; the library is kept for its types only. The heap
peaks at about 125 KiB after a long session.

**Speed.** A turn of the wheel only moves the selection; a frame is made when the screen can send it, so every
click counts and only the newest table is drawn. While the wheel turns, the table's icon stands still.

## The tables, art and sound

- **Tables:** [TABLES.md](TABLES.md) holds every word; `[light]` and `[dark]` mark the entries a tone leaves out. `python3 tools/make_tables.py` checks that every top
  line fits the front display and every roll fits the back display, then writes `src/tables.ts`.
- **Animations:** `tools/make_art.py` draws every `.anim` in `src/animations` pixel by pixel: the table icons,
  the roll (the die that lands and becomes the table's emblem), the wipe and the intro, and writes each icon's first frame to
  `src/stills.ts`. It needs Pillow and the BUSY Bar
  firmware's encoder (`BUSY_FIRMWARE_SCRIPTS` pointing at `scripts/` of busybar-firmware).
- **Sounds:** `python3 tools/make_sounds.py` computes the rattle, clack and chime of a roll, the quill
  scratch, the soft knock at the end of the history and the intro's door, steps and clink, and writes their lengths into `src/soundLengths.ts`.
- **Icons:** `python3 tools/make_art.py --icons` draws the menu icons, a tankard, straight into `src/appmeta`: the
  front one in color, the back one in BUSY's single gray (`--sheets <folder>` adds an enlarged before-and-after sheet).
- **Letter widths** are measured from the BUSY Bar's built-in fonts (SIL Open Font License 1.1, based on Ark Pixel
  Font, © 2021 TakWolf, © 2024-2026 Flipper FZCO).

## Tests

```sh
npm test        # Node 24 alone, nothing to install, no BUSY Bar needed
```

The tests (`tests/`, on `node:test`) cover what each control means on each screen, the screen helper against a
bar that refuses draws and clears (as firmware 1.5.1 does while a BUSY timer runs), the no-repeat rolling, OK
keeping the top line, the saved-data validation, the text helpers, the tones and table switches, the button-blue
words on the tip cards, and 2,000 rolls of every table checked
against both displays.

Built and tested in the BUSY Bar Emulator on firmware 1.5.1 and 1.4.1 (emulator-tested).

## Support

Questions, bugs and ideas are welcome: open an issue in this repository on GitHub
(https://github.com/DeepShift-Dev/busybar-tavern-table/issues).

## License

MIT.
