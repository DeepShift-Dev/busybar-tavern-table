// What the settings choose about the content: the tone of the rolls and which tables the picker shows. Pure, so the
// rules can be tested away from the bar.
import { TABLES } from "./tables.ts";

/** Which entries a roll may use: Light leaves out the dark ones, Dark the light ones, Both uses all. */
export type Tone = "light" | "both" | "dark";

/** Every table, by place in TABLES. */
export const ALL_TABLES: readonly number[] = TABLES.map((_, i) => i);

/** The on/off setting of a table: `table_` and its key (table_char is the NPC table). */
export const tableSetting = (key: string): string => `table_${key}`;

/** The tables to show, from each table's on/off; all of them if every one is off, so the picker is never empty. */
export function shownTables(on: (key: string) => boolean): readonly number[] {
  const shown = ALL_TABLES.filter((i) => on(TABLES[i].key));
  return shown.length > 0 ? shown : ALL_TABLES;
}
