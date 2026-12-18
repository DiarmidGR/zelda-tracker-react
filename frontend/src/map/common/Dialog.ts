import { Control, DomEvent, DomUtil } from "leaflet";
import type { ZDMap } from "./ZDMap";
import "leaflet-control-window";
import "leaflet-control-window/src/L.Control.Window.css";

/* Minimal typing for the leaflet-control-window plugin, which ships no type
 * declarations: the dialog is a Control with content/show/hide. */
interface ControlWindow {
  content(html: string): void;
  show(): void;
  hide(): void;
  /** Places the dialog so its root's top-left lands at the given point. */
  showOn(point: [number, number]): void;
  /** Plugin-internal dialog root (`.leaflet-control-window`); read to size it. */
  readonly _container: HTMLElement;
}

interface ControlWindowConstructor {
  new (
    map: L.Map,
    options: { modal?: boolean; closeButton?: boolean }
  ): ControlWindow;
}

/**
 * Wrapper for leaflet-control-window to show modal dialogs in a promise-friendly way
 */
export class Dialog {
  private dialog: ControlWindow;

  constructor(map: ZDMap) {
    const { Window } = Control as unknown as {
      Window: ControlWindowConstructor;
    };
    this.dialog = new Window(map, {
      modal: true,
      closeButton: false,
    });
  }

  public async showDialog(prompt: string, actions: string[]): Promise<string> {
    const dialog = this.dialog;

    return new Promise((resolve: (value: string) => void) => {
      dialog.content(
        `<p>${prompt}</p>${actions
          .map(
            (a) =>
              `<button id="dialog-action-${a
                .toLowerCase()
                .replace(" ", "")}">${a}</button><br />`
          )
          .join("")}`
      );
      actions.forEach((a) => {
        DomEvent.addListener(
          DomUtil.get(
            `dialog-action-${a.toLowerCase().replace(" ", "")}`
          ) as HTMLElement,
          "click",
          () => {
            dialog.hide();
            resolve(a);
          }
        );
      });
      dialog.show();
      this.centerOnViewport();
    });
  }

  /**
   * The plugin centres its dialog on the *map container's* rect, which for an
   * embedded map lands it off-screen — and its vertical branch double-counts the
   * container's top offset. The wrapper is a fixed full-viewport overlay (see
   * style.scss), so the dialog's viewport box is `margin + translate`; centre that
   * box on the viewport and subtract the dialog's own margin to compensate.
   */
  private centerOnViewport(): void {
    const dialog = this.dialog;
    const root = dialog._container;
    const style = getComputedStyle(root);
    const marginLeft = parseFloat(style.marginLeft) || 0;
    const marginTop = parseFloat(style.marginTop) || 0;
    const x = (window.innerWidth - root.offsetWidth) / 2 - marginLeft;
    const y = (window.innerHeight - root.offsetHeight) / 2 - marginTop;
    dialog.showOn([x, y]);
  }
}