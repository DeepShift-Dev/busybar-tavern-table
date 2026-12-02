// The rules of rolling, saving and fitting text (src/roller.ts, src/store.ts, src/text.ts), and 2,000 rolls of
// every table checked against both displays. Run: npm test (Node 24 runs TypeScript as it is; nothing to install).
import assert from "node:assert/strict";
import { test } from "node:test";
import { countOf, createDice, createRoller, entry, type Dice } from "../src/roller.ts";
import { KEPT_ROLLS, rollFrom, stateFrom, stateText } from "../src/store.ts";
import { LISTS, NORMAL_WIDTHS, SMALL_WIDTHS, TABLES, TONES } from "../src/tables.ts";
import { clip, fit, widthIn, wrap } from "../src/text.ts";

/** The same limits as src/views.ts and tools/make_tables.py. */
const FRONT_ROOM = 70;
const BACK_ROOM = 140;
const BACK_ROWS = 6;
const ROLLS_PER_TABLE = 2000;

/** Dice that give a fixed run of numbers, for exact answers. */
function fixedDice(values: number[]): Dice {
  let i = 0;
  return { stir: () => undefined, below: (n) => (n <= 1 ? 0 : values[i++ % values.length] % n) };
}

test("a list held as one string is read entry by entry", () => {
  const list = "alpha\nbeta\ngamma";
  assert.equal(countOf(list), 3);
  assert.deepEqual([0, 1, 2].map((i) => entry(list, i)), ["alpha", "beta", "gamma"]);
  assert.equal(entry(list, 5), "");
});

test("no entry of a list comes again before half the list has come up", () => {
  const roller = createRoller(createDice());
  const table = TABLES.findIndex((t) => t.key === "weather");
  const count = countOf(LISTS.sky);
  const tops: string[] = [];
  for (let i = 0; i < count * 6; i += 1) tops.push(roller.roll(table).top);
  const window = Math.floor(count / 2);
  for (let i = 0; i < tops.length; i += 1) {
    const recent = tops.slice(Math.max(0, i - window), i);
    assert.ok(!recent.includes(tops[i]), `"${tops[i]}" came again within ${window} rolls`);
  }
});

test("in the Dark tone too, no entry comes again before half of what the tone can roll has come up", () => {
  const roller = createRoller(createDice(), () => "dark");
  const table = TABLES.findIndex((t) => t.key === "weather");
  const [light] = TONES.sky ?? [0, 0];
  const window = Math.floor((countOf(LISTS.sky) - light) / 2);
  const tops: string[] = [];
  for (let i = 0; i < 600; i += 1) tops.push(roller.roll(table).top);
  for (let i = 0; i < tops.length; i += 1) {
    const recent = tops.slice(Math.max(0, i - window), i);
    assert.ok(!recent.includes(tops[i]), `"${tops[i]}" came again within ${window} rolls`);
  }
});

test("every entry of a list comes up", () => {
  const roller = createRoller(createDice());
  const table = TABLES.findIndex((t) => t.key === "weather");
  const seen = new Set<string>();
  for (let i = 0; i < 400; i += 1) seen.add(roller.roll(table).top);
  assert.equal(seen.size, countOf(LISTS.sky));
});

test("the skip over recent entries gives the expected entry", () => {
  // Always the first free place: entries 0, 1, 2 ... in order, never one kept out.
  const roller = createRoller(fixedDice([0]));
  const table = TABLES.findIndex((t) => t.key === "weather");
  const tops = [0, 1, 2].map(() => roller.roll(table).top);
  assert.deepEqual(tops, [0, 1, 2].map((i) => entry(LISTS.sky, i)));
});

test("OK on a roll keeps the table, the template and the top line", () => {
  const roller = createRoller(createDice());
  TABLES.forEach((_table, t) => {
    const first = roller.roll(t);
    const again = roller.rest(first);
    assert.equal(again.t, first.t);
    assert.equal(again.f, first.f);
    assert.equal(again.top, first.top);
    assert.equal(again.gm.length, first.gm.length);
  });
});

test("saved rolls are read back, and bad ones are dropped", () => {
  const roller = createRoller(createDice());
  const rolls = TABLES.map((_t, i) => roller.roll(i));
  const back = stateFrom(stateText({ place: 3, rolls }));
  assert.equal(back.place, 3);
  assert.deepEqual(back.rolls, rolls.slice(0, KEPT_ROLLS));
  assert.equal(rollFrom({ t: "1", f: 0, a: "x", b: "y", g: [] }), null);
  assert.equal(rollFrom({ t: TABLES.length, f: 0, a: "x", b: "y", g: [] }), null);
  assert.equal(rollFrom({ t: 0, f: 0, a: 5, b: "y", g: [] }), null);
  assert.equal(rollFrom(null), null);
  assert.deepEqual(stateFrom("not json"), { place: 0, rolls: [] });
  assert.deepEqual(stateFrom("null"), { place: 0, rolls: [] });
  assert.deepEqual(stateFrom(null), { place: 0, rolls: [] });
});

test("text is measured, wrapped and shortened to fit", () => {
  assert.equal(widthIn(SMALL_WIDTHS, ""), 0);
  assert.ok(widthIn(SMALL_WIDTHS, "WWW") > widthIn(SMALL_WIDTHS, "iii"));
  const long = "the quick brown fox jumps over the lazy dog and keeps on running far away";
  for (const line of wrap(long, SMALL_WIDTHS, 60)) assert.ok(widthIn(SMALL_WIDTHS, line) <= 60);
  assert.equal(wrap(long, SMALL_WIDTHS, 60).join(" "), long);
  const cut = fit(long, SMALL_WIDTHS, 60);
  assert.ok(cut.endsWith("...") && widthIn(SMALL_WIDTHS, cut) <= 60);
  assert.equal(fit("short", SMALL_WIDTHS, 60), "short");
  const clipped = clip(["one", "two", "three"], 2, SMALL_WIDTHS, 60);
  assert.deepEqual(clipped, ["one", "two..."]);
});

test(`${ROLLS_PER_TABLE} rolls of every table fit both displays`, () => {
  const roller = createRoller(createDice());
  TABLES.forEach((table, t) => {
    for (let i = 0; i < ROLLS_PER_TABLE; i += 1) {
      const roll = roller.roll(t);
      const all = [roll.top, roll.line, ...roll.gm].join(" ");
      assert.ok(!all.includes("{") && !all.includes("}"), `${table.name}: a template was left unfilled: ${all}`);
      assert.ok(widthIn(SMALL_WIDTHS, roll.top) <= FRONT_ROOM, `${table.name}: top line too wide: ${roll.top}`);
      assert.ok(widthIn(NORMAL_WIDTHS, roll.top) <= BACK_ROOM, `${table.name}: top line too wide for the back: ${roll.top}`);
      let rows = 0;
      for (const text of [roll.line, ...roll.gm]) rows += wrap(text, SMALL_WIDTHS, BACK_ROOM).length;
      assert.ok(rows <= BACK_ROWS, `${table.name}: ${rows} rows on the back display: ${all}`);
    }
  });
});

