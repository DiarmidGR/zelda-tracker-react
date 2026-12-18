import { flushQueue, queueDelta } from "../../lib/sync";
import { LocalStorage } from "./LocalStorage";

const LOCAL =
  location.hostname === "localhost" || location.hostname === "127.0.0.1";

export interface User {
  id: number;
  name: string;
}

interface ParseResponse {
  parse: {
    text: {
      ["*"]: string;
    };
  };
}

interface PagePropsQueryReponse {
  query: {
    pages: {
      [pageId: string]: {
        pageprops: {
          description: string;
        };
      };
    };
  };
}

interface ErrorResponse {
  error: {
    code: string;
    info: string;
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- by design of type guard
function responseIsError(response: any): response is ErrorResponse {
  return response && response.error && response.error.code != undefined;
}

/** What a visitor did to a marker's completion state through one of the
 * connector's user-action paths (the popup buttons, the settings wipe). The
 * `clear` variant carries every marker id the wipe removed: the device's own
 * completions, plus the account's rows when the connector could read them.
 * The restore path and the reconciliation dialogs deliberately do not report:
 * they re-apply data the visitor already chose, and mirroring them would
 * re-push progress the visitor may have just deleted. */
export type CompletionChange =
  | { kind: "complete"; marker: string }
  | { kind: "uncomplete"; marker: string }
  | { kind: "clear"; markers: string[] };

export type CompletionListener = (change: CompletionChange) => void;

/**
 * Connector for everything a map keeps about a visitor, in two halves.
 *
 * The account and marker completions run against the tracker's own backend
 * (/api/auth/me, /api/progress) — the same per-item delta sync the collection
 * tracker uses (lib/sync.ts), with this map's markers under one progress
 * collection id. Signed out (or with no backend reachable), completions live
 * in localStorage exactly as the local-only port did, and marking one offers
 * the visitor the sign-in door.
 *
 * The wiki's read API still points at zeldadungeon.net for edit links, and
 * can fetch popup page content when enabled (ZDMapOptions.wikiContent) —
 * that integration is deferred, so BotW runs with it off.
 */
export class WikiConnector {
  public user?: User;
  /* Whether popup descriptions are fetched from the wiki's page API. Off for
   * now: the tracker does not proxy wiki content yet, so popups show the
   * marker's own details and the title links out to the wiki page. */
  public readonly wikiContent: boolean;
  private completionStore: LocalStorage;

  private gameTitle: string;
  /* The progress collection id the tracker backend stores this map's
   * completions under — one row per completed marker. */
  private collectionId: string;
  private showDialog: (prompt: string, actions: string[]) => Promise<string>;
  private showNotification: (message: string) => void;
  /* Optional mirror of user completion actions (ZDMapOptions.onCompletion-
   * Change) — the Link's Awakening entry uses it to keep the collection tabs
   * in step with the map's markers. */
  private onCompletionChange?: CompletionListener;

  constructor(
    mapid: string,
    gameTitle: string,
    collectionId: string,
    showDialog: (prompt: string, actions: string[]) => Promise<string>,
    showNotification: (message: string) => void,
    wikiContent = false,
    onCompletionChange?: CompletionListener
  ) {
    this.gameTitle = gameTitle;
    this.collectionId = collectionId;
    this.showDialog = showDialog;
    this.showNotification = showNotification;
    this.wikiContent = wikiContent;
    this.onCompletionChange = onCompletionChange;
    // The device's own completions, under the map's directory name — the
    // same store the local-only port used, so guest progress survives.
    this.completionStore = LocalStorage.getStore(mapid, "completion");
  }

  /* ------------------------------------------------------------------ *
   * Wiki read API (zeldadungeon.net)                                    *
   * ------------------------------------------------------------------ */

  public async getPageContent(pageTitle: string): Promise<string> {
    const response = await this.query<ParseResponse | ErrorResponse>(
      `action=parse&page=${encodeURIComponent(pageTitle)}`
    );

    if (responseIsError(response)) {
      throw response.error.code;
    }

    return response?.parse?.text["*"] || "";
  }

  public async getMapPageContent(subpage: string): Promise<string> {
    return await this.getPageContent(`Map:${this.gameTitle}/${subpage}`);
  }

  public async getPageSummary(pageTitle: string): Promise<string> {
    const response = await this.query<PagePropsQueryReponse>(
      `action=query&prop=pageprops&titles=${encodeURIComponent(pageTitle)}`
    );

    const pageId = Object.keys(response.query.pages)[0];
    const page = response.query.pages[pageId];
    return pageId === "-1" || !page.pageprops || !page.pageprops.description
      ? ""
      : `<p>${page.pageprops.description}</p>`;
  }

  public getEditLink(pageTitle: string): string {
    return `https://www.zeldadungeon.net/wiki/index.php?action=edit&title=${encodeURIComponent(pageTitle)}`;
  }

  public getMapEditLink(subpage: string): string {
    return this.getEditLink(`Map:${this.gameTitle}/${subpage}`);
  }

  /* ------------------------------------------------------------------ *
   * Account + completion: the tracker's backend                         *
   * ------------------------------------------------------------------ */

  /** Who is signed in, if anyone. A missing or failing backend reads as
   * guest — the same quiet fallback lib/sync.ts makes for a static preview. */
  public async getLoggedInUser(): Promise<void> {
    try {
      const response = await fetch("/api/auth/me");
      if (!response.ok) return; // 401 guest — or no backend at all
      const data = (await response.json()) as {
        user?: { id: number; email: string };
      };
      if (data && data.user) {
        this.user = { id: data.user.id, name: data.user.email };
      }
    } catch {
      /* backend unreachable: guest mode stands */
    }
  }

  /** The account's completed markers for this map, straight from the
   * progress endpoint — the same pull the collection sync makes. */
  private async getServerCompletion(): Promise<string[]> {
    const response = await fetch("/api/progress");
    if (!response.ok) throw new Error(`progress pull failed: ${response.status}`);
    const data = (await response.json()) as {
      progress?: Record<string, unknown>;
    };
    const rows =
      data && data.progress ? data.progress[this.collectionId] : undefined;
    return Array.isArray(rows) ? rows.map(String) : [];
  }

  /** Send completions up as per-item deltas. queueDelta parks them in the
   * persistent sync queue (lib/sync.ts), so an offline visitor loses nothing
   * and the flush retries on the next change or page load. */
  private uploadCompletion(markers: string[]): void {
    for (const marker of markers) {
      queueDelta(this.collectionId, marker, true);
    }
    flushQueue();
  }

  /** The completions to apply to the markers: the account's when signed in
   * (reconciled with anything this device holds locally), the device's own
   * when not. The reconciliation dialogs are ported from the original. */
  public async getCompletedMarkers(): Promise<string[]> {
    const localCompletion = this.completionStore
      .getAllKeys()
      .filter((k) => this.completionStore.getItem<boolean>(k) === true);

    if (!this.user) {
      // not signed in: this device's completions stand, and marking one
      // offers the sign-in door
      return localCompletion;
    }

    let serverCompletion: string[];
    try {
      serverCompletion = await this.getServerCompletion();
    } catch {
      // offline or backend down: the device's completions stand for now
      this.showNotification(
        "Could not load your account's completion data; showing this device's completions."
      );
      return localCompletion;
    }

    if (localCompletion.length > 0 && serverCompletion.length > 0) {
      const actionReplace = "Replace account data with local data";
      const actionMerge = "Merge data to account";
      const actionDelete = "Delete local data";
      const actionLogout = "Logout and keep local data";
      const localSingle = localCompletion.length === 1;
      const serverSingle = serverCompletion.length === 1;
      const action = await this.showDialog(
        `This device has ${localCompletion.length} completed marker${
          localSingle ? "" : "s"
        }, but your account already has ${
          serverCompletion.length
        } completed marker${serverSingle ? "" : "s"}. What would you like to do with the local data? If you choose to logout, you can sign in anytime from the settings menu on the left.`,
        [actionReplace, actionMerge, actionDelete, actionLogout]
      );

      if (action === actionLogout) {
        this.logout();

        return [];
      }

      if (action === actionReplace) {
        serverCompletion = localCompletion;
      }

      if (action === actionMerge) {
        const merged = {} as { [key: string]: boolean };
        for (const marker of localCompletion) {
          merged[marker] = true;
        }
        for (const marker of serverCompletion) {
          merged[marker] = true;
        }

        serverCompletion = Object.keys(merged);
      }

      if (action === actionReplace || action === actionMerge) {
        this.uploadCompletion(serverCompletion);
      }

      this.completionStore.clear();

      return serverCompletion;
    } else if (localCompletion.length > 0) {
      const actionReplace = "Upload to account";
      const actionLogout = "Logout and keep local data";
      const single = localCompletion.length === 1;
      const action = await this.showDialog(
        `This device has ${localCompletion.length} completed marker${
          single ? "" : "s"
        }. Would you like to upload ${
          single ? "it" : "them"
        } to your account? If you choose to logout, you can sign in anytime from the settings menu on the left.`,
        [actionReplace, actionLogout]
      );

      if (action === actionLogout) {
        this.logout();

        return [];
      }

      this.uploadCompletion(localCompletion);
      // The sync queue holds the upload until it lands, so the completion
      // store can rest — the account (or the queue) carries it from here.
      this.completionStore.clear();

      return localCompletion;
    } else {
      return serverCompletion;
    }
  }

  /** Mark one marker completed: the account takes a delta when signed in;
   * otherwise this device's store does. Guests are not prompted with a
   * sign-in door — the settings menu and header still offer it, and local
   * completions reconcile to the account on a later sign-in. The mirror
   * (when wired) hears about the action either way. */
  public async complete(marker: string): Promise<void> {
    if (this.user) {
      queueDelta(this.collectionId, marker, true);
      flushQueue();
    } else {
      this.completionStore.setItem(marker, true);
    }
    this.onCompletionChange?.({ kind: "complete", marker });
  }

  public async uncomplete(marker: string): Promise<void> {
    if (this.user) {
      queueDelta(this.collectionId, marker, false);
      flushQueue();
    } else {
      this.completionStore.setItem(marker, false);
    }
    this.onCompletionChange?.({ kind: "uncomplete", marker });
  }

  /** Wipe the completions: the device's store, and — signed in — every row
   * the account holds for this map, matching the original's server-side
   * clear, which knows about markers this session never saw. The mirror
   * hears the full set of ids the wipe removed. */
  public async clearCompletion(): Promise<void> {
    /* Capture the device's completions before the wipe: they are part of
     * what the clear removes, and the mirror reports them. */
    const localCompletion = this.completionStore
      .getAllKeys()
      .filter((k) => this.completionStore.getItem<boolean>(k) === true);
    this.completionStore.clear();
    if (!this.user) {
      this.onCompletionChange?.({ kind: "clear", markers: localCompletion });
      return;
    }

    let serverCompletion: string[];
    try {
      serverCompletion = await this.getServerCompletion();
    } catch {
      this.showNotification(
        "Could not reach the server to clear your completion data. Please try again."
      );
      // The device's store is already cleared; report what the visitor wiped
      // even though the account's rows could not be read.
      this.onCompletionChange?.({ kind: "clear", markers: localCompletion });
      return;
    }

    for (const marker of serverCompletion) {
      queueDelta(this.collectionId, marker, false);
    }
    flushQueue();
    this.onCompletionChange?.({
      kind: "clear",
      markers: [...localCompletion, ...serverCompletion],
    });
  }

  /** The tracker's sign-in door, sent back here afterwards (?next is
   * validated to a same-site path by SignIn.tsx). */
  public login(): void {
    location.assign(
      `/signin?next=${encodeURIComponent(location.pathname + location.hash)}`
    );
  }

  /** Drop the session and head for the sign-in door — the same place the
   * tracker's own sign-out goes. */
  public async logout(): Promise<void> {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* the cookie simply stands until it expires or the next sign-out */
    }
    location.assign("/signin");
  }

  private async callApi<T>(query: string, settings?: RequestInit): Promise<T> {
    let endpoint = `/wiki/api.php?format=json&${query}`;
    if (LOCAL) {
      endpoint = `https://www.zeldadungeon.net${endpoint}&origin=${location.origin}`;
    }

    const response = await fetch(endpoint, {
      credentials: LOCAL ? "include" : "same-origin",
      ...settings,
    });

    return response.json();
  }

  public async query<ResponseType>(query: string): Promise<ResponseType> {
    return this.callApi<ResponseType>(query);
  }
}