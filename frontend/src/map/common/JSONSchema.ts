import type { LatLngTuple } from "leaflet";

export interface Category {
  name: string;
  link?: string;
  source: string;
  layers: Layer[];
}

export interface Layer {
  name?: string;
  link?: string;
  minZoom?: number;
  maxZoom?: number;
  icon?: { url: string; width: number; height: number };
  showLabelForZoomLevel?: number;
  markers: Marker[];
}

export interface Marker {
  coords: LatLngTuple;
  zoomAdjustedCoords?: { [zoom: number]: LatLngTuple };
  elv?: number;
  id: string;
  name: string;
  link: string;
  path?: LatLngTuple[];
  tags?: string[];
  /** Root-relative image the popup shows above its controls, resolved against
   * the site root — unlike Layer.icon, which lives under the map's own icons
   * directory. The Link's Awakening entry attaches the collection tabs'
   * per-piece thumbnail here for its heart-piece and seashell pins. */
  image?: string;
}

export interface ObjectCategory {
  name: string;
  markerCoords: LatLngTuple[];
}
