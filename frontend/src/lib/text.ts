/* Small text helpers shared across the stats strip, cards, and lightbox —
 * ported from app.js so every surface words things the same way. */

/** First-letter capitalisation ("heart piece" -> "Heart piece"). */
export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "1 heart container" / "3 heart containers". */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** Whole-number percentage. */
export function pct(count: number, total: number): number {
  return Math.round((count / total) * 100);
}

/* Pure description of progress: full heart containers plus leftover pieces.
 * Twilight Princess needs 5 pieces per container; most games need 4. Games
 * with no container math (piecesPerContainer null, e.g. the Upgrades list)
 * get a simple "X of Y collected" note instead. */
export function containerNote(count: number, total: number, per: number | null): string {
  if (!per) {
    if (count === 0) return 'Nothing collected yet — get going!';
    if (count === total) return `${pct(count, total)}% done`;
    return `${count} of ${total} collected — ${pct(count, total)}% done.`;
  }

  const containers = Math.floor(count / per);
  const leftover = count % per;

  if (count === 0) {
    return 'Nothing collected yet — get going!';
  }
  if (count < total) {
    return (
      `${count} of ${total} collected — ` +
      (containers > 0 ? `${plural(containers, 'full heart container')} and ` : '') +
      `${leftover} of ${per} pieces towards the next one.`
    );
  }
  if (leftover === 0) {
    return `All ${total} collected — that's ${plural(containers, 'extra heart container')}.`;
  }
  return `All ${total} collected — that's ${containers} heart containers plus ${plural(leftover, 'spare piece')}.`;
}

/* Accessible label for the quick-toggle heart button on a card. */
export function heartLabel(itemLabel: string, pieceId: number, location: string, isCollected: boolean): string {
  return (
    `${cap(itemLabel)} ${pieceId} (${location}): ` +
    (isCollected
      ? 'collected — activate to mark as not collected'
      : 'not collected — activate to mark as collected')
  );
}