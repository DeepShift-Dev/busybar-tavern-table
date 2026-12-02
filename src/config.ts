// The app's settings: sounds, the status lights, the intro as the app opens, how fast a long second line scrolls, whether the first-launch
// tips show once or at every launch, the tone of what is rolled, and which tables the picker shows. Read when the app starts and again every few seconds, so a change made in the
// BUSY Bar's web page shows without a restart.
import { loadValues } from "@shared/settings";
import { ALL_TABLES, shownTables, tableSetting, type Tone } from "./content.ts";

export interface Config {
  readonly sounds: boolean;
  readonly lights: boolean;
  /** Whether the intro plays as the app opens. */
  readonly intro: boolean;
  /** How fast a long second line scrolls, in pixels a minute. */
  readonly scroll: number;
  /** True when the tips show at every launch ("Show tips: Always"), not only the first. */
  readonly tipsAlways: boolean;
  readonly tone: Tone;
  /** The tables shown in the picker, by place in TABLES; every one when the settings would leave none. */
  readonly tables: readonly number[];
}

const SPEEDS: Record<string, number> = { slow: 600, medium: 900, fast: 1300 };

export const DEFAULTS: Config = { sounds: true, lights: true, intro: true, scroll: SPEEDS.medium, tipsAlways: false, tone: "both", tables: ALL_TABLES };

/** The settings as saved; null when the BUSY Bar did not answer. */
export async function loadConfig(): Promise<Config | null> {
  const values = await loadValues();
  if (values === null) return null;
  const speed = typeof values.scroll === "string" ? SPEEDS[values.scroll] : undefined;
  return {
    sounds: values.sounds !== false,
    lights: values.lights !== false,
    intro: values.intro !== false,
    scroll: speed ?? DEFAULTS.scroll,
    tipsAlways: values.show_tips === "always",
    tone: values.tone === "light" || values.tone === "dark" ? values.tone : "both",
    tables: shownTables((key) => values[tableSetting(key)] !== false),
  };
}

export function sameConfig(a: Config, b: Config): boolean {
  return (
    a.sounds === b.sounds &&
    a.lights === b.lights &&
    a.intro === b.intro &&
    a.scroll === b.scroll &&
    a.tipsAlways === b.tipsAlways &&
    a.tone === b.tone &&
    a.tables.join() === b.tables.join()
  );
}
