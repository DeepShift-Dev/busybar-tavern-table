// What the app remembers between launches: the latest rolls, the table the wheel was on, and whether the first
// launch's hint was shown. Flash wears with every write, so main.ts saves after a quiet spell, not on every roll.
//
// Saved as JSON under key "s": { p: table the wheel is on, r: rolls, newest first }, each roll
// { t: table, f: template, a: top line, b: second line, g: game master's lines }. Short keys keep the file small.
import { TABLES } from "./tables.ts";
import type { Roll } from "./roller.ts";

const STATE_KEY = "s";
const HINT_KEY = "h";

/** How many rolls are kept. */
export const KEPT_ROLLS = 12;
/** Longest texts accepted from the file: anything longer was not written by this app. */
const MAX_TOP = 80;
const MAX_LINE = 160;
const MAX_GM_LINES = 4;

export interface Saved {
  place: number;
  /** Newest first. */
  rolls: Roll[];
}

function isText(value: unknown, most: number): value is string {
  return typeof value === "string" && value.length <= most;
}

function isIndex(value: unknown, below: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < below;
}

/** A roll as saved, if it still makes sense; null if not (say, after a table was taken out of TABLES.md). */
export function rollFrom(value: unknown): Roll | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as { t?: unknown; f?: unknown; a?: unknown; b?: unknown; g?: unknown };
  if (!isIndex(v.t, TABLES.length) || !isIndex(v.f, TABLES[v.t].forms.length)) return null;
  if (!isText(v.a, MAX_TOP) || !isText(v.b, MAX_LINE) || !Array.isArray(v.g)) return null;
  const gm: string[] = [];
  for (const line of v.g) if (isText(line, MAX_LINE) && gm.length < MAX_GM_LINES) gm.push(line);
  return { t: v.t, f: v.f, top: v.a, line: v.b, gm };
}

/** The saved state read from its JSON text; a fresh one when there is none or it cannot be read. */
export function stateFrom(text: string | null): Saved {
  const out: Saved = { place: 0, rolls: [] };
  if (text === null) return out;
  try {
    const saved: unknown = JSON.parse(text);
    if (typeof saved !== "object" || saved === null) return out;
    const { p, r } = saved as { p?: unknown; r?: unknown };
    if (isIndex(p, TABLES.length)) out.place = p;
    if (Array.isArray(r)) {
      for (const each of r) {
        const roll = rollFrom(each);
        if (roll !== null && out.rolls.length < KEPT_ROLLS) out.rolls.push(roll);
      }
    }
  } catch {
    // A file that cannot be read is a fresh start.
  }
  return out;
}

export function loadState(): Saved {
  try {
    return stateFrom(localStorage.getItem(STATE_KEY));
  } catch {
    return stateFrom(null);
  }
}

export function stateText(saved: Saved): string {
  const r = saved.rolls.map((roll) => ({ t: roll.t, f: roll.f, a: roll.top, b: roll.line, g: roll.gm }));
  return JSON.stringify({ p: saved.place, r });
}

export function saveState(saved: Saved): void {
  localStorage.setItem(STATE_KEY, stateText(saved));
}

export function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) !== null;
  } catch {
    return true;
  }
}

export function markHintSeen(): void {
  localStorage.setItem(HINT_KEY, "1");
}
