/* Hover warm-up for the Breath of the Wild map.
 *
 * The map's JavaScript — leaflet, the marker engine, its stylesheet — lives in
 * its own lazy chunk (MapView is a dynamic import), so hovering the BotW tab
 * warms that chunk along with the map's data: the five marker JSONs and the
 * base-map tiles for the default view. Clicking the tab then finds everything
 * already in the browser's HTTP cache.
 *
 * Fire-and-forget and run at most once per page load; failures are silent —
 * the map's on-demand fetches will simply retry. The map modules are loaded
 * with dynamic imports so the engine stays out of the main bundle; nothing
 * here runs until the tab is hovered. */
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

/* The default view's tile URLs, derived from the map's own geometry and CRS so
 * they track any change to botw.ts / ZDCRS. ZDMap defaults to maxZoom - 2, and
 * maxZoom is the largest integer zoom whose tile grid still covers the map. */
function defaultViewTileUrls(
  geometry: TileGeometry,
  crs: CRS,
  latLngOf: (lat: number, lng: number) => LatLng
): string[] {
  const { mapSizePixels, tileSizePixels, center } = geometry;
  const maxZoom = Math.round(Math.log2(mapSizePixels / tileSizePixels));
  const zoom = maxZoom - 2;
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
  const base = `${import.meta.env.BASE_URL}botw/tiles`;
  const urls: string[] = [];
  for (let x = Math.max(0, minX); x <= Math.min(lastTile, maxX); x++) {
    for (let y = Math.max(0, minY); y <= Math.min(lastTile, maxY); y++) {
      urls.push(`${base}/${zoom}/${x}_${y}.jpg`);
    }
  }
  return urls;
}

let warmed = false;

/** Warm the BotW map — its lazy JS chunk, the five marker JSONs, and the
 * default view's tiles — so clicking its tab opens instantly. Safe to call
 * repeatedly; the first call starts the fetches and later calls are no-ops.
 * Failures are silent (the map's own load retries). */
export function preloadBotWMap(): void {
  if (warmed) return;
  warmed = true;

  void (async () => {
    /* Load the map chunk's modules dynamically — this is what pulls the engine
     * (and leaflet with it) into the browser's cache on hover. */
    const [
      { BOTW_MARKER_FILES, BOTW_MAP_GEOMETRY, JSON_VER },
      { create: createCRS },
      leaflet,
    ] = await Promise.all([
      import("./botw"),
      import("./common/ZDCRS"),
      import("leaflet"),
    ]);

    const base = import.meta.env.BASE_URL;
    const jobs: Promise<unknown>[] = [
      ...BOTW_MARKER_FILES.map((file) =>
        fetch(`${base}botw/markers/${file}?v=${JSON_VER}`).catch(() => {})
      ),
      ...defaultViewTileUrls(
        BOTW_MAP_GEOMETRY,
        createCRS(
          BOTW_MAP_GEOMETRY.mapSizePixels,
          BOTW_MAP_GEOMETRY.tileSizePixels
        ),
        leaflet.latLng
      ).map((url) => fetch(url).catch(() => {})),
    ];
    await Promise.allSettled(jobs);
  })();
}