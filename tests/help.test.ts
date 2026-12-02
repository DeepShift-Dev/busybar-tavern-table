// The back display's help lines: the shared format, every control named, and each line fits the 140 px it has.
import assert from "node:assert/strict";
import { test } from "node:test";
import { writeDelay } from "../src/throttle.ts";
import { SMALL_WIDTHS } from "../src/tables.ts";
import { widthIn } from "../src/text.ts";
import { HELP } from "../src/views.ts";

const ROOM = 140;
/** What stands at the right of a roll's second help line, at its widest. */
const AGE_ROOM = widthIn(SMALL_WIDTHS, "11 BACK") + 6;

const screens = { picker: HELP.picker, newer: HELP.roll(false), older: HELP.roll(true) };

test("every help line is in the shared format and names Start, OK, the wheel and Back", () => {
  for (const [name, lines] of Object.entries(screens)) {
    for (const line of lines) assert.match(line, /^[A-Z]+: [A-Z ]+?( {3}[A-Z]+: [A-Z ]+?)*$/, `${name}: ${line}`);
    const all = lines.join("   ");
    for (const control of ["START:", "OK:", "TURN:", "BACK:"]) assert.ok(all.includes(control), `${name} names ${control}`);
    assert.ok(lines[0].startsWith("START:"), `${name}: Start comes first`);
  }
});

test("every help line fits, with room for the place in the history beside a roll's second line", () => {
  for (const [name, lines] of Object.entries(screens)) {
    assert.ok(widthIn(SMALL_WIDTHS, lines[0]) <= ROOM, `${name} line 1`);
    const room = name === "picker" ? ROOM : ROOM - AGE_ROOM;
    assert.ok(widthIn(SMALL_WIDTHS, lines[1]) <= room, `${name} line 2`);
  }
});

test("the first change is saved at once, then at most one write every gap", () => {
  assert.equal(writeDelay(1000, null, 2000), 0);
  assert.equal(writeDelay(1500, 1000, 2000), 1500);
  assert.equal(writeDelay(3000, 1000, 2000), 0);
  assert.equal(writeDelay(9000, 1000, 2000), 0);
});
