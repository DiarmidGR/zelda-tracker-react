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

/** The game groups for the header's tab row, in first-appearance order. */
export const GAMES: GameMeta[] = (() => {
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