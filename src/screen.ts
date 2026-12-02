// The app's one way to the displays. It keeps a single request in flight, sends only the elements that changed,
// and takes away the ones a new frame no longer has.
//
// A screen changes in one draw request: the new and changed elements, and every element the new frame no longer has,
// drawn again far off the display under its own id (OFF_X). The bar applies a request whole, so old and new never
// show together and the display is never empty. Those elements are then cleared, which shows nothing; should the bar
// refuse that clear, they simply stay off the display. A frame larger than one request (MAX_ELEMENTS) sends the
// elements going away first, so the old screen goes at once and the new one completes a request later.
//
// The bar may refuse a draw: firmware 1.5.1 answers 409 while a BUSY or custom timer has the display. A refused frame
// is sent again, whole and from a clean display, every few seconds until the bar takes it, so the app comes back by
// itself when the timer ends; only the first refusal of a run is reported.
import type { DisplayClearParams, DisplayDrawParams } from "@busy-app/busy-lib";
import { createTimer } from "./timer.ts";

export type Element = NonNullable<DisplayDrawParams["elements"]>[number];

/** How a frame goes out. */
export interface ShowOptions {
  /** Blink the status lights in this color (#RRGGBBAA) as the frame goes out. */
  readonly led?: string;
}

/** The drawing priority the BUSY app template uses. */
const PRIORITY = 50;
/** How long to wait before a refused frame is sent again. */
const RETRY_MS = 3000;
/** Where an element the new frame no longer has is drawn, until it is cleared: far off both displays. */
export const OFF_X = -1000;
/** At most this many elements in one draw request: big requests run a 128 KiB app out of memory. */
export const MAX_ELEMENTS = 20;

/** The two calls the screen makes to the bar (`device` from shared/device.ts, or a stand-in in a test). */
export interface Bar {
  DisplayDraw(params: DisplayDrawParams): Promise<unknown>;
  DisplayClear(params: DisplayClearParams): Promise<unknown>;
}

export interface Screen {
  /**
   * Shows this frame. A frame may be given as a function that makes it: it is called only when the frame can go out,
   * so while a request is on its way, changes asked for (a turn of the wheel at every click) cost nothing, and only
   * the newest frame is ever made and sent.
   */
  show(frame: Element[] | (() => Element[]), options?: ShowOptions): void;
  /** Forgets what is on the displays: the next frame clears them and is sent whole. */
  reset(): void;
  /** Stops sending. */
  close(): void;
}

export function createScreen(app: string, bar: Bar, report: (err: unknown) => void, retryMs = RETRY_MS): Screen {
  /** What the displays show, as far as the app knows: element id to the JSON last sent. */
  let shown = new Map<string, string>();
  /** The element objects last sent, by id: an element sent again as the very same object is not turned into JSON again. */
  let shownObjects = new Map<string, Element>();
  let wanted: Element[] | (() => Element[]) | null = null;
  let busy = false;
  let closed = false;
  let clearFirst = false;
  let blink: string | undefined;
  /** True from a refused frame until a frame gets through. */
  let refused = false;
  const retry = createTimer();

  const draw = (elements: Element[], led?: string): Promise<unknown> =>
    bar.DisplayDraw(
      led === undefined
        ? { application_name: app, priority: PRIORITY, elements }
        : { application_name: app, priority: PRIORITY, led_notification_color: led, elements },
    );

  async function send(frame: Element[]): Promise<void> {
    if (clearFirst) {
      // Only after a refusal or a short Back, when the app cannot know what the displays show.
      clearFirst = false;
      shown = new Map();
      shownObjects = new Map();
      await bar.DisplayClear({ application_name: app });
    }
    const next = new Map<string, string>();
    const nextObjects = new Map<string, Element>();
    const changed: Element[] = [];
    for (const element of frame) {
      // The same element object as last time (the back display's frames are kept, views.ts) needs no new JSON.
      const known = shownObjects.get(element.id) === element ? shown.get(element.id) : undefined;
      const json = known ?? JSON.stringify(element);
      nextObjects.set(element.id, element);
      next.set(element.id, json);
      if (shown.get(element.id) !== json) changed.push(element);
    }
    const gone: string[] = [];
    const away: Element[] = [];
    shown.forEach((json, id) => {
      if (next.has(id)) return;
      gone.push(id);
      // The element as last drawn, moved off: the same type, since the bar refuses a change of type under one id.
      away.push({ ...(JSON.parse(json) as Element), x: OFF_X });
    });
    const out = [...away, ...changed];
    let led = blink;
    blink = undefined;
    // The blink rides on a draw: send one even when nothing changed.
    if (led !== undefined && out.length === 0 && frame.length > 0) out.push(frame[0]);
    for (let at = 0; at < out.length; at += MAX_ELEMENTS) {
      await draw(out.slice(at, at + MAX_ELEMENTS), led);
      led = undefined;
    }
    shown = next;
    shownObjects = nextObjects;
    if (gone.length > 0) {
      try {
        await bar.DisplayClear({ application_name: app, element_ids: gone });
      } catch {
        // Not cleared: they are off the display, which is all that matters. A later frame that wants one of these
        // ids again draws it in its place; one it never wants again stays out of sight.
      }
    }
  }

  async function pump(): Promise<void> {
    if (busy) return;
    busy = true;
    while (wanted !== null && !closed) {
      const asked = wanted;
      wanted = null;
      const frame = typeof asked === "function" ? asked() : asked;
      try {
        await send(frame);
        refused = false;
      } catch (err) {
        // The displays are in an unknown state now: start clean, and send the newest frame again a little later.
        clearFirst = true;
        if (!refused) report(err);
        refused = true;
        if (wanted === null) wanted = frame;
        retry.start(retryMs, () => void pump());
        break;
      }
    }
    busy = false;
  }

  return {
    show(frame: Element[] | (() => Element[]), options: ShowOptions = {}): void {
      if (options.led !== undefined) blink = options.led;
      wanted = frame;
      void pump();
    },
    reset(): void {
      clearFirst = true;
    },
    close(): void {
      closed = true;
      retry.cancel();
    },
  };
}
