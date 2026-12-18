import { DomEvent, DomUtil, Popup } from "leaflet";
import type { WikiConnector } from "./WikiConnector";
import { faCheck } from "@fortawesome/free-solid-svg-icons/faCheck";
import { faCircleNotch } from "@fortawesome/free-solid-svg-icons/faCircleNotch";
import { faEdit } from "@fortawesome/free-solid-svg-icons/faEdit";
import { faExclamationCircle } from "@fortawesome/free-solid-svg-icons/faExclamationCircle";
import { faUndo } from "@fortawesome/free-solid-svg-icons/faUndo";
import { createFaIcon } from "./FaIcon";

/* Const object plus union type rather than an enum (the tracker's tsconfig
 * forbids non-erasable runtime syntax). */
const ContentState = {
  Initial: 0,
  Loading: 1,
  Loaded: 2,
  Error: 3,
} as const;
type ContentState = (typeof ContentState)[keyof typeof ContentState];

/* Shape of the wiki API's action=parse responses, the only part of them the
 * popup reads. */
interface ParseQueryResponse {
  parse?: {
    text?: {
      ["*"]?: string;
    };
  };
}

export interface Options extends L.PopupOptions {
  id: string;
  name: string;
  link?: string;
  /** Root-relative image shown below the title, resolved against the site
   * root — unlike Layer.icon, which lives under the map's own icons
   * directory. The Link's Awakening entry attaches the collection tabs'
   * per-piece thumbnail for its heart-piece and seashell pins. */
  image?: string;
  infoSource: string;
  coords?: number[];
  wiki: WikiConnector;
  linkClicked(target: string): void;
}

/**
 * Popup that opens when clicking on a marker. Contains information and controls.
 */
export class ZDPopup extends Popup {
  public myOptions: Options;
  private container: HTMLElement;
  private body: HTMLElement;
  private controls: HTMLElement;
  private contentState: ContentState = ContentState.Initial;

  private constructor(options: Options) {
    super(options);
    this.myOptions = options;

    this.container = DomUtil.create("div", "zd-popup");

    const title = DomUtil.create("h3", "zd-popup__title", this.container);
    if (options.link) {
      const link = DomUtil.create("a", "", title);
      link.setAttribute("target", "_blank");
      // The tracker does not serve the wiki — the title points at the source
      // page on zeldadungeon.net.
      link.setAttribute(
        "href",
        `https://www.zeldadungeon.net/wiki/${encodeURIComponent(options.link)}`
      );
      link.innerText = options.name;
    } else {
      title.innerText = options.name;
    }

    /* The piece's art, when the marker carries one. It lives outside the
     * body: wiki-content loading replaces the body's contents wholesale, and
     * the thumbnail must survive that (and the error state) untouched. */
    if (options.image) {
      const figure = DomUtil.create("div", "zd-popup__image", this.container);
      const img = DomUtil.create("img", "", figure);
      img.setAttribute("src", `${import.meta.env.BASE_URL}${options.image}`);
      img.setAttribute("alt", options.name);
      img.setAttribute("decoding", "async");
    }

    this.body = DomUtil.create("div", "zd-popup__body", this.container);

    function formatCoord(coord: number) {
      return `${coord < 0 ? "-" : ""}${Math.round(Math.abs(coord))
        .toString()
        .padStart(4, "0")}`;
    }

    if (options.coords != undefined) {
      const footer = DomUtil.create("div", "zd-popup__footer", this.container);
      const lng = DomUtil.create("span", "zd-popup__coordinate", footer);
      lng.title = "Longitude (increases toward the east)";
      lng.innerText = formatCoord(options.coords[0]);
      const lat = DomUtil.create("span", "zd-popup__coordinate", footer);
      lat.title = "Latitude (increases toward the north)";
      lat.innerText = formatCoord(options.coords[1]);
      const elv = DomUtil.create("span", "zd-popup__coordinate", footer);
      elv.title = "Elevation (increases toward the sky)";
      elv.innerText = formatCoord(options.coords[2]);
    }

    this.controls = DomUtil.create("div", "zd-popup__controls", this.container);

    const completeButton = DomUtil.create(
      "a",
      "zd-popup__control zd-popup__control--complete",
      this.controls
    );
    completeButton.appendChild(
      createFaIcon(faCheck, { title: "Mark completed" })
    );
    DomEvent.addListener(completeButton, "click", () => {
      this.myOptions.wiki.complete(this.myOptions.id);
      this.markCompleted();
      this.fire("complete");
    });

    const uncompleteButton = DomUtil.create(
      "a",
      "zd-popup__control zd-popup__control--uncomplete",
      this.controls
    );
    uncompleteButton.appendChild(
      createFaIcon(faUndo, { title: "Mark not completed" })
    );
    DomEvent.addListener(uncompleteButton, "click", () => {
      this.myOptions.wiki.uncomplete(this.myOptions.id);
      this.markUncompleted();
      this.fire("uncomplete");
    });

    const linkParts =
      options.link && options.link !== "" ? options.link.split("#") : [];
    const editLink =
      options.infoSource === "summary" || options.infoSource === "section"
        ? options.wiki.getEditLink(linkParts[0]) // just strip the anchor
        : options.infoSource === "mapns"
        ? options.wiki.getMapEditLink(options.id) // Map:Game Title/markerid
        : options.infoSource === "mappage" && linkParts[1]
        ? options.wiki.getEditLink(`Map:${linkParts[0]}/${linkParts[1]}`) // deprecated
        : options.infoSource === "mappage"
        ? options.wiki.getEditLink(`Map:${linkParts[0]}`) // deprecated
        : linkParts[0]; // just strip the anchor

    if (editLink) {
      const editButton = DomUtil.create(
        "a",
        "zd-popup__control zd-popup__control--edit",
        this.controls
      );
      editButton.setAttribute("target", "_blank");
      editButton.setAttribute("href", editLink);
      editButton.appendChild(createFaIcon(faEdit, { title: "Edit" }));
    }

    this.setContent(this.container);
  }

  public static create(options: Options): ZDPopup {
    if (options.autoPan == undefined) {
      options.autoPan = true;
    }
    /* Popups carrying a piece thumbnail are sized around the art: the image
     * fills the popup's content width, but a percentage-width image does not
     * widen the popup on its own — Leaflet measures the popup to its narrowest
     * content (the title) and clamps it between minWidth and maxWidth, so
     * without a floor the thumbnail collapses to the title's width. The floor
     * gives the art a comfortable size; art-free popups keep the compact
     * defaults. (The LA thumbnails are shot in a 400x225 frame, map/
     * la-thumbs.ts.) */
    if (options.minWidth == undefined) {
      options.minWidth = options.image ? 360 : 100;
    }
    if (options.maxWidth == undefined) {
      options.maxWidth = options.image ? 420 : 300;
    }

    return new ZDPopup(options);
  }

  public loadDynamicContent(): void {
    // Don't load if there's nothing to load or it's already loaded
    if (
      !this.myOptions.infoSource ||
      this.contentState !== ContentState.Initial
    ) {
      return;
    }

    // Wiki content fetching is deferred (the tracker does not proxy the
    // wiki's page API yet); the popup shows the marker's title, controls, and
    // coordinates, and the title links out to the wiki page.
    if (!this.myOptions.wiki.wikiContent) {
      return;
    }

    if (this.myOptions.infoSource === "temp") {
      this.loadContent(
        "This marker was contributed on ZD Wiki. We are working to verify its coordinates and assign the correct icon."
      );

      return;
    }

    const linkParts =
      this.myOptions.link && this.myOptions.link !== ""
        ? this.myOptions.link.split("#")
        : [];
    if (this.myOptions.infoSource === "summary") {
      const query = this.myOptions.wiki.getPageSummary(linkParts[0]);
      this.loadContentFromQuery(query);
    } else if (this.myOptions.infoSource === "section") {
      this.loadContentFromSection(
        linkParts[0],
        this.myOptions.id.match(/^Seed\d{3}$/)
          ? `${this.myOptions.id}summary`
          : linkParts[1] || "summary"
      );
    } else if (this.myOptions.infoSource === "mapns") {
      const query = this.myOptions.wiki
        .getMapPageContent(this.myOptions.id)
        .catch((reason) => {
          if (reason == "missingtitle") {
            return this.myOptions.wiki.getPageSummary(linkParts[0]);
          } else {
            throw reason;
          }
        });
      this.loadContentFromQuery(query);
    } else if (this.myOptions.infoSource === "mappage") {
      this.loadContentFromMapPage(linkParts[0], linkParts[1]);
    } else if (this.myOptions.infoSource) {
      const query = this.myOptions.wiki.getPageSummary(
        this.myOptions.infoSource
      );
      this.loadContentFromQuery(query);
    }
  }

  public markCompleted(): void {
    DomUtil.addClass(this.controls, "zd-popup__controls--completed");
  }

  public markUncompleted(): void {
    DomUtil.removeClass(this.controls, "zd-popup__controls--completed");
  }

  // TODO deprecate (migrate botw koroks)
  public loadContentFromSection(pageTitle: string, sectionName: string): void {
    const textToParse = encodeURIComponent(
      `{{#vardefine:gsize|300}}{{#vardefine:galign|left}}{{#vardefine:gpad|0}}{{#vardefine:square|false}}{{#lst:${pageTitle}|${sectionName}}}`
    );
    const query = this.myOptions.wiki
      .query<ParseQueryResponse>(
        `action=parse&prop=text&contentmodel=wikitext&text=${textToParse}`
      )
      .then((result) => {
        // TODO move result parsing to WikiConnector and add typing
        let content = result.parse?.text?.["*"] ?? "";
        content = content.replace(/\s*<!--[\s\S]*-->\s*/g, "");
        if (content.match(/page does not exist/)) {
          content = content.replace(
            `>${pageTitle}</a>`,
            ">Create this article</a>"
          );
        }
        return content;
      });
    this.loadContentFromQuery(query);
  }

  // TODO deprecate (migrate botw quests and stables)
  public loadContentFromMapPage(pageTitle: string, subpage: string): void {
    // first try Map: namespace
    let fullPageTitle = subpage
      ? `Map:${pageTitle}/${subpage}`
      : `Map:${pageTitle}`;
    const query = this.myOptions.wiki
      .query<ParseQueryResponse>(
        `action=parse&page=${encodeURIComponent(fullPageTitle)}`
      )
      .then((result) => {
        // TODO move result parsing to WikiConnector and add typing
        const content = result.parse?.text?.["*"];
        if (content && !content.includes("redirectMsg")) {
          return content;
        } else {
          // fall back to subpage
          fullPageTitle = subpage
            ? `${pageTitle}/Map/${subpage}`
            : `${pageTitle}/Map`;
          return (
            this.myOptions.wiki
              .query<ParseQueryResponse>(
                `action=parse&page=${encodeURIComponent(fullPageTitle)}`
              )
              .then((result) => {
                return result.parse?.text?.["*"] || "";
              })
          );
        }
      });
    this.loadContentFromQuery(query);
  }

  private loadContentFromQuery(query: Promise<string>): Promise<void> {
    this.startLoading();
    return query
      .then(this.loadContent.bind(this))
      .catch(this.showError.bind(this));
  }

  private startLoading(): void {
    this.contentState = ContentState.Loading;
    const loading = DomUtil.create(
      "div",
      "zd-popup__loading-indicator",
      this.body
    );
    loading.appendChild(
      createFaIcon(faCircleNotch, {
        classes: ["fa-spin", "fa-3x", "fa-fw"],
      })
    );
  }

  private loadContent(content: string): void {
    this.body.innerHTML = content;
    const internalLinks = this.body.getElementsByClassName("internal-link");
    for (let i = 0; i < internalLinks.length; ++i) {
      const link = internalLinks[i] as HTMLElement;
      DomEvent.addListener(link, "click", () => {
        const id = link.getAttribute("data-target");
        if (id) {
          this.myOptions.linkClicked(id);
        }
      });
    }
    this.setContent(this.container); // force it to resize and recenter
    this.contentState = ContentState.Loaded;
  }

  private showError(ex: Error): void {
    console.log(ex);
    this.contentState = ContentState.Error;
    DomUtil.empty(this.body);
    const error = DomUtil.create("div", "zd-popup__error-indicator", this.body);
    error.appendChild(
      createFaIcon(faExclamationCircle, { classes: ["fa-3x", "fa-fw"] })
    );
    const message = DomUtil.create("p", "", this.body);
    message.innerHTML = "Failed to load content";
  }
}
