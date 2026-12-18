/* The registry of ported maps, keyed by the owning game's id. MapView (a lazy
 * chunk) reads this to create the right map for the selected view and to label
 * it for assistive tech; adding a game's map is one entry here plus its entry
 * module (botw.ts / la.ts). The engine stays out of the main bundle because
 * only MapView imports this, and MapView is dynamically imported. */
import { createBotWMap } from "./botw";
import type { ZDMap } from "./common/ZDMap";
import { createLaMap } from "./la";

/** A mounted map plus the teardown handle React calls on unmount. */
export interface MapHandle {
  map: ZDMap;
  dispose: () => void;
}

/** The games that have a ported map. */
export type MapGame = "botw" | "la";

interface MapDef {
  create: (container: HTMLElement) => MapHandle;
  /** Accessible name for the map's application region. */
  ariaLabel: string;
}

export const MAPS: Record<MapGame, MapDef> = {
  botw: {
    create: createBotWMap,
    ariaLabel: "Breath of the Wild interactive map",
  },
  la: {
    create: createLaMap,
    ariaLabel: "Link's Awakening interactive map",
  },
};
