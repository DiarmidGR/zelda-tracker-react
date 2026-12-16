/* Breath of the Wild map entry — ported from the maps project's src/botw.ts
 * with two adaptations for the tracker:
 *  - the entry is an exported function taking the container element instead
 *    of a window.onload script writing into the page's "#map" div;
 *  - it returns a handle with dispose(), so React can tear the map down on
 *    unmount (StrictMode mounts effects twice) and in-flight marker fetches
 *    are dropped instead of touching the removed map.
 *
 * Marker completion syncs through the tracker's account backend under the
 * "botw-map" progress collection; signed out, it lives in localStorage. */
import type { LatLngTuple } from "leaflet";
import { BOTW_MAP_COLLECTION_ID } from "../data/games";
import * as Schema from "./common/JSONSchema";
import type { ICategory } from "./common/ICategory";
import { Layer } from "./common/Layer";
import { ZDMap } from "./common/ZDMap";
import "./style.scss";

const JSON_VER = "1";

export interface BotWMapHandle {
  map: ZDMap;
  /** Remove the map from the page and abandon any in-flight marker loads. */
  dispose: () => void;
}

/* seeds.json ships coords either as a single coordinate or as a list (the
 * latter also carries a path); Schema.Marker only stores the first point. */
interface RawSeed {
  coords: LatLngTuple | LatLngTuple[];
  id: string;
  loc?: string;
}

export function createBotWMap(container: HTMLElement): BotWMapHandle {
  let disposed = false;

  const map = ZDMap.create(container, {
    directory: "botw",
    gameTitle: "Breath of the Wild",
    mapSizePixels: 24000,
    tileSizePixels: 750,
    center: [-3750, -1900],
    progressCollectionId: BOTW_MAP_COLLECTION_ID,
  });

  function legendItem(
    name: string,
    iconName: string,
    iconWidth: number,
    iconHeight: number,
    group?: string
  ): ICategory {
    //Check if svg exists
    if (iconName.slice(-3) == "svg") {
      return {
        name,
        iconUrl: `${import.meta.env.BASE_URL}botw/icons/${iconName}`,
        iconWidth,
        iconHeight,
        group,
      };
    }
    return {
      name,
      iconUrl: `${import.meta.env.BASE_URL}botw/icons/${iconName}.png`,
      iconWidth,
      iconHeight,
      group,
    };
  }

  const mapLayer = map.addMapLayer();
  map.addControls(["Paths", "Master Mode", "DLC"]);
  map.addLegend(
    [
      legendItem("Sheikah Tower", "tower", 28, 39),
      legendItem("Shrine", "shrine", 26, 27),
      legendItem("Tech Lab", "lab", 31, 25),
    ],
    "Travel Gates"
  );
  map.addLegend(
    [
      legendItem("Main Quest", "mainquest", 35, 23),
      legendItem("Shrine Quest", "shrinequest", 30, 30),
      legendItem("Side Quest", "sidequest", 30, 23),
      legendItem("Memory", "memory", 30, 28),
      legendItem("Quest Objective", "objective", 20, 20),
    ],
    "Quests"
  );
  map.addLegend(
    [
      legendItem("Akkala", "seed", 30, 28),
      legendItem("Central", "seed", 30, 28),
      legendItem("Dueling Peaks", "seed", 30, 28),
      legendItem("Eldin", "seed", 30, 28),
      legendItem("Faron", "seed", 30, 28),
      legendItem("Gerudo", "seed", 30, 28),
      legendItem("Great Plateau", "seed", 30, 28),
      legendItem("Hateno", "seed", 30, 28),
      legendItem("Hebra", "seed", 30, 28),
      legendItem("Hyrule Castle", "seed", 30, 28),
      legendItem("Lake", "seed", 30, 28),
      legendItem("Lanayru", "seed", 30, 28),
      legendItem("Ridgeland", "seed", 30, 28),
      legendItem("Tabantha", "seed", 30, 28),
      legendItem("Wasteland", "seed", 30, 28),
      legendItem("Woodland", "seed", 30, 28),
    ],
    "Korok Seeds"
  );
  map.addLegend(
    [
      legendItem("Big rupees", "treasure", 30, 26),
      legendItem("Small rupees", "treasure", 30, 26),
      legendItem("Rare gems", "treasure", 30, 26),
      legendItem("Common gems", "treasure", 30, 26),
      legendItem("Materials", "treasure", 30, 26),
      legendItem("Clothing", "treasure", 30, 26),
      legendItem("Uniques", "treasure", 30, 26),
      legendItem("One-handed weapons", "treasure", 30, 26),
      legendItem("Two-handed weapons", "treasure", 30, 26),
      legendItem("Spears", "treasure", 30, 26),
      legendItem("Rods", "treasure", 30, 26),
      legendItem("Bows", "treasure", 30, 26),
      legendItem("Arrows", "treasure", 30, 26),
      legendItem("Shields", "treasure", 30, 26),
    ],
    "Treasure"
  );
  map.addLegend(
    [
      legendItem("Stone Talus", "talus", 26, 30),
      legendItem("Hinox", "hinox", 30, 30),
      legendItem("Lynel", "lynel", 29, 30),
      legendItem("Molduga", "molduga", 29, 30),
      legendItem("Guardian", "guardian", 32, 28),
    ],
    "Bosses"
  );
  map.addLegend(
    [
      legendItem("Stable", "stable", 30, 30),
      legendItem("Village", "village", 30, 30),
      legendItem("Inn", "inn", 30, 30),
      legendItem("General Store", "store", 30, 30),
      legendItem("Armor Shop", "armor", 30, 30),
      legendItem("Dye Shop", "dye", 30, 30),
      legendItem("Jewelry Shop", "jewelry", 30, 30),
      legendItem("Settlement", "settlement", 27, 27),
      legendItem("Great Fairy", "fountain", 29, 29),
      legendItem("Goddess Statue", "statue", 24, 30),
      legendItem("Cooking Pot", "pot", 30, 27),
      legendItem("Raft", "raft", 27, 30),
    ],
    "Services"
  );

  function addJson(categories: Schema.Category[]): void {
    if (disposed) {
      return; // the view unmounted mid-fetch; nothing left to add markers to
    }
    for (const category of categories) {
      mapLayer.addCategory(
        category.name,
        category.layers.map((l) =>
          Layer.fromJSON(
            l,
            category.name,
            category.link,
            category.source,
            "botw",
            map.wiki
          )
        )
      );
    }
  }

  async function fetchJson(path: string): Promise<Schema.Category[]> {
    const r = await fetch(`${import.meta.env.BASE_URL}botw/markers/${path}?v=${JSON_VER}`);
    if (!r.ok) throw new Error(`Failed to fetch ${path}: ${r.status}`);
    return r.json();
  }

  const locations = fetchJson("locations.json").then(addJson);
  const pins = fetchJson("pins.json").then(addJson);
  const seeds = fetchJson("seeds.json")
    .then((categories: Schema.Category[]) => {
      // mutate every category -> every layer -> every marker
      categories.forEach((cat) => {
        if (!cat || !Array.isArray(cat.layers)) return;
        cat.layers.forEach((layer) => {
          if (!layer || !Array.isArray(layer.markers)) return;
          layer.markers = layer.markers.map((m) => {
            const raw = m as unknown as RawSeed;
            const list = Array.isArray(raw.coords)
              ? (raw.coords as LatLngTuple[])
              : [raw.coords as LatLngTuple];
            return {
              coords: list[0],
              id: raw.id,
              name: "Korok Seed",
              link: `${raw.loc ?? ""}#${raw.id}`,
              path: list.length > 1 ? list : undefined,
            };
          });
        });
      });

      addJson(categories);
    })
    .catch((err) => {
      console.error("Error loading/processing seeds.json", err);
    });

  const treasures = fetchJson("treasures.json").then(addJson);
  const wiki = fetchJson("wiki.json").then(addJson);

  void (async () => {
    await Promise.allSettled([locations, pins, seeds, treasures, wiki]);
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