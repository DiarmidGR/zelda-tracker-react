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
    });
  }
}