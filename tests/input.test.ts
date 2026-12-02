// What each control means on each screen (src/input.ts). Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { decode } from "../src/input.ts";

test("a button counts on a short or a long press, never on press or release", () => {
  for (const action of ["press", "release", "repeat"]) {
    assert.equal(decode({ key: "start", action }, "result"), null);
    assert.equal(decode({ key: "ok", action }, "picker"), null);
    assert.equal(decode({ key: "back", action }, "result"), null);
  }
  assert.deepEqual(decode({ key: "start", action: "long" }, "result"), { kind: "roll" });
});

test("in the tables, Start and OK both roll and the wheel picks a table", () => {
  assert.deepEqual(decode({ key: "start", action: "short" }, "picker"), { kind: "roll" });
  assert.deepEqual(decode({ key: "ok", action: "short" }, "picker"), { kind: "roll" });
  assert.deepEqual(decode({ key: "encoder", action: "clockwise", delta: 1 }, "picker"), { kind: "turn", delta: 1 });
  assert.deepEqual(decode({ key: "back", action: "short" }, "picker"), { kind: "back" });
});

test("on a roll, Start rolls the table again and OK keeps the top line", () => {
  assert.deepEqual(decode({ key: "start", action: "short" }, "result"), { kind: "roll" });
  assert.deepEqual(decode({ key: "ok", action: "short" }, "result"), { kind: "rest" });
  assert.deepEqual(decode({ key: "encoder", action: "counterclockwise", delta: -1 }, "result"), { kind: "turn", delta: -1 });
  assert.deepEqual(decode({ key: "back", action: "short" }, "result"), { kind: "back" });
});
