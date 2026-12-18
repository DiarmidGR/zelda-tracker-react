/* Selection views: ids the app can select that are not generated collections.
 *
 * The header renders these like any other game/collection pair (games.ts
 * models the map that way), but they behave differently from collections:
 * no content chunk to load, no progress store to save, and their own lazy
 * component plus hover warm-up. Everything App needs to know about a view
 * lives in the registry below, so adding a view is one entry here — instead
 * of a new `=== BOTW_MAP_COLLECTION_ID` check at every branch. */
import { lazy, type ComponentType } from 'react';
import {
  BOTW_GAME_ID,
  BOTW_MAP_COLLECTION_ID,
  LA_GAME_ID,
  LA_MAP_COLLECTION_ID,
} from './data/games';
import { preloadBotWMap, preloadLaMap } from './map/preload';
import type { MapGame } from './map/registry';

/* The map view is the only consumer of leaflet and the ported map engine
 * (~250 KB minified), and it is one selection among many — keep it out of
 * the initial bundle and load it when its tab is first shown. The tab's
 * hover warm-up pre-fetches it, so the click usually pays nothing. One
 * component serves every ported map; which map is a prop (map/registry.ts). */
const MapView = lazy(() => import('./components/MapView'));

export interface ViewSpec {
  /** Selection id, also the URL hash value (#botw-map). */
  id: string;
  /** The game tab whose hover/focus warms this view. */
  gameId: string;
  /** Which ported map this view renders (map/registry.ts). */
  map: MapGame;
  /** Component that replaces the collection workspace while selected. */
  component: ComponentType<{ map: MapGame }>;
  /** Placeholder text shown while the component's chunk is in flight. */
  loadingLabel: string;
  /** Warm-up fired when the owning tab is hovered/focused. */
  preload?: () => void;
}

export const VIEWS: ViewSpec[] = [
  {
    id: BOTW_MAP_COLLECTION_ID,
    gameId: BOTW_GAME_ID,
    map: 'botw',
    component: MapView,
    loadingLabel: 'Loading the map…',
    preload: preloadBotWMap,
  },
  {
    id: LA_MAP_COLLECTION_ID,
    gameId: LA_GAME_ID,
    map: 'la',
    component: MapView,
    loadingLabel: 'Loading the map…',
    preload: preloadLaMap,
  },
];

/** Views by selection id — the render and effect branches ask this. */
export const VIEW_BY_ID = new Map(VIEWS.map((v) => [v.id, v]));

/** Views by owning game id — the header's hover warm-up asks this. */
export const VIEW_BY_GAME = new Map(VIEWS.map((v) => [v.gameId, v]));