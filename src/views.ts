// What the app puts on the displays. The front one (72x16) faces the players: a table's name in the picker, or
// a roll's two lines. The back one (160x80) faces the game master: the whole roll with the lines only the game
// master should see, or the latest rolls.
import { buttonLine, buttonPicture } from "./buttons.ts";
import type { HintCard } from "./hints.ts";
import type { Roll } from "./roller.ts";
import type { Element } from "./screen.ts";
import { STILLS } from "./stills.ts";
import { NORMAL_WIDTHS, SMALL_WIDTHS, TABLES } from "./tables.ts";
import { clip, fit, widthIn, wrap } from "./text.ts";

const WHITE = "#FFFFFFFF";
/** A roll's second line: a warm white, like candlelight. */
const WARM = "#FFF0D8FF";
const SOFT = "#FFFFFFB0";
const DIM = "#FFFFFF80";
const FAINT = "#FFFFFF38";

type Font = "small" | "normal" | "bold";
type Align = "top_left" | "top_right" | "bottom_left" | "bottom_right";
type Display = "front" | "back";

// ---------------------------------------------------------------- layout

/** Left edge of the text beside a 12x14 icon on the front display. */
const BESIDE_ICON_X = 15;
/** The two lines of the small font on the front display: capitals on rows 1 to 5 and 9 to 13, tails below. */
const LINE_1_Y = -1;
const LINE_2_Y = 7;
/** The bold font as the upper of two lines. */
const TITLE_Y = -1;
/** Room for a line on the front display, with a pixel clear at each side. */
const FRONT_ROOM = 70;
/** A long second line waits this long before the bar starts to scroll it, and between rounds of scrolling. */
const SCROLL_WAIT_MS = 1500;
const SCROLL_AGAIN_MS = 3000;
/** The wipe covers the second line only. */
const WIPE_Y = 8;
/** Animations play over everything else. */
const ON_TOP = 1;

/** The back display is 160x80; its right 12 px are the BUSY Bar's own status bar. */
const BACK_LEFT = 4;
const BACK_RIGHT = 144;
const BACK_ROOM = BACK_RIGHT - BACK_LEFT;
const BACK_TITLE_Y = 1;
/** Captions on the back display are small capitals (BUSY: tiny reads poorly there), on the title's baseline. */
const BACK_TAG_Y = 3;
/**
 * The two help lines, all capitals: rows 66 to 70 and 73 to 77. The first names the presses and the wheel, the
 * second Back (and, on a roll, where it is in the history, at the right).
 */
const BACK_HELP_Y = [64, 71] as const;
const BACK_RULE_Y = 14;
/** Rows of the small font under the rule: the sixth row's tails end on row 63, clear of the help lines. */
const ROW_PITCH = 8;
const BODY_Y = BACK_RULE_Y + 1;
const BODY_ROWS = 6;

// ---------------------------------------------------------------- elements

function text(id: string, value: string, font: Font, color: string, x: number, y: number, align: Align = "top_left", display: Display = "front"): Element {
  return { id, type: "text", display, text: value, font, color, x, y, align };
}

function back(id: string, value: string, font: Font, color: string, x: number, y: number, align: Align = "top_left"): Element {
  return text(id, value, font, color, x, y, align, "back");
}

/** An animation that loops, at the icon's place on the front display. */
function icon(name: string): Element {
  return { id: "icon", type: "animation", path: `animations/${name}.anim`, loop: true, section: "default", x: 1, y: 1, align: "top_left" };
}

/** The icon's first frame, standing still: shown while the wheel turns, so no animation file opens at each table. */
function still(key: string): Element {
  return { id: "icon_still", type: "xpmbitmap", data: `! XPM2\n${STILLS[key]}`, x: 1, y: 1, align: "top_left" };
}

/** An animation played once over everything. Two ids take turns so that a replay starts from its first frame. */
function oneShot(id: string, name: string, serial: number, y: number): Element {
  return { id: `${id}${serial % 2}`, type: "animation", path: `animations/${name}.anim`, loop: false, section: "default", x: 0, y, align: "top_left", z_index: ON_TOP };
}

/** A line of the small font that the bar scrolls by itself when it is too wide, after a pause; still when it fits. */
function scrolled(id: string, value: string, color: string, y: number, rate: number): Element {
  if (widthIn(SMALL_WIDTHS, value) <= FRONT_ROOM) return text(id, value, "small", color, 1, y);
  return {
    id,
    type: "text",
    text: value,
    font: "small",
    color,
    x: 1,
    y,
    align: "top_left",
    width: FRONT_ROOM,
    scroll_rate: rate,
    scroll_start_delay: SCROLL_WAIT_MS,
    scroll_repeat_delay: SCROLL_AGAIN_MS,
  };
}

/** The help lines' words on each screen, in the shared format: `CONTROL: ACTION`, three spaces between pairs. */
export const HELP = {
  picker: ["START: ROLL   OK: ROLL   TURN: PICK", "BACK: LEAVE"],
  /** On a roll, the wheel names the way it can still go: older, or newer from the oldest. */
  roll: (older: boolean) => ["START: AGAIN   OK: KEEP TOP", `TURN: ${older ? "OLDER" : "NEWER"}   BACK: TABLES`],
} as const;

function help(lines: readonly string[]): Element[] {
  return lines.map((line, i) => back(`b_help${i}`, line, "small", DIM, BACK_LEFT, BACK_HELP_Y[i]));
}

function rule(): Element {
  return { id: "b_rule", type: "rectangle", display: "back", x: BACK_LEFT, y: BACK_RULE_Y, width: BACK_ROOM, height: 1, fill: "solid", fill_colors: [FAINT], border_width: 0, align: "top_left" };
}

// ---------------------------------------------------------------- the front display

/**
 * The picker: the table's icon, its name in its color, and what it rolls. While the wheel turns (`turning`) the icon
 * stands still; it comes to life once the wheel rests.
 */
export function pickerFront(table: number, turning = false): Element[] {
  const t = TABLES[table];
  return [turning ? still(t.key) : icon(t.key), text("t0", t.name, "bold", t.color, BESIDE_ICON_X, TITLE_Y), text("t1", t.note, "small", SOFT, BESIDE_ICON_X, LINE_2_Y)];
}

/**
 * A roll: its top line in the table's color, the second line under it. The second line takes a new id with every
 * roll (`serial`), so the bar starts its scroll from the beginning. A `note` stands in for the second line for a
 * moment, such as "No older rolls" when the wheel turns past the end of the history.
 */
export function rollFront(roll: Roll, scrollRate: number, serial: number, note: string | null = null): Element[] {
  const second = note !== null ? text(`q1${serial % 2}`, note, "small", DIM, 1, LINE_2_Y) : scrolled(`q1${serial % 2}`, roll.line, WARM, LINE_2_Y, scrollRate);
  return [text("q0", roll.top, "small", TABLES[roll.t].color, 1, LINE_1_Y), second];
}

/** The intro, played once over everything as the app opens. */
export function introFront(): Element[] {
  return [{ id: "intro", type: "animation", path: "animations/intro.anim", loop: false, section: "default", x: 0, y: 0, align: "top_left", z_index: ON_TOP }];
}

/** While the settings are read at launch: a dark display (an empty one shows the bar's own "Loading..."). */
export function darkFront(): Element[] {
  return [{ id: "dark", type: "rectangle", x: 0, y: 0, width: 1, height: 1, fill: "solid", fill_colors: ["#000000FF"], border_width: 0, align: "top_left" }];
}

/** The die tumbles in the table's color, lands and turns into the table's emblem. It has the display to itself. */
export function rollingFront(table: number, serial: number): Element[] {
  return [oneShot("roll", `roll_${TABLES[table].key}`, serial, 0)];
}

/** The rest of a roll is being rolled again: the top line stays, a band of light crosses the second line. */
export function wipeFront(roll: Roll, serial: number): Element[] {
  return [text("q0", roll.top, "small", TABLES[roll.t].color, 1, LINE_1_Y), oneShot("wipe", `wipe_${TABLES[roll.t].key}`, serial, WIPE_Y)];
}

/**
 * A card of the first launch's hint: a picture of the button, the control, and what it does. The control's name is in
 * button blue (src/buttons.ts), the rest as before.
 */
export function hintFront(card: HintCard): Element[] {
  return [buttonPicture(card.button), ...buttonLine("h0", card.control, WHITE, BESIDE_ICON_X, LINE_1_Y), ...buttonLine("h1", card.effect, SOFT, BESIDE_ICON_X, LINE_2_Y)];
}

// ---------------------------------------------------------------- the back display

/** Where a roll is in the history, beside the help line. */
function place(age: number, count: number): string {
  if (age === 0) return "LATEST";
  return age === count - 1 ? "OLDEST" : `${age} BACK`;
}

/** Clear pixels between the title and the table's name beside it. */
const TAG_GAP = 6;

/** The last back display made for a roll: made again only when the roll or its place in the history changes. */
let lastRollBack: { roll: Roll; age: number; count: number; frame: Element[] } | null = null;

/**
 * Behind a roll: its top line large, then the second line and the game master's lines, wrapped. `age` is how many
 * rolls ago it was made, of `count` kept.
 */
export function rollBack(roll: Roll, age: number, count: number): Element[] {
  if (lastRollBack !== null && lastRollBack.roll === roll && lastRollBack.age === age && lastRollBack.count === count) return lastRollBack.frame;
  const frame = makeRollBack(roll, age, count);
  lastRollBack = { roll, age, count, frame };
  return frame;
}

function makeRollBack(roll: Roll, age: number, count: number): Element[] {
  const title = fit(roll.top, NORMAL_WIDTHS, BACK_ROOM);
  // The table's name goes beside the title only where there is room for both.
  const tag = TABLES[roll.t].name.toUpperCase();
  const tagFits = widthIn(NORMAL_WIDTHS, title) + TAG_GAP + widthIn(SMALL_WIDTHS, tag) <= BACK_ROOM;
  const frame: Element[] = [
    back("b_h", title, "normal", WHITE, BACK_LEFT, BACK_TITLE_Y),
    back("b_r", tagFits ? tag : "", "small", DIM, BACK_RIGHT, BACK_TAG_Y, "top_right"),
    rule(),
    ...help(HELP.roll(age === 0 || age < count - 1)),
    back("b_age", place(age, count), "small", age === 0 ? DIM : WHITE, BACK_RIGHT, BACK_HELP_Y[1], "top_right"),
  ];
  const seen = wrap(roll.line, SMALL_WIDTHS, BACK_ROOM);
  const secret: string[] = [];
  for (const gm of roll.gm) secret.push(...wrap(gm, SMALL_WIDTHS, BACK_ROOM));
  const rows = clip([...seen, ...secret], BODY_ROWS, SMALL_WIDTHS, BACK_ROOM);
  // What the players can see is bright; what only the game master knows is softer.
  rows.forEach((row, i) => frame.push(back(`b_l${i}`, row, "small", i < seen.length ? WHITE : SOFT, BACK_LEFT, BODY_Y + i * ROW_PITCH)));
  return frame;
}

/** The last back display made for the picker, and the list of rolls it shows. */
let lastPickerBack: { rolls: readonly Roll[]; frame: Element[] } | null = null;

/** Behind the picker: the latest rolls, newest first, a line each; or how to begin when there are none. */
export function pickerBack(rolls: readonly Roll[]): Element[] {
  // The list is replaced, never changed in place (main.ts), so the same list means the same frame.
  if (lastPickerBack !== null && lastPickerBack.rolls === rolls) return lastPickerBack.frame;
  const frame = makePickerBack(rolls);
  lastPickerBack = { rolls, frame };
  return frame;
}

function makePickerBack(rolls: readonly Roll[]): Element[] {
  const frame: Element[] = [
    back("b_h", "Tavern Table", "normal", WHITE, BACK_LEFT, BACK_TITLE_Y),
    back("b_r", rolls.length > 0 ? "LATEST ROLLS" : "", "small", DIM, BACK_RIGHT, BACK_TAG_Y, "top_right"),
    rule(),
    ...help(HELP.picker),
  ];
  if (rolls.length === 0) {
    frame.push(back("b_l0", "No rolls yet.", "small", WHITE, BACK_LEFT, BODY_Y));
    frame.push(back("b_l1", "Turn the wheel to pick a table,", "small", SOFT, BACK_LEFT, BODY_Y + ROW_PITCH));
    frame.push(back("b_l2", "then press Start to roll.", "small", SOFT, BACK_LEFT, BODY_Y + 2 * ROW_PITCH));
    return frame;
  }
  // Each roll wrapped into whole lines, its later lines indented; only rolls that fit whole are shown.
  let row = 0;
  for (let i = 0; i < rolls.length; i += 1) {
    const lines = recentLines(rolls[i]);
    if (row + lines.length > BODY_ROWS) break;
    lines.forEach((line, j) => {
      const x = j === 0 ? BACK_LEFT : BACK_LEFT + RECENT_INDENT;
      frame.push(back(`b_l${row}`, line, "small", i === 0 ? WHITE : DIM, x, BODY_Y + row * ROW_PITCH));
      row += 1;
    });
  }
  return frame;
}

/** How far a roll's later lines in the list of latest rolls sit in from its first. */
const RECENT_INDENT = 8;

/** A roll in the list of latest rolls: its table, top line and second line, wrapped into whole lines. */
export function recentLines(roll: Roll): string[] {
  const words = `${TABLES[roll.t].name}: ${roll.top}, ${roll.line}`;
  const first = wrap(words, SMALL_WIDTHS, BACK_ROOM)[0];
  const rest = words.slice(first.length + 1);
  return rest === "" ? [first] : [first, ...wrap(rest, SMALL_WIDTHS, BACK_ROOM - RECENT_INDENT)];
}
