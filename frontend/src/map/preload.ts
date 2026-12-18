/* Hover warm-up for the ported maps.
 *
 * The maps' JavaScript — leaflet, the marker engine, their stylesheets — lives
 * in a lazy chunk (MapView is a dynamic import), so hovering a game's tab warms
 * that chunk along with the map's data: its marker JSONs and the base-map tiles
 * for the default view. Clicking the tab then finds everything already in the
 * browser's HTTP cache.
 *
 * Fire-and-forget and run at most once per map per page load; failures are
 * silent — the map's on-demand fetches will simply retry. The map modules are
 * loaded with dynamic imports so the engine stays out of the main bundle;
 * nothing here runs until the tab is hovered. */
import type { CRS, LatLng } from "leaflet";

/* The .wrap column the map fills caps its width at 1280px; the height is what
 * the page's flex column leaves between header and footer, which is not
 * knowable before the map mounts, so a representative figure stands in for it.
 * The width follows the live viewport (capped at the column), so the computed
 * range matches the tiles the default view actually requests — Leaflet's
 * one-tile keepBuffer added none at this zoom, so no slack is added here. */
const WRAP_COLUMN_MAX_WIDTH = 1280;
const REPRESENTATIVE_MAP_HEIGHT = 640;

interface TileGeometry {
  mapSizePixels: number;
  tileSizePixels: number;
  center: [number, number];
}

/* What a map's warm-up needs, read from its entry module (botw.ts / la.ts) so
 * the URLs here track the map's own geometry and marker set. */
interface MapWarmSpec {
  directory: string;
  geometry: TileGeometry;
  markerFiles: readonly string[];
  jsonVer: string;
  /* The zoom the map's default view opens at, when it is not ZDMap's default
   * (maxZoom - 2); the warm-up warms that view's tiles. */
  defaultZoom?: number;
}

/* The default view's tile URLs, derived from the map's own geometry and CRS so
 * they track any change to the entry module / ZDCRS. The zoom is whichever the
 * map's default view opens at: ZDMap's default (maxZoom - 2, maxZoom being the
 * largest integer zoom whose tile grid still covers the map) unless the warm
 * spec declares another — Link's Awakening opens one level closer. */
function defaultViewTileUrls(
  spec: MapWarmSpec,
  crs: CRS,
  latLngOf: (lat: number, lng: number) => LatLng
): string[] {
  const { mapSizePixels, tileSizePixels, center } = spec.geometry;
  const maxZoom = Math.round(Math.log2(mapSizePixels / tileSizePixels));
  const zoom = spec.defaultZoom ?? maxZoom - 2;
  const centerPx = crs.latLngToPoint(latLngOf(center[0], center[1]), zoom);

  const viewWidth = Math.min(
    WRAP_COLUMN_MAX_WIDTH,
    Math.max(0, window.innerWidth - 32)
  );
  const viewHeight = REPRESENTATIVE_MAP_HEIGHT;

  const minX = Math.floor((centerPx.x - viewWidth / 2) / tileSizePixels);
  const maxX = Math.floor((centerPx.x + viewWidth / 2) / tileSizePixels);
  const minY = Math.floor((centerPx.y - viewHeight / 2) / tileSizePixels);
  const maxY = Math.floor((centerPx.y + viewHeight / 2) / tileSizePixels);

  // noWrap: a zoom's tiles live in [0, 2^zoom); clamp so we never request a
  // tile the layer would reject (and 404 on).
  const lastTile = Math.pow(2, zoom) - 1;
  const base = `${import.meta.env.BASE_URL}${spec.directory}/tiles`;
  const urls: string[] = [];
  for (let x = Math.max(0, minX); x <= Math.min(lastTile, maxX); x++) {
    for (let y = Math.max(0, minY); y <= Math.min(lastTile, maxY); y++) {
      urls.push(`${base}/${zoom}/${x}_${y}.jpg`);
    }
  }
  return urls;
}

/* One warm-up per map per page load. */
const warmed = new Set<string>();

/* Warm a map — its lazy JS chunk, the marker JSONs, and the default view's
 * tiles — so clicking its tab opens instantly. `load` dynamically imports the
 * map's entry module to read its geometry/marker set; the engine (leaflet) is
 * pulled in alongside. Safe to call repeatedly; the first call starts the
 * fetches and later calls are no-ops. Failures are silent (the map's own load
 * retries). */
function warmMap(game: string, load: () => Promise<MapWarmSpec>): void {
  if (warmed.has(game)) return;
  warmed.add(game);

  void (async () => {
    const [spec, { create: createCRS }, leaflet] = await Promise.all([
      load(),
      import("./common/ZDCRS"),
      import("leaflet"),
    ]);

    const base = import.meta.env.BASE_URL;
    const jobs: Promise<unknown>[] = [
      ...spec.markerFiles.map((file) =>
        fetch(`${base}${spec.directory}/markers/${file}?v=${spec.jsonVer}`).catch(
          () => {}
        )
      ),
      ...defaultViewTileUrls(
        spec,
        createCRS(spec.geometry.mapSizePixels, spec.geometry.tileSizePixels),
        leaflet.latLng
      ).map((url) => fetch(url).catch(() => {})),
    ];
    await Promise.allSettled(jobs);
  })();
}

/** Warm the BotW map — its lazy JS chunk, the marker JSONs, and the default
 * view's tiles — so clicking its tab opens instantly. */
export function preloadBotWMap(): void {
  warmMap("botw", async () => {
    const m = await import("./botw");
    return {
      directory: "botw",
      geometry: m.BOTW_MAP_GEOMETRY,
      markerFiles: m.BOTW_MARKER_FILES,
      jsonVer: m.JSON_VER,
    };
  });
}

/** Warm the Link's Awakening map — its lazy JS chunk, its marker JSON, and the
 * default view's tiles — so clicking its tab opens instantly. */
export function preloadLaMap(): void {
  warmMap("la", async () => {
    const m = await import("./la");
    return {
      directory: "la",
      geometry: m.LA_MAP_GEOMETRY,
      markerFiles: m.LA_MARKER_FILES,
      jsonVer: m.JSON_VER,
      defaultZoom: m.LA_DEFAULT_ZOOM,
    };
  });
}
