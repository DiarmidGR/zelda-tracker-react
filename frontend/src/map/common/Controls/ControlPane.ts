import { DomEvent, DomUtil } from "leaflet";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { createFaIcon } from "../FaIcon";

export interface Options {
  /** FontAwesome icon, rendered inline as SVG. Mutually exclusive with `icon`. */
  faIcon?: IconDefinition;
  /** Image URL used as the button's background image. Mutually exclusive with `faIcon`. */
  icon?: string;
  title: string;
}

/**
 * A pane that's attached to the control dock. Also defines the control's icon.
 */
export class ControlPane {
  protected container: HTMLElement;
  private button: HTMLElement;

  protected constructor(options: Options) {
    this.button = DomUtil.create("div", "zd-control__button");
    if (options.faIcon) {
      this.button.appendChild(createFaIcon(options.faIcon));
    } else if (options.icon) {
      this.button.style.backgroundImage = `url('${options.icon}')`;
    }
    this.button.title = options.title;
    DomEvent.disableClickPropagation(this.button);
    DomEvent.disableScrollPropagation(this.button);

    this.container = DomUtil.create("div", "zd-control__pane");
  }

  public getButton(): HTMLElement {
    return this.button;
  }

  public getPane(): HTMLElement {
    return this.container;
  }

  public open(): void {
    DomUtil.addClass(this.button, "selected");
    DomUtil.addClass(this.container, "visible");
  }

  public close(): void {
    DomUtil.removeClass(this.button, "selected");
    DomUtil.removeClass(this.container, "visible");
  }
}
