/* Link's Awakening popup thumbnails.
 *
 * The heart-piece and seashell popups show the same per-piece art the
 * collection tabs render (public/hearts/...), so the map and the tabs present
 * the same collectibles the same way. The ported pins JSON carries no image
 * for them — the maps project's own marker thumbnails were not available to
 * port — so the map entry attaches one per marker id from here (map/la.ts)
 * and the popup renders it below its title (map/common/ZDPopup.ts).
 *
 * The paths follow the naming the generated collection data uses. The guard
 * test beside this module checks every derived path against the piece's own
 * `image` field in data/content/la.ts, so renamed or moved art fails the test
 * suite instead of 404ing inside the popup. */
import { pieceForMarker } from "../lib/la-map-sync";

/* Per-collection thumbnail paths: /hearts/<dir>/<prefix>-NN.jpg with NN the
 * zero-padded piece number, as the collection data names them. */
const THUMB_PATHS: Record<string, { dir: string; prefix: string }> = {
  "la-heartpieces": { dir: "la-heartpieces", prefix: "heart" },
  "la-shells": { dir: "la-shells", prefix: "seashell" },
};

/**
 * The thumbnail the marker id's collection piece wears in its popup, or null
 * when the marker is not one of the two LA collections' pins (shops, dungeons,
 * warp points, ...) — those keep an art-free popup. The id is validated
 * through the sync bridge, so a renamed marker can never point at art the
 * tracker would not recognise either.
 */
export function thumbnailForMarker(markerId: string): string | null {
  const mapped = pieceForMarker(markerId);
  if (!mapped) return null;
  const spec = THUMB_PATHS[mapped.collection.id];
  if (!spec) return null;
  const number = String(mapped.pieceId).padStart(2, "0");
  return `hearts/${spec.dir}/${spec.prefix}-${number}.jpg`;
}
