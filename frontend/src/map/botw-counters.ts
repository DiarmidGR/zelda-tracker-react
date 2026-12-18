/* Breath of the Wild's live header counters — the contract between the map
 * engine and the header's band.
 *
 * The header renders one counter box per entry in the BotW game's
 * `mapCounters` (src/data/games.ts); the map engine publishes each counter's
 * collected/total under the matching id (src/lib/map-progress.ts). This module
 * holds the ids and the marker-category -> counter mapping the engine uses to
 * decide which markers feed which counter. It is deliberately pure (no
 * leaflet, no DOM) so the mapping and its agreement with the header config can
 * be unit-tested without mounting a map.
 *
 * The nine counters and their source markers (verified against the shipped
 * JSON in public/botw/markers/):
 *  - korok       — every category in seeds.json (16 regions, 900 seeds)
 *  - shrine      — the "Shrine" category in pins.json (137 shrines)
 *  - sidequest   — the "Side Quest" category in wiki.json (89 quests)
 *  - shrinequest — the "Shrine Quest" category in wiki.json (42 quests)
 *  - memory      — the "Memory" category in pins.json (23 memories)
 *  - stone-talus — the "Stone Talus" category in pins.json (40 taluses)
 *  - hinox       — the "Hinox" category in pins.json (40 hinoxes)
 *  - lynel       — the "Lynel" category in pins.json (23 lynels)
 *  - molduga     — the "Molduga" category in pins.json (4 moldugas)
 * Category names are unique across the files, so the file plus the category
 * name pin each counter exactly. */
import type { Category } from './common/JSONSchema';

/** The counter ids, in the order the header shows them. These must match the
 * `id` of every entry in the BotW game's `mapCounters` (pinned by a test). */
export const BOTW_COUNTER_IDS = [
  'korok',
  'shrine',
  'sidequest',
  'shrinequest',
  'memory',
  'stone-talus',
  'hinox',
  'lynel',
  'molduga',
] as const;
export type BotWCounterId = (typeof BOTW_COUNTER_IDS)[number];

/** Which counter a marker category feeds, by the file it came from and the
 * category's name — or null when the category is not one of the tracked
 * counters (the map carries many more marker kinds than these). */
export function counterIdFor(
  file: string,
  categoryName: string
): BotWCounterId | null {
  if (file === 'seeds.json') return 'korok'; // every seed region counts
  if (file === 'pins.json') {
    if (categoryName === 'Shrine') return 'shrine';
    if (categoryName === 'Memory') return 'memory';
    if (categoryName === 'Stone Talus') return 'stone-talus';
    if (categoryName === 'Hinox') return 'hinox';
    if (categoryName === 'Lynel') return 'lynel';
    if (categoryName === 'Molduga') return 'molduga';
  }
  if (file === 'wiki.json') {
    if (categoryName === 'Side Quest') return 'sidequest';
    if (categoryName === 'Shrine Quest') return 'shrinequest';
  }
  return null;
}

/** The marker ids a file's tracked categories feed to each counter, per
 * counter — the same categories `counterIdFor` names, so the ids agree with
 * the markers the engine counts (and with the completion store's keys, which
 * are marker ids). Files whose categories feed no counter yield an empty map.
 * Deliberately pure (no fetch, no storage): the hover warm-up (preload.ts)
 * uses it to publish counter counts before the map opens, and a unit test
 * pins it against the mapping above. */
export function trackedMarkerIds(
  file: string,
  categories: readonly Category[]
): Map<BotWCounterId, string[]> {
  const byCounter = new Map<BotWCounterId, string[]>();
  for (const category of categories) {
    const counterId = counterIdFor(file, category.name);
    if (!counterId) continue;
    const ids = byCounter.get(counterId) ?? [];
    for (const layer of category.layers) {
      for (const marker of layer.markers) {
        ids.push(marker.id);
      }
    }
    byCounter.set(counterId, ids);
  }
  return byCounter;
}
