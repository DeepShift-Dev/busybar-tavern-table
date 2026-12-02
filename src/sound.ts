// The app's sounds, made by tools/make_sounds.py.
import { device } from "@shared/device";
import { SOUND_MS } from "./soundLengths.ts";

/**
 * roll: dice rattle in a cup, tumble and land with a chime. quill: a scratch and a tick, as the rest of a roll is
 * rolled again. edge: a soft low knock, for a wheel turn that cannot go further. intro: the door, footsteps, a seat taken
 * and the tankards' clink, with the intro animation.
 */
export type Sound = "roll" | "quill" | "edge" | "intro";

/** A sound this close to its end is left to end: a stop that comes too late is refused. */
const NEARLY_OVER_MS = 80;

export interface Player {
  play(sound: Sound): void;
  /** Stops the sound, if one is still playing. */
  stop(): void;
}

export function createPlayer(app: string, enabled: () => boolean, report: (err: unknown) => void): Player {
  /** When the sound that plays now ends, in ms since 1970. */
  let until = 0;
  return {
    play(sound: Sound): void {
      if (!enabled()) return;
      until = Date.now() + SOUND_MS[sound];
      void device.AudioPlay({ application_name: app, path: `sounds/${sound}.snd` }).catch(report);
    },
    stop(): void {
      // The BUSY Bar refuses a stop when no sound plays: ask only while one does.
      if (Date.now() >= until - NEARLY_OVER_MS) return;
      until = 0;
      void device.AudioStop().catch(() => undefined);
    },
  };
}
