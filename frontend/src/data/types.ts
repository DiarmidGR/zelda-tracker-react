// Shapes of the generated collectible data: the light index
// (src/data/collections.ts) and the full per-game collections (the content/
// chunks), both derived from the vendored source data/zelda-games.json. One
// entry per collection ("zelda-hearts", "oot-skulltulas", …): the game
// identity fields are repeated across a game's collections, and the header
// groups entries by gameId.

export interface Labels {
  /** Singular noun for one piece ("heart piece"). */
  item: string;
  /** Plural noun ("heart pieces") — counts, filters, and messages use it. */
  itemPlural: string;
  /** The collection's display name ("Pieces of Heart"). */
  collection: string;
}

/** A piece that exists on another collection as well (e.g. the Items tab's
 * "Silver Arrow" and the Upgrades tab's "Silver Arrows"). Toggling either
 * copy mirrors the change onto the other so progress stays in step. */
export interface SyncRef {
  collection: string;
  id: number;
}

/** A piece whose collected state derives from another collection's total
 * (ALBW's Great Spin Attack unlocks once all 100 Maiamai are collected).
 * Never stored or toggled by hand — the referenced collection decides. */
export interface CountSyncRef {
  collection: string;
  count: number;
}

export interface Piece {
  /** Piece number within its collection (1-based; the card shows #01). */
  id: number;
  /** Item artwork, relative to the site root ("/hearts/<collection>/…"). */
  image: string;
  imageWidth: number;
  imageHeight: number;
  location: string;
  /** Zelda Dungeon wiki page for the location; null when the piece has none. */
  locationUrl: string | null;
  /** Condition list (upgrade-style pieces carry none). */
  conditions: string[];
  /** One-line condition summary shown on the card. */
  conditionText: string;
  /** World dimension key ("light"/"dark", or "hyrule"/"lorule"); null when
   * the collection has no world dimension. */
  world: string | null;
  /** Equipment-category tag (Arrows, Swords, Mails…); upgrade-style only. */
  category: string | null;
  description: string;
  /** Transparent item sprite (centre it instead of full-bleed). */
  sprite?: boolean;
  /** Pixel art — keep crisp edges under nearest-neighbour scaling. */
  pixelated?: boolean;
  /** The matching piece on another collection, if any. */
  sync?: SyncRef | null;
  /** Location screenshot / technique banner (Minish Cap bottles, scrolls);
   * the lightbox swaps to it in place of the item art. */
  locationImage?: string | null;
  locationImageWidth?: number | null;
  locationImageHeight?: number | null;
  /** Derive the collected state from another collection's total, if any. */
  countSync?: CountSyncRef | null;
}

/** Structure-only piece: what the storage, sync, and counting layers need
 * from every piece. The display fields live on the full Piece in the
 * per-game content chunks instead. */
export interface PieceRef {
  /** Piece number within its collection (1-based; the card shows #01). */
  id: number;
  /** The matching piece on another collection, if any. */
  sync?: SyncRef | null;
  /** Derive the collected state from another collection's total, if any. */
  countSync?: CountSyncRef | null;
}

/** Structure-only collection: identity, labels, and piece refs — everything
 * except the display fields the grid and lightbox render. The generated
 * index (src/data/collections.ts) bundles one of these per collection so tab
 * counts, storage, and sync work without loading any game's content; the
 * full Collection lives in the per-game content chunk. */
export interface CollectionIndex {
  /** Collection id — also the URL hash value (#oot-skulltulas). */
  id: string;
  /** Game group id the collection belongs to. */
  gameId: string;
  /** Full game name (repeated across the game's collections). */
  gameTitle: string;
  /** Full title including the game ("Ocarina of Time — Gold Skulltulas"). */
  title: string;
  /** Title artwork for the header band; games without artwork keep the text
   * title. Repeated across the game's collections. */
  titleLogo: string | null;
  /** Game-nav emblem (repeated across the game's collections). */
  navIcon: string | null;
  /** Collection emblem for the switcher chip; null when the game has none. */
  collectionIcon: string | null;
  /** Pieces needed per full heart container; null means no container math
   * (upgrade-style collections). */
  piecesPerContainer: number | null;
  /** Render the mini heart row (heart-piece collections only). */
  heartRow: boolean;
  /** Show the Triforce of Wisdom meter instead of the heart row. */
  triforce?: boolean;
  /** Hearts Link starts the game with; they lead the heart row, always lit. */
  startHearts?: number;
  /** World dimension: key -> display label; absent when there are no worlds. */
  worlds?: Record<string, string>;
  labels: Labels;
  /** Piece refs — ids and cross-collection links only, no display fields. */
  heartPieces: PieceRef[];
  /** Piece ids given to the player by default — always collected. */
  defaultIds?: number[];
}

export interface Collection {
  /** Collection id — also the URL hash value (#oot-skulltulas). */
  id: string;
  /** Full title including the game ("Ocarina of Time — Gold Skulltulas"). */
  title: string;
  /** Title artwork for the header band; games without artwork keep the text
   * title. Repeated across the game's collections. */
  titleLogo: string | null;
  /** Game-nav emblem (repeated across the game's collections). */
  navIcon: string | null;
  /** Collection emblem for the switcher chip; null when the game has none. */
  collectionIcon: string | null;
  /** Pieces needed per full heart container (Twilight Princess needs 5, most
   * games 4); null means no container math (upgrade-style collections). */
  piecesPerContainer: number | null;
  /** Render the mini heart row (heart-piece collections only). */
  heartRow: boolean;
  /** The game group id the collection belongs to. */
  gameId: string;
  /** Full game name (repeated across the game's collections). */
  gameTitle: string;
  labels: Labels;
  heartPieces: Piece[];
  /** Hearts Link starts the game with (the original Zelda gives him 3); they
   * lead the heart row, always lit. */
  startHearts?: number;
  /** Show the Triforce of Wisdom meter instead of the heart row. */
  triforce?: boolean;
  /** World dimension: key -> display label (Light World / Dark World, or
   * Hyrule / Lorule). Absent when the collection has no worlds. */
  worlds?: Record<string, string>;
  /** Piece ids given to the player by default — always collected, never
   * toggleable off. */
  defaultIds?: number[];
}