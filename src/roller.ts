// Rolling on the tables: one entry of each list a template names, at random, avoiding the entries a list gave
// lately. The lists are long strings (tables.ts); an entry is found by counting newlines, so nothing is split up.
import type { Tone } from "./content.ts";
import { LISTS, TABLES, TONES, type Form } from "./tables.ts";

/** A roll as the app shows and keeps it. */
export interface Roll {
  /** Its table and template, by place in TABLES and in the table's forms. */
  readonly t: number;
  readonly f: number;
  readonly top: string;
  readonly line: string;
  readonly gm: readonly string[];
}

/** A small source of random numbers. It is stirred by the moment each control is used, which nobody can time. */
export interface Dice {
  stir(n: number): void;
  /** A whole number from 0 up to, not including, n. */
  below(n: number): number;
}

export function createDice(): Dice {
  let s = (Date.now() ^ 0x9e3779b9) | 0 || 1;
  const next = (): number => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s >>> 0;
  };
  return {
    stir(n: number): void {
      s = (s ^ (n | 0)) | 0 || 1;
      next();
    },
    below(n: number): number {
      return n <= 1 ? 0 : next() % n;
    },
  };
}

export interface Roller {
  /** A whole new roll on a table. */
  roll(table: number): Roll;
  /** The same top line (and template), everything else rolled again. */
  rest(from: Roll): Roll;
}

/** The entry at place `at` of a list held as one string. */
export function entry(list: string, at: number): string {
  let start = 0;
  for (let i = 0; i < at; i += 1) {
    const cut = list.indexOf("\n", start);
    if (cut < 0) return "";
    start = cut + 1;
  }
  const end = list.indexOf("\n", start);
  return end < 0 ? list.slice(start) : list.slice(start, end);
}

/** How many entries a list held as one string has. */
export function countOf(list: string): number {
  let n = 1;
  for (let i = list.indexOf("\n"); i >= 0; i = list.indexOf("\n", i + 1)) n += 1;
  return n;
}

/**
 * The places a list may roll from in a tone, [from, to): each list holds its light entries first and its dark ones
 * last (tools/make_tables.py), so a tone is a range.
 */
export function toneRange(name: string, count: number, tone: Tone): [number, number] {
  const [light, dark] = TONES[name] ?? [0, 0];
  return [tone === "dark" ? light : 0, tone === "light" ? count - dark : count];
}

/** In the Dark tone, this share of rolls (in percent) comes from a list's dark entries alone... */
export const DARK_LEAN_PERCENT = 70;
/** ...in a list that has at least this many of them. */
const DARK_LEAN_MIN = 8;

/** `tone` is asked at every roll, so a change in the settings counts from the next roll. */
export function createRoller(dice: Dice, tone: () => Tone = () => "both"): Roller {
  const counts: Record<string, number> = {};
  /** For each list, the places it gave lately, newest last: none of them comes again for a while. */
  const recent: Record<string, number[]> = {};

  const pick = (name: string): string => {
    const list = LISTS[name];
    if (list === undefined) return "?";
    let count = counts[name];
    if (count === undefined) {
      count = countOf(list);
      counts[name] = count;
    }
    const now = tone();
    let [from, to] = toneRange(name, count, now);
    // Dark leans dark: where a list has enough dark entries, most rolls come from those alone, not only from the
    // untagged ones beside them, so the Dark tone reads as dark as it promises.
    const dark = (TONES[name] ?? [0, 0])[1];
    if (now === "dark" && dark >= DARK_LEAN_MIN && dice.below(100) < DARK_LEAN_PERCENT) from = count - dark;
    // The whole history is kept, whatever range this roll uses: a roll from the dark entries alone must not make the
    // list forget the untagged ones it gave lately.
    const history = recent[name] ?? [];
    recent[name] = history;
    // Of the places given lately, those this roll could give; at least half of its range comes up before one may
    // come again.
    const keepOut = Math.floor((to - from) / 2);
    const inRange = history.filter((at) => at >= from && at < to);
    const out = (keepOut > 0 ? inRange.slice(-keepOut) : []).sort((a, b) => a - b);
    let at = from + dice.below(to - from - out.length);
    // Skip over the entries that are kept out, in order: every other entry is as likely as the rest.
    for (const taken of out) if (taken <= at) at += 1;
    history.push(at);
    while (history.length > Math.floor(count / 2)) history.shift();
    return entry(list, at);
  };

  /** A template with each {list} replaced by an entry of that list. */
  const fill = (template: string): string => {
    let out = "";
    let from = 0;
    for (;;) {
      const open = template.indexOf("{", from);
      if (open < 0) break;
      const close = template.indexOf("}", open);
      if (close < 0) break;
      out += template.slice(from, open) + pick(template.slice(open + 1, close));
      from = close + 1;
    }
    return out + template.slice(from);
  };

  const make = (t: number, f: number, top: string | null): Roll => {
    const form: Form = TABLES[t].forms[f];
    return { t, f, top: top ?? fill(form.top), line: fill(form.line), gm: form.gm.map(fill) };
  };

  return {
    roll(table: number): Roll {
      const forms = TABLES[table].forms;
      return make(table, dice.below(forms.length), null);
    },
    rest(from: Roll): Roll {
      return make(from.t, from.f, from.top);
    },
  };
}
