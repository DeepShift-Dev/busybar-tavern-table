// When to write a change to flash. An app closed from outside (another app started, the mode selector) gets no
// last word, so a change is written at once; every write rewrites the bar's flash, so while changes go on, the
// writes come at most one per gap. Pure, so the rule can be tested away from the bar.

/** How long to wait before writing, given when the last write was (null: none yet). Zero: write now. */
export function writeDelay(now: number, lastWrite: number | null, gap: number): number {
  if (lastWrite === null) return 0;
  return Math.max(0, lastWrite + gap - now);
}
