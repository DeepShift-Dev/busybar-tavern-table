// What a control means on the screen that is showing. Pure, so the rules can be tested away from the bar.

/** Which screen is showing: the tables, or a roll. */
export type Mode = "picker" | "result";

/**
 * A control used. In the tables: turn picks a table, roll rolls it, back leaves. On a roll: turn steps through
 * earlier rolls, roll rolls the same table again (Start), rest keeps the top line and rolls the rest (OK), back
 * goes to the tables.
 */
export type Intent =
  | { readonly kind: "turn"; readonly delta: number }
  | { readonly kind: "roll" }
  | { readonly kind: "rest" }
  | { readonly kind: "back" };

/** The part of a BUSY Bar input event the app reads. */
export interface InputEvent {
  readonly key: "encoder" | "ok" | "start" | "back";
  readonly action: string;
  readonly delta?: number;
}

/**
 * A button sends press, then short or long, then release. Short and long both count as one use of the button, so
 * a game master who holds a button a moment too long still gets the roll; press and release count for nothing.
 */
export function decode(event: InputEvent, mode: Mode): Intent | null {
  if (event.key === "encoder") return { kind: "turn", delta: event.delta ?? 0 };
  if (event.action !== "short" && event.action !== "long") return null;
  if (event.key === "back") return { kind: "back" };
  // Start is the main action on both screens. OK rolls in the tables too, so nobody gets stuck there.
  if (event.key === "start" || mode === "picker") return { kind: "roll" };
  return { kind: "rest" };
}
