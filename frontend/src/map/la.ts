/* Link's Awakening map entry — ported from the maps project's src/la.ts with
 * the same two adaptations the BotW entry uses for the tracker:
 *  - the entry is an exported function taking the container element instead
 *    of a window.onload script writing into the page's "#map" div;
 *  - it returns a handle with dispose(), so React can tear the map down on
 *    unmount (StrictMode mounts effects twice) and in-flight marker fetches
 *    are dropped instead of touching the removed map.
 *
 * Marker completion syncs through the tracker's account backend under the
 * "la-map" progress collection; signed out, it lives in localStorage. */
import { LA_MAP_COLLECTION_ID } from "../data/games";
import { mirrorMapClear, mirrorMapCompletion } from "../lib/la-map-sync";
import * as Schema from "./common/JSONSchema";
import { Layer } from "./common/Layer";
import { ZDMap } from "./common/ZDMap";
import { thumbnailForMarker } from "./la-thumbs";
import "./style.scss";

/* Cache-busting version for the marker JSON; the hover warm-up (preload.ts)
 * fetches the same URL so its response is the one the map reads from cache.
 * Bump together with the marker data. */
export const JSON_VER = "1";

/* The map's geometry, shared with the hover warm-up so the tiles it warms are
 * exactly the ones the default view requests. Keep in sync with ZDMap.create
 * below — the warm-up reads these to compute its tile range. */
export const LA_MAP_GEOMETRY = {
  mapSizePixels: 3280,
  tileSizePixels: 205,
  center: [0, 0] as [number, number],
};

/* The zoom the default view opens at: one level closer than ZDMap's default
 * (maxZoom - 2, which is 2 for this geometry). At 3 the island covers the
 * panel at open instead of sitting small inside it, and the Piece of Heart
 * and Secret Seashell pins — whose categories carry minZoom: 3 — are visible
 * from the start rather than only after zooming in. Shared with the hover
 * warm-up (preload.ts) so it warms this view's tiles. */
export const LA_DEFAULT_ZOOM = 3;

/* The marker JSON the map fetches on open. pins.json is the only file, and its
 * markers already carry Schema.Marker-shaped coords, so no normalisation is
 * needed (unlike BotW's seeds.json). */
export const LA_MARKER_FILES = ["pins.json"] as const;

export interface LaMapHandle {
  map: ZDMap;
  /** Remove the map from the page and abandon any in-flight marker loads. */
  dispose: () => void;
}

export function createLaMap(container: HTMLElement): LaMapHandle {
  let disposed = false;

  const map = ZDMap.create(container, {
    directory: "la",
    gameTitle: "Link's Awakening",
    mapSizePixels: LA_MAP_GEOMETRY.mapSizePixels,
    tileSizePixels: LA_MAP_GEOMETRY.tileSizePixels,
    center: LA_MAP_GEOMETRY.center,
    zoom: LA_DEFAULT_ZOOM,
    progressCollectionId: LA_MAP_COLLECTION_ID,
    /* Mirror marker completions onto the heart-piece and seashell collection
     * tabs — the two LA datasets track the same collectibles, so a completion
     * on the map lands in the collections and vice versa (lib/la-map-sync.ts).
     * BotW's map passes nothing: its markers have no collection counterpart. */
    onCompletionChange: (change) => {
      if (change.kind === "clear") {
        mirrorMapClear(change.markers);
        return;
      }
      mirrorMapCompletion(change.marker, change.kind === "complete");
    },
  });

  function iconUrl(iconName: string): string {
    return `${import.meta.env.BASE_URL}la/icons/${iconName}.png`;
  }

  const mapLayer = map.addMapLayer();
  map.addControls();
  map.addLegend([
    {
      name: "Piece of Heart",
      iconUrl: iconUrl("poh"),
      iconWidth: 24,
      iconHeight: 20,
    },
    {
      name: "Secret Seashell",
      iconUrl: iconUrl("shell"),
      iconWidth: 16,
      iconHeight: 28,
    },
    {
      name: "Shop",
      iconUrl: iconUrl("shop"),
      iconWidth: 19,
      iconHeight: 25,
    },
    {
      name: "House",
      iconUrl: iconUrl("house"),
      iconWidth: 30,
      iconHeight: 20,
    },
    {
      name: "Telephone Booth",
      iconUrl: iconUrl("hint"),
      iconWidth: 28,
      iconHeight: 20,
    },
    {
      name: "Dungeon",
      iconUrl: iconUrl("dungeon"),
      iconWidth: 30,
      iconHeight: 21,
    },
    {
      name: "Warp Point",
      iconUrl: iconUrl("warp"),
      iconWidth: 30,
      iconHeight: 30,
    },
    {
      name: "Treasure",
      iconUrl: iconUrl("treasure"),
      iconWidth: 20,
      iconHeight: 21,
    },
  ]);

  /* Heart-piece and seashell popups show the collection tabs' own per-piece
   * thumbnail (map/la-thumbs.ts) below the title — the maps project's marker
   * art was not available to port, and the two datasets track the same
   * collectibles, so the map and the tabs now show the same art for them.
   * Every other marker's popup stays art-free. */
  function withPopupThumbnails(layer: Schema.Layer): Schema.Layer {
    return {
      ...layer,
      markers: layer.markers.map((m) => {
        const image = thumbnailForMarker(m.id);
        return image ? { ...m, image } : m;
      }),
    };
  }

  function addJson(categories: Schema.Category[]): void {
    if (disposed) {
      return; // the view unmounted mid-fetch; nothing left to add markers to
    }
    for (const category of categories) {
      mapLayer.addCategory(
        category.name,
        category.layers.map((l) =>
          Layer.fromJSON(
            withPopupThumbnails(l),
            category.name,
            category.link,
            category.source,
            "la",
            map.wiki
          )
        )
      );
    }
  }

  async function fetchJson(path: string): Promise<Schema.Category[]> {
    const r = await fetch(
      `${import.meta.env.BASE_URL}la/markers/${path}?v=${JSON_VER}`
    );
    if (!r.ok) throw new Error(`Failed to fetch ${path}: ${r.status}`);
    return r.json();
  }

  /* Fetch the marker JSON and add its markers when it lands; a failure is
   * absorbed so the rest of the map (controls, legend, tiles) still works. */
  void (async () => {
    try {
      addJson(await fetchJson("pins.json"));
    } catch (err) {
      console.error("Error loading pins.json", err);
    }
    if (!disposed) {
      // Restores completion data: the account's when signed in (reconciled
      // with this device's), else the device's own localStorage completions.
      await map.initializeWikiConnector();
    }
  })();

  return {
    map,
    dispose: () => {
      disposed = true;
      map.remove();
    },
  };
}
