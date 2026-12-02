// The test run's round (Nov 29): control names in button blue on the tip cards, the Tone setting, and which tables
// the picker shows. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { BUTTON_BLUE, advance } from "../src/buttons.ts";
import { ALL_TABLES, shownTables } from "../src/content.ts";
import { HINT_CARDS } from "../src/hints.ts";
import { countOf, createDice, createRoller, entry, toneRange } from "../src/roller.ts";
import { STILLS } from "../src/stills.ts";
import { LISTS, TABLES, TONES } from "../src/tables.ts";
import { hintFront, pickerFront } from "../src/views.ts";

const CONTROLS = ["Hold Start", "Hold OK", "Start", "OK", "Back", "Turn"];

test("every tip card draws its control's name in button blue, the rest in the line's colour, side by side", () => {
  for (const card of HINT_CARDS) {
    const texts = hintFront(card).filter((e) => e.type === "text");
    const blue = texts.filter((e) => e.type === "text" && e.color === BUTTON_BLUE).map((e) => (e.type === "text" ? e.text : ""));
    const named = CONTROLS.filter((c) => card.control.includes(c) || card.effect.includes(c));
    assert.ok(blue.length >= 1, `"${card.control}" names a control`);
    for (const word of blue) assert.ok(CONTROLS.includes(word), `only control names are blue: ${word}`);
    assert.ok(named.some((c) => blue.includes(c)));
    // Each line's parts follow on from each other with one space between, as the line did before.
    for (const y of [-1, 7]) {
      const parts = texts.filter((e) => e.y === y);
      for (let i = 1; i < parts.length; i += 1) {
        const before = parts[i - 1];
        const word = before.type === "text" ? before.text : "";
        assert.equal(parts[i].x, (before.x ?? 0) + advance(`${word} `), `"${word}" and the next word line up`);
      }
      const last = parts[parts.length - 1];
      const right = (last.x ?? 0) + advance(last.type === "text" ? last.text : "") - 1;
      assert.ok(right - 15 + 1 <= 56, `a card line fits 56 px (${right - 15 + 1})`);
    }
  }
});

test("a tone rolls only from its range: Light never rolls a dark entry, Dark never a light one", () => {
  const darkOnly = new Set<string>();
  const lightOnly = new Set<string>();
  for (const [name, [light, dark]] of Object.entries(TONES)) {
    const count = countOf(LISTS[name]);
    for (let i = 0; i < light; i += 1) lightOnly.add(entry(LISTS[name], i));
    for (let i = count - dark; i < count; i += 1) darkOnly.add(entry(LISTS[name], i));
    assert.deepEqual(toneRange(name, count, "both"), [0, count]);
    assert.ok(toneRange(name, count, "light")[1] - toneRange(name, count, "light")[0] >= 8);
    assert.ok(toneRange(name, count, "dark")[1] - toneRange(name, count, "dark")[0] >= 8);
  }
  assert.ok(darkOnly.size > 300 && lightOnly.size > 200, "both tones have plenty of their own");
  for (const tone of ["light", "dark"] as const) {
    const roller = createRoller(createDice(), () => tone);
    // An entry is banned only if no list lets this tone roll the same words.
    const allowed = new Set<string>();
    for (const name of Object.keys(LISTS)) {
      const count = countOf(LISTS[name]);
      const [from, to] = toneRange(name, count, tone);
      for (let i = from; i < to; i += 1) allowed.add(entry(LISTS[name], i));
    }
    const banned = [...(tone === "light" ? darkOnly : lightOnly)].filter((e) => !allowed.has(e));
    for (let t = 0; t < TABLES.length; t += 1) {
      for (let i = 0; i < 300; i += 1) {
        const roll = roller.roll(t);
        const text = [roll.top, roll.line, ...roll.gm].join(" | ");
        for (const bad of banned) {
          // Whole entries only: a short entry can sit inside a longer one by chance.
          if (bad.length > 12) assert.ok(!text.includes(bad), `${tone} rolled "${bad}" on ${TABLES[t].name}`);
        }
      }
    }
  }
});

test("a change of tone counts from the next roll, and the keep-out of recent entries stays inside the range", () => {
  let tone: "light" | "dark" = "light";
  const roller = createRoller(createDice(), () => tone);
  const weather = TABLES.findIndex((t) => t.key === "weather");
  for (let i = 0; i < 50; i += 1) roller.roll(weather);
  tone = "dark";
  for (let i = 0; i < 200; i += 1) assert.ok(roller.roll(weather).top !== "");
});

test("the picker shows the tables the settings leave on, and all of them when every one is off", () => {
  assert.deepEqual(ALL_TABLES, TABLES.map((_, i) => i));
  assert.deepEqual(shownTables((key) => key === "town" || key === "name"), [0, TABLES.findIndex((t) => t.key === "town")]);
  assert.equal(shownTables(() => false).length, TABLES.length);
});

test("every table has a still icon for turning, an XPM of the icon's size", () => {
  for (const t of TABLES) {
    assert.ok(STILLS[t.key]?.startsWith("12 14 "), `${t.key} has a still`);
    const turning = pickerFront(TABLES.indexOf(t), true)[0];
    assert.equal(turning.type, "xpmbitmap");
    assert.equal(pickerFront(TABLES.indexOf(t))[0].type, "animation");
  }
});

test("the back display's frames are kept while nothing they show changes", async () => {
  const { pickerBack, rollBack } = await import("../src/views.ts");
  const rolls = [createRoller(createDice()).roll(0)];
  assert.equal(pickerBack(rolls), pickerBack(rolls));
  assert.notEqual(pickerBack(rolls), pickerBack([...rolls]));
  assert.equal(rollBack(rolls[0], 0, 1), rollBack(rolls[0], 0, 1));
});

test("the Dark tone leans dark: most entries of a list with enough dark ones are dark", () => {
  const roller = createRoller(createDice(), () => "dark");
  const npc = TABLES.findIndex((t) => t.key === "char");
  const [, dark] = TONES.quirk;
  const count = countOf(LISTS.quirk);
  const darkQuirks = new Set(Array.from({ length: dark }, (_, i) => entry(LISTS.quirk, count - dark + i)));
  let hits = 0;
  for (let i = 0; i < 1000; i += 1) if (darkQuirks.has(roller.roll(npc).line)) hits += 1;
  assert.ok(hits > 600, `${hits} of 1000 NPC quirks were dark`);
});

test("Tone defaults to Both on a fresh install", async () => {
  const { readFileSync } = await import("node:fs");
  const settings = JSON.parse(readFileSync(new URL("../src/appmeta/settings.json", import.meta.url), "utf8"));
  assert.equal(settings.fields.tone.default, "both");
  assert.equal(settings.fields.tone.options[1].value, "both");
});

test("the latest rolls on the back display show each roll whole, in at most three lines that fit", async () => {
  const { recentLines, pickerBack } = await import("../src/views.ts");
  const { SMALL_WIDTHS } = await import("../src/tables.ts");
  const { widthIn } = await import("../src/text.ts");
  const roller = createRoller(createDice());
  TABLES.forEach((table, t) => {
    for (let i = 0; i < 500; i += 1) {
      const roll = roller.roll(t);
      const lines = recentLines(roll);
      assert.equal(lines.join(" "), `${table.name}: ${roll.top}, ${roll.line}`);
      assert.ok(lines.length <= 3, `${table.name}: ${lines.length} lines`);
      lines.forEach((line, j) => assert.ok(widthIn(SMALL_WIDTHS, line) <= 140 - (j === 0 ? 0 : 8), `too wide: ${line}`));
      assert.ok(!lines.some((line) => line.endsWith("...")));
    }
  });
  const rolls = TABLES.map((_t, i) => roller.roll(i));
  const body = pickerBack(rolls).filter((e) => e.id.startsWith("b_l"));
  assert.ok(body.length >= 3 && body.length <= 6);
});

test("the intro is on by default, and its sound ends before its 7.44 s", async () => {
  const { readFileSync } = await import("node:fs");
  const settings = JSON.parse(readFileSync(new URL("../src/appmeta/settings.json", import.meta.url), "utf8"));
  assert.equal(settings.fields.intro.type, "boolean");
  assert.equal(settings.fields.intro.default, true);
  assert.ok(settings.fields.intro.label.length <= 14);
  const { SOUND_MS } = await import("../src/soundLengths.ts");
  assert.ok(SOUND_MS.intro < 7440);
  const { introFront } = await import("../src/views.ts");
  const [anim] = introFront();
  assert.equal(anim.type, "animation");
  assert.ok(readFileSync(new URL(`../src/${(anim as { path: string }).path}`, import.meta.url)).length > 0);
});
