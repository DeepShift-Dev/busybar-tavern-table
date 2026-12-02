// Measuring and fitting text for the BUSY Bar's bitmap fonts. The bar neither wraps nor shortens text, so the app
// does it here, with each font's own letter widths (made into tables.ts by tools/make_tables.py). Pure functions:
// tests/rules.test.ts checks them off the bar.

/**
 * How wide a line is in pixels, in a font given as its width table: one digit-like character per letter from
 * code 32 to 126, the width plus 48. The empty column after the last letter is not counted.
 */
export function widthIn(widths: string, value: string): number {
  let sum = 0;
  for (let i = 0; i < value.length; i += 1) {
    const at = value.charCodeAt(i) - 32;
    sum += at >= 0 && at < widths.length ? widths.charCodeAt(at) - 48 : UNKNOWN_WIDTH;
  }
  return Math.max(0, sum - 1);
}

/** What a letter outside printable ASCII is taken to measure: the bar draws such letters as a box. */
const UNKNOWN_WIDTH = 4;

/** The words broken into lines no wider than `room`. A single word wider than the room keeps a line of its own. */
export function wrap(value: string, widths: string, room: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of value.split(" ")) {
    const longer = line === "" ? word : `${line} ${word}`;
    if (line !== "" && widthIn(widths, longer) > room) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

/**
 * The text as it is when it fits `room`; else cut short, ending in "...". One pass over the letters: the bar's engine
 * is slow on loops, and measuring the line again for every letter cut took a fifth of a second for a screen.
 */
export function fit(value: string, widths: string, room: number): string {
  if (widthIn(widths, value) <= room) return value;
  const dots = widthIn(widths, "...") + 1;
  let sum = 0;
  let keep = 1;
  for (let i = 0; i < value.length; i += 1) {
    const at = value.charCodeAt(i) - 32;
    sum += at >= 0 && at < widths.length ? widths.charCodeAt(at) - 48 : UNKNOWN_WIDTH;
    // The letters so far, then "...", fit: sum counts each letter's column after it, and "..." ends without one.
    if (sum + dots - 1 > room) break;
    keep = i + 1;
  }
  let cut = value.slice(0, keep).trimEnd();
  // A trailing space let a letter more in than fits once trimmed off; never mind: trimming only narrows the line.
  if (cut === "") cut = value.slice(0, 1);
  return `${cut}...`;
}

/** Lines cut to at most `rows`; when some had to go, the last one kept ends in "..." to say so. */
export function clip(lines: readonly string[], rows: number, widths: string, room: number): string[] {
  if (lines.length <= rows) return lines.slice();
  const kept = lines.slice(0, rows);
  kept[rows - 1] = fit(`${kept[rows - 1]}...`, widths, room);
  return kept;
}
