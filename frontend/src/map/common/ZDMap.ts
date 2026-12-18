/* Base class for all Zelda maps — ported from the Zelda Dungeon maps project
 * (src/common/ZDMap.ts) with three adaptations for the tracker:
 *  - create() takes the container element instead of the hardcoded "#map"
 *    page element, so React can mount the map into any node;
 *  - the map state is no longer mirrored into the URL (?z/x/y query params
 *    pushed with history.pushState) — the tracker routes by hash and owns
 *    the URL;
 *  - the account and completion connection runs against the tracker's own
 *    backend (options.progressCollectionId names the progress collection the
 *    map's markers sync under); fetching popup content from the wiki is
 *    still deferred (options.wikiContent). */
import * as ZDCRS from "./ZDCRS";
import { LatLngBounds, Map, Point } from "leaflet";
import { ObjectsControl } from "./Controls/ObjectsControl";
import type { Options as ObjectsControlOptions } from "./Controls/ObjectsControl";
import { ControlDock } from "./Controls/ControlDock";
import { Dialog } from "./Dialog";
import { FilterControl } from "./Controls/FilterControl";
import type { ICategory } from "./ICategory";
import { LayersControl } from "./Controls/LayersControl";
import { LocalStorage } from "./LocalStorage";
import { MapLayer } from "./MapLayer";
import { SearchControl } from "./Controls/SearchControl";
import { SettingsControl } from "./Controls/SettingsControl";
import { ToastControl } from "./ToastControl";
import { WikiConnector, type CompletionListener } from "./WikiConnector";
import type { ZDMarker } from "./ZDMarker";
import { ZoomControl } from "./Controls/ZoomControl";
import type { ZDHandler } from "./Handlers/ZDHandler";

export interface ZDMapOptions extends L.MapOptions {
  directory: string;
  gameTitle: string;
  mapSizePixels: number;
  mapSizeCoords?: number;
  tileSizePixels: number;
  /** The progress collection id the tracker backend stores this map's marker
   * completions under (lib/sync.ts wire format). Defaults to
   * "<directory>-map". */
  progressCollectionId?: string;
  /** Fetch popup description text from the wiki's page API. Deferred: the
   * tracker does not proxy wiki content yet, so popups show the marker's own
   * details and the title links out to the wiki page instead. */
  wikiContent?: boolean;
  /** Called when a visitor completes, un-completes, or clears markers through
   * the wiki connector's user-action paths (the popup buttons, the settings
   * wipe). The restore path and the reconciliation dialogs deliberately do
   * not fire it: they re-apply data the visitor already chose, and mirroring
   * them would re-push progress the visitor may have just deleted. The
   * Link's Awakening entry uses this to mirror marker completions onto the
   * collection tabs (lib/la-map-sync.ts). */
  onCompletionChange?: CompletionListener;
}

/**
 * Base class for all Zelda maps
 */
export class ZDMap extends Map {
  // BUGBUG refactor to avoid having to suppress null checking
  public wiki!: WikiConnector;
  public directory: string;
  private tileSize: number;
  private bounds: LatLngBounds;
  private layers: MapLayer[] = [];
  private filterControl?: FilterControl;
  private settingsControl?: SettingsControl;
  private layersControl?: LayersControl;
  private toastControl = new ToastControl();

  private constructor(
    element: HTMLElement,
    directory: string,
    tileSize: number,
    bounds: LatLngBounds,
    options?: L.MapOptions
  ) {
    super(element, options);
    this.directory = directory;
    this.tileSize = tileSize;
    this.bounds = bounds;
  }

  public static create(container: HTMLElement, options: ZDMapOptions): ZDMap {
    const maxZoom = Math.round(
      Math.log(options.mapSizePixels / options.tileSizePixels) * Math.LOG2E
    );
    if (options.maxZoom == undefined) {
      options.maxZoom = maxZoom;
    }
    if (options.zoom == undefined) {
      options.zoom = maxZoom - 2;
    }

    const crs = ZDCRS.create(
      options.mapSizeCoords ?? options.mapSizePixels,
      options.tileSizePixels
    );
    options.crs = crs;

    const bounds = new LatLngBounds(
      crs.pointToLatLng(new Point(0, options.mapSizePixels), maxZoom),
      crs.pointToLatLng(new Point(options.mapSizePixels, 0), maxZoom)
    );
    options.maxBounds = bounds.pad(0.5);

    options.zoomControl = false; // using a custom zoom control instead
    options.attributionControl = false;

    const map = new ZDMap(
      container,
      options.directory,
      options.tileSizePixels,
      bounds,
      options
    );
    // zd-map-root scopes the map's stylesheet; zd-map-<directory> lets a
    // game's entry add its own tweaks (e.g. BotW's location-label font).
    map.getContainer().classList.add("zd-map-root", `zd-map-${options.directory}`);

    const dialog = new Dialog(map);
    map.wiki = new WikiConnector(
      options.directory,
      options.gameTitle,
      options.progressCollectionId ?? `${options.directory}-map`,
      dialog.showDialog.bind(dialog),
      map.toastControl.showNotification.bind(map.toastControl),
      options.wikiContent ?? false,
      options.onCompletionChange
    );

    map.on("zoomend", function () {
      map.layers.forEach((l) => l.updateZoom(map.getZoom()));
    });

    map.on("click", (e) => {
      map.panTo(e.latlng);
    });

    return map;
  }

  public addMapLayer(
    layerName = "Default",
    tilePath: string | undefined = undefined,
    layerIdEnabled?: string,
    selected = true
  ): MapLayer {
    const layer = new MapLayer(
      this,
      layerName,
      tilePath,
      layerIdEnabled,
      this.tileSize,
      this.getMaxZoom(),
      this.bounds
    );
    layer.updateZoom(this.getZoom());
    this.addLayer(layer);
    this.layers.push(layer);
    if (selected) {
      layer.show();
    }

    return layer;
  }

  public addControls(
    tags: string[] = [],
    objectCategories: ObjectsControlOptions[] = [],
    handlers: ZDHandler[] = []
  ): void {
    const settingsStore = LocalStorage.getStore(this.directory, "settings");
    const controls = new ControlDock(settingsStore);
    controls.addTo(this);

    // Search
    controls.addControl(
      new SearchControl(this.layers, (m, l) => this.focusOn(m, l))
    );

    // Filter
    this.filterControl = new FilterControl(this.layers, settingsStore);
    controls.addControl(this.filterControl, true);

    // Objects
    if (objectCategories.length > 0) {
      for (const cat of objectCategories) {
        cat.icon = `${import.meta.env.BASE_URL}${this.directory}/icons/${
          cat.icon
        }.png`;
        cat.directory = this.directory;
        controls.addControl(
          new ObjectsControl(cat, settingsStore, (selectedObjects) =>
            this.layers.forEach((l) => l.updateSelectedObjects(selectedObjects))
          )
        );
      }
    }

    // Settings
    tags.push("Completed");
    this.settingsControl = new SettingsControl(
      this.wiki,
      settingsStore,
      this.layers,
      tags,
      handlers,
      controls
    );
    controls.addControl(this.settingsControl);

    // Layers
    if (this.layers.length > 1) {
      this.layersControl = new LayersControl({
        layers: this.layers,
      });
      controls.addLayers(this.layersControl);
    }

    // Zoom
    const zoomControl = new ZoomControl({
      minZoom: this.getMinZoom(),
      maxZoom: this.getMaxZoom(),
      initialZoom: this.getZoom(),
      zoomIn: () => this.zoomIn(),
      zoomOut: () => this.zoomOut(),
    });
    controls.addZoom(zoomControl);
    this.on("zoomend zoomlevelschange", () => {
      zoomControl.setZoom(this.getZoom());
    });

    this.toastControl.addTo(this);
  }

  public addLegend(categories: ICategory[] = [], group?: string): void {
    for (const category of categories) {
      this.filterControl?.addCategory(category, group);
    }
  }

  public async initializeWikiConnector(): Promise<void> {
    await this.wiki.getLoggedInUser();
    if (this.settingsControl && this.wiki.user) {
      this.settingsControl.login(this.wiki.user.name);
    }

    // load marker completion from wiki into marker layers
    const completedMarkers = await this.wiki.getCompletedMarkers();
    for (let i = 0; i < completedMarkers.length; ++i) {
      for (const layer of this.layers) {
        const marker = layer.getMarkerById(completedMarkers[i]);
        if (marker) {
          marker.complete();
          break;
        }
      }
    }
  }

  // TODO move this whole function to MapLayer
  public addMarker(marker: ZDMarker, _layer: MapLayer): void {
    marker.on("internallinkclicked", (event) => {
      this.navigateToMarkerById(
        (event as unknown as { linkTarget: string }).linkTarget
      );
    });
    marker.handleZoom(this.getZoom());
  }

  public navigateToMarkerById(id: string): void {
    // TODO get (or set?) active layer
    for (const layer of this.layers) {
      const marker = layer.getMarkerById(id);
      if (marker) {
        this.focusOn(marker, layer);
        break;
      }
    }
  }

  public showNotification(message: string): void {
    this.toastControl.showNotification(message);
  }

  private focusOn(marker: ZDMarker, layer: MapLayer): void {
    this.filterControl?.reset();
    this.layersControl?.selectLayer(layer.layerName);
    this.setView(
      marker.getLatLng(),
      Math.max(marker.getMinZoom(), this.getZoom())
    );
    layer.openPopupWhenLoaded(marker);
  }
}