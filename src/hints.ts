// The first launch's hint: four short cards, each a picture of one button (src/buttons.ts), its name as the bar labels it, and
// what it does. They follow each other by themselves, and a control moves on to the next card at once (and does
// nothing else, so no card is skipped by accident); the last card ends them. Back puts them away.
import type { Button } from "./buttons.ts";
import { createTimer } from "./timer.ts";

export interface HintCard {
  /** The button the card pictures (src/buttons.ts). */
  readonly button: Button;
  readonly control: string;
  readonly effect: string;
}

export const HINT_CARDS: readonly HintCard[] = [
  { button: "turn", control: "Turn wheel", effect: "pick a table" },
  { button: "start", control: "Press Start", effect: "roll it" },
  { button: "ok", control: "Press OK", effect: "keep top line" },
  { button: "turn", control: "Turn on a roll", effect: "step back" },
];

/** How long each card stays when no control moves it on. */
export const CARD_MS = 2800;
/**
 * A wheel turn this soon after a card came up does not move it on: one turn of the wheel sends several steps, and
 * the rest of a turn that moved on one card must not skip the next.
 */
export const TURN_GUARD_MS = 600;

export interface Hints {
  /** The card showing, or null when none is. */
  readonly card: HintCard | null;
  /** Shows the cards from the first. */
  start(): void;
  /** A control used while a card shows: the next card, or the end after the last. A turn too soon counts for nothing. */
  step(turn: boolean): void;
  /** Puts them away; `onDone` runs once, the first time they end. */
  end(): void;
}

/** `onChange` runs whenever another card (or none) should be drawn; `onDone` when the cards have ended. */
export function createHints(onChange: () => void, onDone: () => void, now: () => number = Date.now): Hints {
  const timer = createTimer();
  let at = -1;
  let shownAt = 0;
  const end = (): void => {
    if (at < 0) return;
    at = -1;
    timer.cancel();
    onDone();
  };
  const next = (): void => {
    if (at + 1 < HINT_CARDS.length) {
      at += 1;
      shownAt = now();
      timer.start(CARD_MS, next);
    } else {
      end();
    }
    onChange();
  };
  return {
    get card() {
      return at >= 0 ? HINT_CARDS[at] : null;
    },
    start() {
      at = -1;
      next();
    },
    step(turn) {
      if (at < 0) return;
      if (turn && now() - shownAt < TURN_GUARD_MS) return;
      next();
    },
    end() {
      if (at < 0) return;
      end();
      onChange();
    },
  };
}
