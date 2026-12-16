/* Type support for the ported map engine.
 *
 * Leaflet always publishes itself as window.L (its own noConflict comment:
 * "Always export us to window global"), and leaflet.markercluster (1.x, the
 * version the maps project ran) hangs its classes off the same global. The
 * @types/leaflet.markercluster package augments the "leaflet" module with
 * those classes, so typing the global as the leaflet module's namespace
 * covers both. */
import "leaflet.markercluster";

declare global {
  interface Window {
    L: typeof import("leaflet");
  }
}

export {};