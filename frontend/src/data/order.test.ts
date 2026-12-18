/* The light index (collections.ts) and the per-game content chunks
 * (content/<gameId>.ts) are emitted by scripts/generate-collections.mjs from
 * one source array in one order, and several behaviors depend on that order
 * staying in step: the header opens a game's first collection from the index
 * while the hover warm-up targets the content chunk's first collection, and
 * games.ts folds the index into the tab row in first-appearance order. The
 * generator asserts this itself; these tests pin the committed files so a
 * hand-edit or a future regeneration that reorders a tier fails loudly. */
import { describe, expect, it } from 'vitest';
import { GAME_COLLECTIONS as albw } from './content/albw';
import { GAME_COLLECTIONS as alttp } from './content/alttp';
import { GAME_COLLECTIONS as aol } from './content/aol';
import { GAME_COLLECTIONS as la } from './content/la';
import { GAME_COLLECTIONS as oot } from './content/oot';
import { GAME_COLLECTIONS as ss } from './content/ss';
import { GAME_COLLECTIONS as tp } from './content/tp';
import { GAME_COLLECTIONS as tmc } from './content/tmc';
import { GAME_COLLECTIONS as tww } from './content/tww';
import { GAME_COLLECTIONS as zelda } from './content/zelda';
import { COLLECTION_INDEX } from './collections';
import { GAMES } from './games';

const contentByGame: Record<string, { id: string }[]> = {
  zelda,
  aol,
  la,
  alttp,
  oot,
  tww,
  tmc,
  tp,
  ss,
  albw,
};

/* The tracked games are exactly the ones with a content chunk; GAMES also
 * carries the map-only BotW group (appended last, no chunk). */
const trackedGameIds = [...new Set(COLLECTION_INDEX.map((c) => c.gameId))];

describe('collection ordering', () => {
  it('every game keeps the same collection order in index and content', () => {
    for (const gameId of trackedGameIds) {
      const indexIds = COLLECTION_INDEX.filter((c) => c.gameId === gameId).map((c) => c.id);
      const contentIds = contentByGame[gameId].map((c) => c.id);
      expect(contentIds, `content order for ${gameId}`).toEqual(indexIds);
    }
  });

  it('the first collection is the same in both tiers (tab open vs warm target)', () => {
    for (const gameId of trackedGameIds) {
      const fromIndex = COLLECTION_INDEX.find((c) => c.gameId === gameId)!;
      expect(contentByGame[gameId][0].id, `first collection for ${gameId}`).toBe(fromIndex.id);
    }
  });

  it('GAMES folds the tracked games in index first-appearance order', () => {
    const firstAppearance: string[] = [];
    for (const c of COLLECTION_INDEX) {
      if (!firstAppearance.includes(c.gameId)) firstAppearance.push(c.gameId);
    }
    const tracked = GAMES.filter((g) => g.id in contentByGame).map((g) => g.id);
    expect(tracked).toEqual(firstAppearance);
  });
});