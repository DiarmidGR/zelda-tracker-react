// Game groups and collection metadata derived from the generated
// collections (src/data/collections.ts) — nothing here is kept by hand, so
// the header's tab counts and labels always agree with the piece data.
//
// The original data carries one entry per collection, with the game's
// identity fields (gameId, gameTitle, navIcon, titleLogo) repeated across
// that game's entries; GAMES folds them into the game groups the header
// renders, in first-appearance order.

import { COLLECTION_INDEX } from './collections';
import type { CollectionIndex, Labels } from './types';

export interface CollectionMeta {
  /** Collection id — also the URL hash value (#oot-skulltulas). */
  id: string;
  /** Chip label: the collection's name within its game. */
  label: string;
  /** Collection emblem, or null when the game has none. */
  icon: string | null;
  /** Total pieces in the collection. */
  total: number;
  /** Show the collected/total count badge on the chip. Views that are not
   * piece counts (the map) set this false — there is no completion to
   * report. Defaults to true. */
  showCount?: boolean;
  /** False for placeholders whose data has not landed yet (future updates):
   * the chip renders disabled and stays quiet. Defaults to true. */
  ready?: boolean;
}

/** One live counter the band shows beside a map game's artwork. The map
 * engine publishes each counter's collected/total under its `id` (see
 * lib/map-progress.ts); the header looks the id up in the published snapshot
 * and shows "—" until the counter's markers have loaded. */
export interface MapCounterMeta {
  /** Counter id — the key the map engine publishes this counter's counts
   * under. Must match the engine's mapping (src/map/botw-counters.ts). */
  id: string;
  /** Label shown beside the count. */
  label: string;
  /** The map's own legend emblem for the counter. */
  icon: string;
}

export interface GameMeta {
  /** Game group id. */
  id: string;
  /** Full game name. */
  title: string;
  /** Game-nav emblem, or null. */
  navIcon: string | null;
  /** Title artwork for the header band; games without artwork keep the text title. */
  titleLogo: string | null;
  /** False hides the band's text column — the subtitle and the collection
   * chips — leaving the artwork beside blank space reserved for a future
   * feature. Defaults to true; only BotW sets it today, its page showing the
   * map until the quest boards the chips will carry land. */
  bandText?: boolean;
  /** Live map counters shown in the band beside the artwork, in place of the
   * text column. Each entry renders as a fixed counter box fed by the map
   * engine's published counts (lib/map-progress.ts). Only BotW carries these
   * today; a game with them hides its chip row (bandText false). */
  mapCounters?: MapCounterMeta[];
  /** The game's collections, in tracker order. */
  collections: CollectionMeta[];
}

/** Fallback nouns for a collection that ships no labels (never happens in
 * the generated data, but the original app.js falls back to these). */
export const DEFAULT_LABELS: Labels = {
  item: 'heart piece',
  itemPlural: 'heart pieces',
  collection: 'Pieces of Heart',
};

export function labelsOf(collection: CollectionIndex): Labels {
  return collection.labels ?? DEFAULT_LABELS;
}

/* The heart-piece collections used to carry the bare game id ("alttp",
 * "tp", "oot"); the explicit "-heartpieces" suffix now matches the other
 * collections ("alttp-upgrades", "oot-skulltulas"). Old bookmarks and any
 * stored selections under the bare names are folded onto the new ids. */
export const LEGACY_COLLECTION_IDS: Record<string, string> = {
  alttp: 'alttp-heartpieces',
  tp: 'tp-heartpieces',
  oot: 'oot-heartpieces',
};

export function normalizeCollectionId(id: string): string {
  return LEGACY_COLLECTION_IDS[id] ?? id;
}

/* The tracked game groups, in first-appearance order of their collections. */
const trackedGames: GameMeta[] = (() => {
  const groups: GameMeta[] = [];
  for (const collection of COLLECTION_INDEX) {
    let group = groups.find((g) => g.id === collection.gameId);
    if (!group) {
      group = {
        id: collection.gameId,
        title: collection.gameTitle,
        navIcon: collection.navIcon,
        titleLogo: collection.titleLogo,
        collections: [],
      };
      groups.push(group);
    }
    group.collections.push({
      id: collection.id,
      label: labelsOf(collection).collection,
      icon: collection.collectionIcon,
      total: collection.heartPieces.length,
    });
  }
  return groups;
})();

/* Breath of the Wild has no generated collections yet — what it has is the
 * ported interactive map (src/map/). The map is modelled as a collection so
 * the game tab's selection resolves to it (collections[0]); its id doubles as
 * the selection (URL hash #botw-map) that App swaps the main view for the map.
 * The band's text column is hidden for this game (bandText: false): the page
 * shows the map with blank space where the chips will sit. The two quest
 * boards are future updates — they stay in the data as disabled placeholders
 * and rejoin the chip row when their data lands. BotW was the last
 * coming-soon placeholder; once its collections are generated they join
 * trackedGames and this entry goes. */
export const BOTW_MAP_COLLECTION_ID = 'botw-map';

/* The BotW game group's id. The map is the only thing it carries today, so the
 * header's hover warm-up keys off this to preload the map's data (see
 * map/preload.ts) rather than a generated content chunk. */
export const BOTW_GAME_ID = 'botw';

/* Link's Awakening already has generated collections (heart pieces, seashells);
 * the ported interactive map joins them as one more collection whose id doubles
 * as the selection (URL hash #la-map) that App swaps the main view for the map.
 * The map is modelled as a collection so the header can carry it like any other
 * chip, and the view registry (views.ts) swaps in the map when it is selected. */
export const LA_GAME_ID = 'la';
export const LA_MAP_COLLECTION_ID = 'la-map';

/* The LA map is a view, not a generated collection, so it is not in
 * collections.ts — inject it into the LA game group so the header carries it
 * as one more chip. Appended after the generated collections so the game tab's
 * default landing stays on Heart Pieces (the header selects collections[0]). */
(() => {
  const la = trackedGames.find((g) => g.id === LA_GAME_ID);
  if (!la) return; // no generated LA collections: nothing to join
  la.collections.push({
    id: LA_MAP_COLLECTION_ID,
    label: 'Map',
    /* The same emblem BotW's map tab carries: both map tabs speak one icon. */
    icon: '/icons/botw-map.webp',
    total: 0,
    showCount: false,
  });
})();

export const MAP_GAMES: GameMeta[] = [
  {
    id: BOTW_GAME_ID,
    title: 'Breath of the Wild',
    navIcon: '/icons/botw.png',
    /* The same fixed-slot title artwork the tracked games carry in the
       header band; unlike them, the band's text column is hidden for this
       game (bandText below) — the artwork stands beside the blank space
       its future collections will fill, and the "Collectible tracker"
       subtitle goes with it. */
    titleLogo: '/titles/botw.webp',
    bandText: false,
    /* The band's live counters: the map engine publishes each counter's
     * collected/total as markers are completed (lib/map-progress.ts), keyed by
     * these ids. The ids and the marker-category mapping live in
     * src/map/botw-counters.ts; the icons are the map's own legend emblems. */
    mapCounters: [
      { id: 'korok', label: 'Korok Seeds', icon: '/botw/icons/seed.png' },
      { id: 'shrine', label: 'Shrines', icon: '/botw/icons/shrine.png' },
      { id: 'sidequest', label: 'Side Quests', icon: '/botw/icons/sidequest.png' },
      { id: 'shrinequest', label: 'Shrine Quests', icon: '/botw/icons/shrinequest.png' },
      { id: 'memory', label: 'Memories', icon: '/botw/icons/memory.png' },
      { id: 'stone-talus', label: 'Stone Talus', icon: '/botw/icons/talus.png' },
      { id: 'hinox', label: 'Hinox', icon: '/botw/icons/hinox.png' },
      { id: 'lynel', label: 'Lynel', icon: '/botw/icons/lynel.png' },
      { id: 'molduga', label: 'Molduga', icon: '/botw/icons/molduga.png' },
    ],
    collections: [
      {
        id: BOTW_MAP_COLLECTION_ID,
        label: 'Map',
        icon: '/icons/botw-map.webp',
        total: 0,
        showCount: false,
      },
      {
        id: 'botw-side-quests',
        label: 'Side Quests',
        /* The map's own legend emblems, so the placeholder chips speak the
           same visual language as the markers they will track. */
        icon: '/botw/icons/sidequest.png',
        total: 0,
        showCount: false,
        ready: false,
      },
      {
        id: 'botw-shrine-quests',
        label: 'Shrine Quests',
        icon: '/botw/icons/shrinequest.png',
        total: 0,
        showCount: false,
        ready: false,
      },
    ],
  },
];

/** The game groups for the header's tab row: the tracked games in
 * first-appearance order, then the map-only games. */
export const GAMES: GameMeta[] = [...trackedGames, ...MAP_GAMES];

/** Look a collection up by id (legacy ids fold onto the new ones); null when
 * unknown. Returns the light index entry — display fields come from the
 * game's content chunk instead. */
export function findCollection(id: string | null | undefined): CollectionIndex | null {
  if (!id) return null;
  const normalized = normalizeCollectionId(id);
  return COLLECTION_INDEX.find((c) => c.id === normalized) ?? null;
}

/** The first collection — the fallback for unknown ids and missing hashes. */
export function firstCollection(): CollectionIndex {
  return COLLECTION_INDEX[0];
}

/** Does the collection split its pieces across a world dimension? Derived
 * from the light index's worlds map — a collection has a world dimension
 * exactly when it carries a non-empty worlds map (verified equivalent to
 * "some piece has a world" across the generated data). */
export function hasWorld(collection: CollectionIndex): boolean {
  return !!collection.worlds && Object.keys(collection.worlds).length > 0;
}

/** The world filter's options: the game's worlds map when it has one
 * (Light World / Dark World for ALttP, Hyrule / Lorule for ALBW), the light/
 * dark defaults otherwise. Games without worlds never show the filter. */
export function worldOptions(collection: CollectionIndex): { value: string; label: string }[] {
  const keys = collection.worlds ? Object.keys(collection.worlds) : ['light', 'dark'];
  return keys.map((value) => ({ value, label: worldLabelOf(collection, value) ?? value }));
}

/** World tag label for a piece (shared by the card and lightbox renderers).
 * The label comes from the game's "worlds" map; games without a world
 * dimension return null. */
export function worldLabelOf(collection: CollectionIndex, world: string | null | undefined): string | null {
  if (!world) return null;
  return (
    collection.worlds?.[world] ?? (world === 'light' ? 'Light World' : 'Dark World')
  );
}