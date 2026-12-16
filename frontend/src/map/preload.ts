/* Hover warm-up for the Breath of the Wild map.
 *
 * The map's JavaScript ships in the main bundle (MapView is a static import),
 * so there is no lazy content chunk to warm the way the eight generated games
 * have. What opening the map actually waits on is its data: the five marker
 * JSONs and the base-map tiles for the default view. Hovering the BotW tab
 * fires those same fetches here, so the browser's HTTP cache holds them by the
 * time the tab is clicked and the map's own requests are served from cache.
 *
 * Fire-and-forget and run at most once per page load; failures are silent —
 * the map's on-demand fetches will simply retry. Nothing here touches the map
 * engine; it only reads the shared geometry/manifest from botw.ts (and the
 * app's own ZDCRS) so the warmed URLs are exactly the ones the map requests. */
import { latLng } from "leaflet";
import { create as createCRS } from "./common/ZDCRS";
import { BOTW_MAP_GEOMETRY, BOTW_MARKER_FILES, JSON_VER } from "./botw";

/* The .wrap column the map fills caps its width at 1280px; the height is what
 * the page's flex column leaves between header and footer, which is not
 * knowable before the map mounts, so a representative figure stands in for it.
 * The width follows the live viewport (capped at the column), so the computed
 * range matches the tiles the default view actually requests — Leaflet's
 * one-tile keepBuffer added none at this zoom, so no slack is added here. */
const WRAP_COLUMN_MAX_WIDTH = 1280;
const REPRESENTATIVE_MAP_HEIGHT = 640;

/* The default view's tile URLs, derived from the map's own geometry and CRS so
 * they track any change to botw.ts / ZDCRS. ZDMap defaults to maxZoom - 2, and
 * maxZoom is the largest integer zoom whose tile grid still covers the map. */
function defaultViewTileUrls(): string[] {
  const { mapSizePixels, tileSizePixels, center } = BOTW_MAP_GEOMETRY;
  const maxZoom = Math.round(Math.log2(mapSizePixels / tileSizePixels));
  const zoom = maxZoom - 2;
  const crs = createCRS(mapSizePixels, tileSizePixels);
  const centerPx = crs.latLngToPoint(latLng(center[0], center[1]), zoom);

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

/** Warm the BotW map's data — the five marker JSONs and the default view's
 * tiles — so clicking its tab opens instantly. Safe to call repeatedly; the
 * first call starts the fetches and later calls are no-ops. Failures are
 * silent (the map's own load retries). */
export function preloadBotWMap(): void {
  if (warmed) return;
  warmed = true;

  const base = import.meta.env.BASE_URL;
  const jobs: Promise<unknown>[] = [
    ...BOTW_MARKER_FILES.map((file) =>
      fetch(`${base}botw/markers/${file}?v=${JSON_VER}`).catch(() => {})
    ),
    ...defaultViewTileUrls().map((url) => fetch(url).catch(() => {})),
  ];
  void Promise.allSettled(jobs);
}