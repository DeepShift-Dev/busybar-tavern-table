// The screen helper against a stand-in bar, above all one that refuses draws and clears with 409, as firmware 1.5.1
// does while a BUSY or custom timer has the display.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_ELEMENTS, OFF_X, createScreen, type Bar, type Element } from "../src/screen.ts";

const APP = "test.app";
const RETRY_MS = 15;

/** A bar that records what it was asked, and refuses everything while `refusing` is true. */
function fakeBar() {
  const calls: string[] = [];
  /** Every draw request's elements, in order. */
  const requests: Element[][] = [];
  const drawn = new Map<string, Element>();
  const state = { refusing: false };
  const bar: Bar = {
    async DisplayDraw(params) {
      if (state.refusing) throw new Error("Not drawn due to low priority");
      for (const e of params.elements ?? []) drawn.set(e.id, e);
      requests.push(params.elements ?? []);
      calls.push(`draw ${(params.elements ?? []).map((e) => e.id).join(",")}`);
    },
    async DisplayClear(params) {
      if (state.refusing) throw new Error("not cleared due to low priority");
      if (params.element_ids === undefined) drawn.clear();
      else for (const id of params.element_ids) drawn.delete(id);
      calls.push(params.element_ids === undefined ? "clear all" : `clear ${params.element_ids.join(",")}`);
    },
  };
  return { bar, calls, requests, drawn, state };
}

const text = (id: string, value: string): Element => ({ id, type: "text", text: value, font: "small", color: "#FFFFFFFF", x: 1, y: -1, align: "top_left" });
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

test("only changed elements are sent; gone ones move off the display in the same request, then are cleared", async () => {
  const { bar, calls, requests } = fakeBar();
  const screen = createScreen(APP, bar, () => assert.fail("nothing should fail"), RETRY_MS);
  screen.show([text("a", "one"), text("b", "two")]);
  await wait(5);
  screen.show([text("a", "one"), text("c", "three")]);
  await wait(5);
  // No clear before the swap: the old screen and the new one are never on the display together, nor is it ever empty.
  assert.deepEqual(calls, ["draw a,b", "draw b,c", "clear b"]);
  const swap = requests[1];
  assert.equal(swap[0].x, OFF_X, "the gone element is drawn off the display, as it was in every other way");
  assert.equal(swap[0].type === "text" && swap[0].text, "two");
  assert.equal(swap[1].x, 1, "the new element at its own place");
  screen.close();
});

test("a frame too big for one request sends the elements going away first", async () => {
  const { bar, requests } = fakeBar();
  const screen = createScreen(APP, bar, () => assert.fail("nothing should fail"), RETRY_MS);
  const many = (prefix: string, n: number): Element[] => Array.from({ length: n }, (_, i) => text(`${prefix}${i}`, `${prefix} ${i}`));
  screen.show(many("old", 15));
  await wait(5);
  screen.show(many("new", 15));
  await wait(5);
  const swap = requests.slice(1);
  assert.equal(swap.length, 2);
  assert.ok(swap.every((r) => r.length <= MAX_ELEMENTS));
  assert.ok(swap[0].slice(0, 15).every((e) => e.x === OFF_X), "every old element leaves in the first request");
  screen.close();
});

test("the blink rides on the swap's first request", async () => {
  const { bar } = fakeBar();
  const leds: (string | undefined)[] = [];
  const draw = bar.DisplayDraw.bind(bar);
  bar.DisplayDraw = (params) => {
    leds.push(params.led_notification_color);
    return draw(params);
  };
  const screen = createScreen(APP, bar, () => assert.fail("nothing should fail"), RETRY_MS);
  screen.show([text("a", "one")]);
  await wait(5);
  screen.show([text("a", "one")], { led: "#FF0000FF" });
  await wait(5);
  assert.deepEqual(leds, [undefined, "#FF0000FF"], "a blink is sent even when nothing changed");
  screen.close();
});

test("a refused clear is caught, reported once, and the frame comes back whole when the bar takes it again", async () => {
  const { bar, calls, drawn, state } = fakeBar();
  const reports: unknown[] = [];
  const screen = createScreen(APP, bar, (err) => reports.push(err), RETRY_MS);
  screen.show([text("a", "one"), text("b", "two")]);
  await wait(5);
  state.refusing = true;
  screen.show([text("a", "three")]);
  await wait(RETRY_MS * 4);
  assert.equal(reports.length, 1, "only the first refusal of a run is reported");
  assert.match(String(reports[0]), /low priority/);
  state.refusing = false;
  await wait(RETRY_MS * 3);
  assert.deepEqual(calls.slice(-2), ["clear all", "draw a"]);
  assert.deepEqual([...drawn.keys()], ["a"]);
  assert.equal(drawn.get("a")?.type === "text" && drawn.get("a")?.text, "three");
  screen.close();
});

test("a refused swap leaves nothing half-drawn once the bar takes frames again", async () => {
  const { bar, drawn, state } = fakeBar();
  const screen = createScreen(APP, bar, () => undefined, RETRY_MS);
  screen.show([text("a", "one"), text("b", "two")]);
  await wait(5);
  state.refusing = true;
  screen.show([text("roll", "die")]);
  await wait(RETRY_MS * 2);
  state.refusing = false;
  await wait(RETRY_MS * 3);
  assert.deepEqual([...drawn.keys()], ["roll"]);
  screen.close();
});

test("the newest frame wins over a refused one", async () => {
  const { bar, drawn, state } = fakeBar();
  const screen = createScreen(APP, bar, () => undefined, RETRY_MS);
  state.refusing = true;
  screen.show([text("a", "old")]);
  await wait(5);
  screen.show([text("a", "new")]);
  state.refusing = false;
  await wait(RETRY_MS * 3);
  const a = drawn.get("a");
  assert.equal(a?.type === "text" && a.text, "new");
  screen.close();
});

test("close stops the retries", async () => {
  const { bar, calls, state } = fakeBar();
  const screen = createScreen(APP, bar, () => undefined, RETRY_MS);
  state.refusing = true;
  screen.show([text("a", "one")]);
  await wait(5);
  screen.close();
  state.refusing = false;
  await wait(RETRY_MS * 3);
  assert.deepEqual(calls, []);
});

test("frames asked for while a request is on its way are made once, the newest, when it can go out", async () => {
  const { bar, requests } = fakeBar();
  const slow = bar.DisplayDraw.bind(bar);
  bar.DisplayDraw = async (params) => {
    await wait(20);
    return slow(params);
  };
  const screen = createScreen(APP, bar, () => assert.fail("nothing should fail"), RETRY_MS);
  let place = 0;
  let made = 0;
  const frame = (): Element[] => {
    made += 1;
    return [text("t0", `table ${place}`)];
  };
  screen.show(frame);
  // Ten clicks of the wheel while the first frame is on its way: each moves the place, none makes a frame.
  for (let i = 0; i < 10; i += 1) {
    place += 1;
    screen.show(frame);
  }
  assert.equal(made, 1);
  await wait(80);
  assert.equal(made, 2, "one more frame, for the newest place");
  const last = requests[requests.length - 1][0];
  assert.equal(last.type === "text" && last.text, "table 10");
  screen.close();
});
