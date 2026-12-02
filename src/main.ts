// Tavern Table: a game master's improv generator. The bar stands on the table, front display toward the players.
//
//   Opening      the intro plays (any control skips it; the Intro setting turns it off), then the first launch's tips
//   The tables   wheel: pick a table                      Start (or OK): roll it
//                Back: leave
//   A roll       Start: roll this table again             OK: keep the top line, roll the rest again
//                wheel: step back through earlier rolls   Back: to the tables
//
// This file wires the parts together: rolling (roller.ts) on the tables (tables.ts, made from TABLES.md), what
// a control means (input.ts), the two displays (views.ts through screen.ts), the hint cards (hints.ts), sounds
// (sound.ts), settings (config.ts) and what is kept between launches (store.ts). Every timer is a createTimer().
import { device } from "@shared/device";
import manifest from "./appmeta/manifest.json";
import { DEFAULTS, loadConfig, sameConfig, type Config } from "./config.ts";
import { createHints } from "./hints.ts";
import { decode, type Mode } from "./input.ts";
import { createDice, createRoller, type Roll } from "./roller.ts";
import { createScreen, type Element, type ShowOptions } from "./screen.ts";
import { createPlayer } from "./sound.ts";
import { KEPT_ROLLS, hintSeen, loadState, markHintSeen, saveState } from "./store.ts";
import { TABLES } from "./tables.ts";
import { writeDelay } from "./throttle.ts";
import { createTimer } from "./timer.ts";
import { darkFront, hintFront, introFront, pickerBack, pickerFront, rollBack, rollFront, rollingFront, wipeFront } from "./views.ts";

const APP = manifest.id;

/** How long the intro plays, its title included: 186 frames at 25 a second (tools/make_art.py), the last one clear. */
const INTRO_MS = 7440;
/** How long the app waits for its settings at launch before it opens with the defaults. */
const SETTINGS_WAIT_MS = 1500;

/** How long the roll animation has the display: the die tumbles, lands, and shows the table's emblem. */
const ROLL_MS = 1120;
/** How long the wipe crosses the second line when the rest of a roll is rolled again. */
const WIPE_MS = 400;
/** How long "No older rolls" or "No newer rolls" stands in for the second line. */
const EDGE_NOTE_MS = 1200;
/**
 * While the wheel turns in the tables, the icon stands still (one small picture, quick to draw); it comes to life this
 * long after the last click. Opening a table's animation at every click made fast turns lag behind the wheel.
 */
const REST_MS = 300;
/** How often the settings are read again, so a change made in the web page shows within 5 s. */
const SETTINGS_EVERY_MS = 4000;
/**
 * A change is saved at once, since an app closed from outside gets no last word; while rolls go on, at most one
 * write in this long, since every write wears the flash.
 */
const SAVE_GAP_MS = 2000;

/** While a roll is shown: nothing moving, the die rolling, or the wipe crossing the second line. */
type Motion = "still" | "rolling" | "wiping";

/** At launch: reading the settings (a dark display), the intro, then the app itself. */
type Opening = "waiting" | "intro" | "open";

function main(): void {
  const report = (err: unknown): void => console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

  const screen = createScreen(APP, device, report);
  let config: Config = DEFAULTS;
  const player = createPlayer(APP, () => config.sounds, report);
  const dice = createDice();
  const roller = createRoller(dice, () => config.tone);
  const saved = loadState();

  let opening: Opening = "waiting";
  let mode: Mode = "picker";
  let motion: Motion = "still";
  let place = saved.place;
  /** Which roll is shown, by how many rolls ago it was made: 0 is the newest. */
  let age = 0;
  /** Counts the animations and rolls shown, so each gets a new element id and starts from its beginning. */
  let serial = 0;
  /** True while the wheel turns in the tables: the icon stands still until it rests. */
  let turning = false;
  /** What stands in for the second line for a moment, when the wheel turns past the end of the history. */
  let edgeNote: string | null = null;
  /** True when something changed that is not saved yet. */
  let unsaved = false;
  let ready = false;
  let stopped = false;
  /** When the state was last written, in ms since 1970; null before the first write. */
  let lastWrite: number | null = null;
  /** Whether a control was used yet: tips that "Show tips: Always" asks for start only on an untouched app. */
  let used = false;

  const motionTimer = createTimer();
  const settingsTimer = createTimer();
  const saveTimer = createTimer();
  const edgeTimer = createTimer();
  const restTimer = createTimer();
  const openTimer = createTimer();

  // ---------------------------------------------------------------- saving

  const saveNow = (): void => {
    saveTimer.cancel();
    if (!unsaved) return;
    unsaved = false;
    lastWrite = Date.now();
    try {
      saved.place = place;
      saveState(saved);
    } catch (err) {
      report(err);
    }
  };

  const saveSoon = (): void => {
    unsaved = true;
    const wait = writeDelay(Date.now(), lastWrite, SAVE_GAP_MS);
    if (wait === 0) saveNow();
    else if (!saveTimer.pending) saveTimer.start(wait, saveNow);
  };

  // ---------------------------------------------------------------- drawing

  const shown = (): Roll | null => saved.rolls[age] ?? null;

  /** The frame for the state as it is now: made only when the screen can send it (screen.ts). */
  const frame = (): Element[] => {
    const current = shown();
    const card = hints.card;
    let front: Element[];
    if (opening === "waiting") front = darkFront();
    else if (opening === "intro") front = introFront();
    else if (card !== null) front = hintFront(card);
    else if (mode === "result" && current !== null) {
      if (motion === "rolling") front = rollingFront(current.t, serial);
      else if (motion === "wiping") front = wipeFront(current, serial);
      else front = rollFront(current, config.scroll, serial, edgeNote);
    } else front = pickerFront(place, turning);
    const behind = mode === "result" && current !== null ? rollBack(current, age, saved.rolls.length) : pickerBack(saved.rolls);
    return [...front, ...behind];
  };

  const draw = (options?: ShowOptions): void => {
    if (!ready || stopped) return;
    screen.show(frame, options);
  };

  const hints = createHints(draw, () => {
    try {
      markHintSeen();
    } catch (err) {
      report(err);
    }
  });

  // ---------------------------------------------------------------- the controls' jobs

  /** Puts a new roll first in the list, and keeps the list short. */
  const keep = (roll: Roll): void => {
    saved.rolls = [roll, ...saved.rolls].slice(0, KEPT_ROLLS);
    age = 0;
    mode = "result";
    serial += 1;
    saveSoon();
  };

  /** A whole new roll on a table: the die tumbles, then the roll shows and the lights blink once. */
  const rollTable = (table: number): void => {
    place = table;
    keep(roller.roll(table));
    motion = "rolling";
    player.play("roll");
    // The die has the front display to itself: what was there leaves in the same request (screen.ts).
    draw();
    motionTimer.start(ROLL_MS, () => {
      motion = "still";
      serial += 1;
      draw({ led: config.lights ? TABLES[table].color : undefined });
    });
  };

  /** OK on a roll: the same top line, everything else rolled again. */
  const rollRest = (from: Roll): void => {
    keep(roller.rest(from));
    motion = "wiping";
    player.play("quill");
    draw();
    motionTimer.start(WIPE_MS, () => {
      motion = "still";
      serial += 1;
      draw();
    });
  };

  /** Wheel on a roll: an older roll (counterclockwise) or a newer one; a blip and a short note where the list ends. */
  const stepHistory = (delta: number): void => {
    const next = age + (delta > 0 ? -1 : 1);
    if (next < 0 || next >= saved.rolls.length) {
      player.play("edge");
      edgeNote = next < 0 ? "No newer rolls" : "No older rolls";
      serial += 1;
      draw();
      edgeTimer.start(EDGE_NOTE_MS, () => {
        edgeNote = null;
        serial += 1;
        draw();
      });
      return;
    }
    age = next;
    serial += 1;
    draw();
  };

  /** Wheel in the tables: the next or the previous of the tables the settings show, round and round. */
  const stepTable = (delta: number): void => {
    place = nextShown(place, delta > 0 ? 1 : -1);
    saveSoon();
    turning = true;
    draw();
    restTimer.start(REST_MS, () => {
      turning = false;
      draw();
    });
  };

  /** The next shown table from `from`, going `way` (1 or -1); `from` itself is not counted unless way is 0. */
  const nextShown = (from: number, way: 0 | 1 | -1): number => {
    const shownSet = config.tables;
    for (let i = way === 0 ? 0 : 1; i <= TABLES.length; i += 1) {
      const at = (from + (way === 0 ? i : way * i) + TABLES.length * TABLES.length) % TABLES.length;
      if (shownSet.includes(at)) return at;
    }
    return from;
  };

  /** New settings: take them, and leave a table they hid. */
  const takeConfig = (loaded: Config): void => {
    config = loaded;
    serial += 1;
    if (!config.tables.includes(place)) {
      place = nextShown(place, 0);
      saveSoon();
    }
    if (motion === "still") draw();
  };

  /** Back on a roll: the tables, on the table of the roll that was showing. */
  const toPicker = (): void => {
    motionTimer.cancel();
    const current = shown();
    if (current !== null && current.t !== place && config.tables.includes(current.t)) {
      place = current.t;
      saveSoon();
    }
    motion = "still";
    mode = "picker";
    age = 0;
    draw();
  };

  const leave = (): void => {
    stopped = true;
    for (const timer of [motionTimer, settingsTimer, edgeTimer, restTimer, openTimer]) timer.cancel();
    hints.end();
    player.stop();
    screen.close();
    if (saved.place !== place) unsaved = true;
    saveNow();
    // Not from inside the handler: with nothing else left, the unbind ends the app while this still runs.
    setTimeout(unbind, 0);
  };

  // ---------------------------------------------------------------- settings

  const watchSettings = (): void => {
    settingsTimer.start(SETTINGS_EVERY_MS, () => {
      void loadConfig()
        .then((loaded) => {
          if (stopped || loaded === null || sameConfig(config, loaded)) return;
          takeConfig(loaded);
        })
        .catch(report)
        // Read again whatever happened this time: one failed read must not end the watching.
        .then(() => {
          if (!stopped) watchSettings();
        });
    });
  };

  // ---------------------------------------------------------------- input

  const unbind = listen("input", (event) => {
    if (stopped || !ready) return;
    dice.stir(Date.now());
    const intent = decode(event, mode);
    if (intent === null) return;
    // Firmware 1.3.1 clears the app's elements on a short Back: start from a clean display.
    if (event.key === "back" && event.action === "short") screen.reset();
    // Any control skips the intro, and does nothing else (nor counts as a use, for "Show tips: Always").
    if (opening !== "open") {
      if (opening === "intro") open();
      else draw();
      return;
    }
    used = true;
    // On the first launch's cards a control moves on one card and does nothing else, so none is skipped by
    // accident; Back puts them away.
    if (hints.card !== null) {
      if (intent.kind === "back") hints.end();
      else hints.step(intent.kind === "turn");
      return;
    }
    // A note at the end of the history goes with the next control.
    edgeTimer.cancel();
    edgeNote = null;
    // Any control cuts an animation short and goes on from the roll it was showing.
    if (motion !== "still") {
      motionTimer.cancel();
      motion = "still";
      serial += 1;
    }

    // A press ends a turn of the wheel at once: the roll or the leaving goes on from a resting picker.
    if (intent.kind !== "turn" && turning) {
      restTimer.cancel();
      turning = false;
    }
    if (mode === "picker") {
      if (intent.kind === "turn") stepTable(intent.delta);
      else if (intent.kind === "roll") rollTable(place);
      else if (intent.kind === "back") leave();
      return;
    }
    const current = shown();
    if (current === null) toPicker();
    else if (intent.kind === "turn") stepHistory(intent.delta);
    else if (intent.kind === "roll") rollTable(current.t);
    else if (intent.kind === "rest") rollRest(current);
    else toPicker();
  });

  // ---------------------------------------------------------------- start

  /** After the intro (or in place of it): the first launch's tips, or the tables. */
  const open = (): void => {
    if (opening === "open") return;
    opening = "open";
    openTimer.cancel();
    player.stop();
    serial += 1;
    // "Show tips: Always" starts the tips again at every launch, if nobody has pressed anything yet.
    if (!hintSeen() || (config.tipsAlways && !used)) hints.start();
    else draw();
  };

  /** The settings are in (or the bar did not answer in time): the intro, if it is on, then the app. */
  const begin = (loaded: Config | null): void => {
    if (stopped || opening !== "waiting") return;
    openTimer.cancel();
    if (loaded !== null && !sameConfig(config, loaded)) config = loaded;
    if (!config.tables.includes(place)) place = nextShown(place, 0);
    watchSettings();
    if (!config.intro) {
      open();
      return;
    }
    opening = "intro";
    player.play("intro");
    draw();
    openTimer.start(INTRO_MS, open);
  };

  // A dark display at once, so the bar never shows its own "Loading..."; the settings decide whether the intro plays.
  ready = true;
  draw();
  openTimer.start(SETTINGS_WAIT_MS, () => begin(null));
  void loadConfig()
    .catch(() => null)
    .then(begin)
    .catch(report);
}

main();
