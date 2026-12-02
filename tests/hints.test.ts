// The first launch's hint cards (src/hints.ts): a control moves on one card, a turn too soon after a card counts for
// nothing, and Back puts them away. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { HINT_CARDS, TURN_GUARD_MS, createHints } from "../src/hints.ts";

function setUp() {
  const clock = { now: 1000 };
  const seen = { changes: 0, done: 0 };
  const hints = createHints(
    () => (seen.changes += 1),
    () => (seen.done += 1),
    () => clock.now,
  );
  return { clock, seen, hints };
}

test("each press moves on one card, and the last press ends them once", () => {
  const { seen, hints } = setUp();
  hints.start();
  assert.equal(hints.card, HINT_CARDS[0]);
  for (let i = 1; i < HINT_CARDS.length; i += 1) {
    hints.step(false);
    assert.equal(hints.card, HINT_CARDS[i]);
  }
  hints.step(false);
  assert.equal(hints.card, null);
  hints.step(false);
  assert.equal(seen.done, 1);
});

test("a wheel turn just after a card comes up counts for nothing; a later one moves on", () => {
  const { clock, hints } = setUp();
  hints.start();
  clock.now += TURN_GUARD_MS - 1;
  hints.step(true);
  assert.equal(hints.card, HINT_CARDS[0]);
  clock.now += 1;
  hints.step(true);
  assert.equal(hints.card, HINT_CARDS[1]);
  // The rest of the same turn: the guard starts again from the new card.
  clock.now += 65;
  hints.step(true);
  assert.equal(hints.card, HINT_CARDS[1]);
  // A button press is never held back.
  hints.step(false);
  assert.equal(hints.card, HINT_CARDS[2]);
  hints.end();
});

test("Back puts the cards away and redraws", () => {
  const { seen, hints } = setUp();
  hints.start();
  const before = seen.changes;
  hints.end();
  assert.equal(hints.card, null);
  assert.equal(seen.done, 1);
  assert.equal(seen.changes, before + 1);
  hints.end();
  assert.equal(seen.done, 1);
});

test("every card's two lines fit beside the button picture: at most 56 px each in small (x 15 to x 70)", async () => {
  const { HINT_CARDS } = await import("../src/hints.ts");
  const { SMALL_WIDTHS } = await import("../src/tables.ts");
  const { widthIn } = await import("../src/text.ts");
  for (const card of HINT_CARDS) {
    for (const line of [card.control, card.effect]) assert.ok(widthIn(SMALL_WIDTHS, line) <= 56, `${line}: ${widthIn(SMALL_WIDTHS, line)} px`);
  }
});
