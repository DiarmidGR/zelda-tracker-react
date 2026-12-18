import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Header from './components/Header';
import Stats from './components/Stats';
import Toolbar from './components/Toolbar';
import Grid from './components/Grid';
import Lightbox from './components/Lightbox';
import Footer from './components/Footer';
import Fairy from './components/Fairy';
import BackToTop from './components/BackToTop';
import { COLLECTION_INDEX } from './data/collections';
import { loadGame, preloadGame } from './data/content/loaders';
import { preloadFirstCollection } from './data/preload';
import {
  findCollection,
  firstCollection,
  hasWorld,
  labelsOf,
  worldOptions,
} from './data/games';
import type { Collection, CollectionIndex, Piece } from './data/types';
import {
  loadCollected,
  mirrorCountSources,
  mirrorSyncedIds,
  readStore,
  rememberGame,
  rememberedGame,
  writeStore,
} from './lib/storage';
import { flushQueue, queueSyncDiff, startSync } from './lib/sync';
import { LA_MAP_SYNC_EVENT, mirrorCollectionSave } from './lib/la-map-sync';
import { cap } from './lib/text';
import { VIEW_BY_GAME, VIEW_BY_ID } from './views';

interface Filters {
  /** Raw search text; trimming/lowercasing happens at match time. */
  query: string;
  world: string;
  status: string;
}

interface User {
  email: string;
}

// The selected collection is mirrored into the URL hash (#oot-skulltulas)
// so every view can be bookmarked or shared, and the browser's own
// back/forward stack gives free navigation between selections.
function idFromHash(): string | null {
  const h = window.location.hash.replace(/^#/, '');
  return h || null;
}

function App() {
  // A hash in the URL wins over the remembered selection — a shared or
  // bookmarked link must open exactly the view it points at. Falls back to
  // the first collection when both are unset or stale; unknown ids fold
  // through findCollection's legacy map onto the explicit ones. The map
  // selection (#botw-map) is not a generated collection, so it is resolved
  // before findCollection gets a chance to fold it away.
  const [selectedId, setSelectedId] = useState(() => {
    const fromHash = idFromHash();
    // A view selection (#botw-map) is not a generated collection — accept it
    // as-is, before findCollection gets a chance to fold it away.
    if (fromHash !== null && VIEW_BY_ID.has(fromHash)) return fromHash;
    const remembered = rememberedGame();
    return findCollection(fromHash ?? remembered)?.id ?? firstCollection().id;
  });

  const activeView = VIEW_BY_ID.get(selectedId);
  const collection = findCollection(selectedId) ?? firstCollection();
  const labels = labelsOf(collection);
  const total = collection.heartPieces.length;
  const defaultIds = useMemo(() => new Set(collection.defaultIds ?? []), [collection]);

  /* Per-game content chunks, fetched lazily. The light index (collection)
   * drives the header, stats, storage, and sync with no display data at all;
   * the grid, lightbox, and search need the full piece data, which lives in
   * the selected game's chunk. Visited games are cached here, so switching
   * back to one is synchronous and only first visits pay the fetch. */
  const [content, setContent] = useState<Record<string, Collection[]>>({});
  const contentReady = collection.gameId in content;
  /* The selected collection's pieces from its game's loaded chunk. A stable
   * reference once the chunk is cached in `content`, so the grid's memoized
   * filtering does not re-run on unrelated state changes; empty while the
   * chunk is still in flight. */
  const pieces = useMemo(() => {
    const collections = content[collection.gameId];
    return collections?.find((c) => c.id === selectedId)?.heartPieces ?? [];
  }, [content, selectedId, collection.gameId]);

  const [collected, setCollected] = useState<Set<number>>(() => loadCollected(collection));
  const [filters, setFilters] = useState<Filters>({ query: '', world: 'all', status: 'all' });
  const [lightboxPiece, setLightboxPiece] = useState<Piece | null>(null);
  // Bumped on every save (and on sync reconciliation) so the header's tab
  // counts recompute from storage — a save here can move another tab's
  // count too, since synced pairs mirror between collections.
  const [saveTick, setSaveTick] = useState(0);
  const [user, setUser] = useState<User | null>(null);

  const collectionRef = useRef(collection);
  useEffect(() => {
    collectionRef.current = collection;
  }, [collection]);

  /* An import writes an authoritative collected set that must survive the
   * selection-change effect below instead of being reloaded from the store
   * (the imported file is the truth, not the old save). */
  const skipLoadRef = useRef(false);

  /* ------------------------------------------------------------------ *
   * Selection: reload progress, reset per-collection filters            *
   * ------------------------------------------------------------------ */

  useEffect(() => {
    // A view carries no collection progress of its own — no save to reload,
    // no game to remember — so only the filter reset applies.
    if (VIEW_BY_ID.has(selectedId)) {
      // eslint-disable-next-line set-state-in-effect
      setFilters((f) => ({ query: '', world: 'all', status: f.status }));
      return;
    }
    const g = findCollection(selectedId) ?? firstCollection();
    if (!skipLoadRef.current) setCollected(loadCollected(g));
    skipLoadRef.current = false;
    // The status filter (All / Collected / Remaining) is view state the
    // visitor picks once and expects to survive a collection switch. The
    // search query and world filter are per-collection, so they reset.
    // The reset is deliberately in the selection effect, not in the select
    // handler: selection also changes via hash navigation and the initial
    // mount, and every path must reset the same way.
    // eslint-disable-next-line set-state-in-effect
    setFilters((f) => ({ query: '', world: 'all', status: f.status }));
    rememberGame(g.id);
  }, [selectedId]);

  /* Load the selected game's content chunk on demand. The light index is
   * already enough to paint the header, stats, and tab counts; this effect
   * only fetches the display data the grid, lightbox, and search need.
   * Visited games stay cached, so returning to one is synchronous. */
  useEffect(() => {
    // Views ship their own data (the map under public/botw) — no content chunk.
    if (VIEW_BY_ID.has(selectedId)) return;
    const g = findCollection(selectedId) ?? firstCollection();
    if (content[g.gameId]) return;
    let cancelled = false;
    loadGame(g.gameId)
      .then((collections) => {
        if (cancelled) return;
        setContent((prev) => (prev[g.gameId] ? prev : { ...prev, [g.gameId]: collections }));
      })
      .catch(() => {
        /* The chunk failed to load (offline, bad deploy) — leave it uncached
           so reselecting the game retries; the grid keeps its loading state. */
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, content]);

  const select = useCallback((id: string) => {
    setSelectedId(id);
    const want = `#${id}`;
    if (window.location.hash !== want) window.location.hash = want;
  }, []);

  /* Warm a tab's content on hover/focus so selecting it later is instant. The
   * eight generated games warm their lazy content chunk plus the first
   * collection's artwork (the grid images the category page paints); Breath of
   * the Wild warms its lazy map chunk plus the map's marker JSONs and
   * default-view tiles — whichever view a tab owns warms through the view
   * registry. Fire-and-forget, safe to call repeatedly. */
  const handlePreload = useCallback((gameId: string) => {
    preloadGame(gameId);
    preloadFirstCollection(gameId);
    VIEW_BY_GAME.get(gameId)?.preload?.();
  }, []);

  // Back/forward jumps and hand-edited hashes. Our own writes always land
  // on the id we already selected, so the re-selection is a no-op there;
  // unknown ids fall back to the first collection and rewrite the hash. A
  // legacy spelling of the selection (#alttp) rewrites itself to the
  // explicit id (#alttp-heartpieces).
  useEffect(() => {
    const onHashChange = () => {
      const id = idFromHash();
      if (!id) return;
      // A view selection is not a generated collection — accept it as-is.
      if (VIEW_BY_ID.has(id)) {
        setSelectedId(id);
        return;
      }
      const g = findCollection(id);
      if (!g) {
        select(firstCollection().id);
        return;
      }
      const want = `#${g.id}`;
      if (window.location.hash !== want) window.location.hash = want;
      setSelectedId(g.id);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [select]);

  /* ------------------------------------------------------------------ *
   * Saving: storage is the single source of truth                       *
   * ------------------------------------------------------------------ */

  // Write the store first, then mirror the rules that derive from it:
  // synced pieces follow their partner collections, count-synced pieces
  // follow the referenced totals, the Link's Awakening collections mirror
  // onto the map's marker completions (and back), and signed-in visitors
  // queue the deltas.
  const save = useCallback((g: CollectionIndex, next: Set<number>) => {
    // The stored set before this save — the diff basis the LA map mirror
    // needs to know which markers actually changed.
    const prev = readStore(g.id);
    writeStore(g, next);
    mirrorSyncedIds(g, next);
    mirrorCountSources(g);
    mirrorCollectionSave(g, next, prev); // no-op outside Link's Awakening
    queueSyncDiff(); // no-op for guests
    flushQueue();
    setCollected(next);
    setSaveTick((t) => t + 1);
  }, []);

  /* The map-side mirror (lib/la-map-sync.ts) writes collection stores while
   * the visitor is on the map tab — no save runs there, so saveTick would
   * never move and the header's tab counts would go stale. The bridge fires
   * an event after it mirrors; bump the tick so the counts recompute. */
  useEffect(() => {
    const onMirror = () => setSaveTick((t) => t + 1);
    window.addEventListener(LA_MAP_SYNC_EVENT, onMirror);
    return () => window.removeEventListener(LA_MAP_SYNC_EVENT, onMirror);
  }, []);

  const togglePiece = useCallback(
    (id: number) => {
      const piece = collection.heartPieces.find((p) => p.id === id);
      if (!piece) return;
      // Given-by-default pieces are fixed: always collected, never toggleable.
      if (defaultIds.has(id)) return;
      // Count-synced pieces derive from another collection's total — there
      // is nothing to toggle here; the referenced collection decides.
      if (piece.countSync) return;
      const next = new Set(collected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      save(collection, next);
    },
    [collection, collected, defaultIds, save],
  );

  const markAll = useCallback(() => {
    const next = new Set(collected);
    for (const p of collection.heartPieces) {
      // Count-synced pieces derive from another collection's total and are
      // never marked by hand — "mark all" skips them, exactly like the
      // per-piece toggle refuses them.
      if (!p.countSync) next.add(p.id);
    }
    save(collection, next);
  }, [collection, collected, save]);

  const reset = useCallback(() => {
    let msg =
      `Clear all progress for ${collection.gameTitle}?` +
      ` Every ${labels.item} will be marked as not collected.`;
    if (defaultIds.size) {
      msg += ` ${cap(labels.itemPlural)} given by default stay collected.`;
    }
    if (!window.confirm(msg)) return;
    // Given-by-default pieces survive the reset — they were never progress.
    save(collection, new Set(defaultIds));
  }, [collection, labels.item, labels.itemPlural, defaultIds, save]);

  /* ------------------------------------------------------------------ *
   * Export / import                                                     *
   * ------------------------------------------------------------------ */

  const exportProgress = useCallback(() => {
    const payload = {
      app: 'hyrule-heart-tracker',
      game: collection.id,
      exported: new Date().toISOString(),
      collected: [...collected].sort((a, b) => a - b),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zelda-heart-progress-${collection.id}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [collection, collected]);

  const importProgress = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          // Only accept files this app exported — an unrelated JSON document
          // that happens to carry a "collected" array must never silently
          // overwrite progress.
          if (!parsed || parsed.app !== 'hyrule-heart-tracker') {
            throw new Error('not a tracker export');
          }
          const ids = parsed.collected;
          if (!Array.isArray(ids)) throw new Error('missing collected array');
          // Exports from the old single-game version have no game field;
          // they belong to A Link to the Past.
          const target = findCollection(parsed.game || 'alttp');
          if (!target) throw new Error('unknown game');
          const validIds = new Set(target.heartPieces.map((p) => p.id));
          const clean = [...new Set(ids.map(Number))].filter((id) => validIds.has(id));

          if (target.id !== collection.id) {
            // Importing another collection's file switches to it.
            skipLoadRef.current = true;
            select(target.id);
          }
          const next = new Set(clean);
          // Exports made before a piece became given-by-default (or any file
          // missing them) still get the defaults folded back in.
          for (const id of target.defaultIds ?? []) next.add(id);
          save(target, next);
        } catch {
          window.alert('Sorry, that file could not be read as Zelda heart progress.');
        }
      };
      reader.readAsText(file);
    },
    [collection.id, select, save],
  );

  /* ------------------------------------------------------------------ *
   * Account edge: the session and the sync reconciliation               *
   * ------------------------------------------------------------------ */

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null)) // 401 guest — the default label already fits
      .then((data) => {
        if (cancelled || !data || !data.user) return; // guest or no backend — keep the door
        setUser(data.user);
        // There is a session to reconcile with: pull/push the collection.
        startSync(() => {
          // Re-read the current collection from (possibly sync-updated)
          // storage and repaint — without disturbing search or filters the
          // visitor may have set while the sync was in flight.
          setCollected(loadCollected(collectionRef.current));
          setSaveTick((t) => t + 1);
        });
      })
      .catch(() => {
        /* Backend unreachable (static preview) — the guest default stands. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = useCallback(() => {
    fetch('/api/auth/logout', { method: 'POST' }).finally(() => {
      window.location.assign('/signin');
    });
  }, []);

  /* ------------------------------------------------------------------ *
   * Derived view state                                                  *
   * ------------------------------------------------------------------ */

  const hasWorldDimension = hasWorld(collection);
  const worlds = useMemo(() => worldOptions(collection), [collection]);

  const visiblePieces = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return pieces.filter((piece) => {
      if (hasWorldDimension && filters.world !== 'all' && piece.world !== filters.world) {
        return false;
      }
      if (filters.status === 'collected' && !collected.has(piece.id)) return false;
      if (filters.status === 'remaining' && collected.has(piece.id)) return false;
      if (q) {
        const haystack =
          `${piece.location} ${piece.conditionText} ${piece.category ?? ''} ` +
          `${piece.description ?? ''} ${piece.world ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [pieces, collected, filters, hasWorldDimension]);

  // Completion count beside each collection tab, recomputed from storage on
  // every save so tabs you are not sitting on stay truthful. saveTick is the
  // only trigger — nothing else changes what storage holds — even though the
  // callback never reads it.
  const tabCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const g of COLLECTION_INDEX) m[g.id] = loadCollected(g).size;
    return m;
    // eslint-disable-next-line exhaustive-deps
  }, [saveTick]);

  const resultText = !contentReady
    ? `Loading ${collection.gameTitle}…`
    : visiblePieces.length === total
      ? `Showing all ${total} ${labels.itemPlural}`
      : `Showing ${visiblePieces.length} of ${total} ${labels.itemPlural}`;

  const lightboxCountSync = useMemo(() => {
    const ref = lightboxPiece?.countSync;
    if (!ref) return null;
    const g = findCollection(ref.collection);
    if (!g) return null;
    return { count: ref.count, itemPlural: labelsOf(g).itemPlural };
  }, [lightboxPiece]);

  const openLightbox = useCallback((piece: Piece) => setLightboxPiece(piece), []);
  const closeLightbox = useCallback(() => setLightboxPiece(null), []);
  const toggleFromLightbox = useCallback(() => {
    if (lightboxPiece) togglePiece(lightboxPiece.id);
  }, [lightboxPiece, togglePiece]);

  const onQuery = useCallback((query: string) => setFilters((f) => ({ ...f, query })), []);
  const onWorld = useCallback((world: string) => setFilters((f) => ({ ...f, world })), []);
  const onStatus = useCallback((status: string) => setFilters((f) => ({ ...f, status })), []);

  return (
    <>
      <Header
        selectedId={selectedId}
        onSelect={select}
        counts={tabCounts}
        user={user}
        onSignOut={signOut}
        onPreload={handlePreload}
      />
      {activeView ? (
        /* The selected view replaces the whole collection workspace: no
           stats, toolbar, or grid — the view is the page. */
        <Suspense
          fallback={
            /* The same quiet placeholder the grid uses while a content chunk
               is in flight — the tab's hover warm-up usually has the view's
               chunk in cache by the click, so this rarely flashes. */
            <div className="grid-loading" role="status" aria-live="polite">
              <span className="grid-loading-heart" aria-hidden="true">
                {'❤'}
              </span>
              {activeView.loadingLabel}
            </div>
          }
        >
          <activeView.component map={activeView.map} />
        </Suspense>
      ) : (
        <main className="wrap">
          <Stats collection={collection} count={collected.size} />
          <Toolbar
            query={filters.query}
            world={filters.world}
            status={filters.status}
            hasWorld={hasWorldDimension}
            worlds={worlds}
            searchLabel={`Search ${labels.itemPlural}`}
            markAllTitle={`Mark all ${total} ${labels.itemPlural} as collected`}
            onQuery={onQuery}
            onWorld={onWorld}
            onStatus={onStatus}
            onMarkAll={markAll}
            onReset={reset}
            onExport={exportProgress}
            onImport={importProgress}
          />
          <p className="result-count" aria-live="polite">
            {resultText}
          </p>
          <div className="complete-banner panel" hidden={collected.size !== total}>
            <span className="complete-heart" aria-hidden="true">
              {'❤'}
            </span>
            <span>
              All {total} {labels.collection} collected — every last one is yours!
            </span>
          </div>
          {contentReady ? (
            <>
              <Grid
                pieces={visiblePieces}
                collected={collected}
                defaultIds={defaultIds}
                labels={labels}
                collection={collection}
                onToggle={togglePiece}
                onOpen={openLightbox}
              />
              <p className="no-results" hidden={visiblePieces.length !== 0}>
                No {labels.itemPlural} match your filters.
              </p>
            </>
          ) : (
            /* The game's content chunk is still in flight — a brief, quiet
               placeholder. Hover-preloading a tab usually makes this instant. */
            <div className="grid-loading" role="status" aria-live="polite">
              <span className="grid-loading-heart" aria-hidden="true">
                {'❤'}
              </span>
              Loading {collection.gameTitle} collection…
            </div>
          )}
        </main>
      )}
      <Lightbox
        piece={lightboxPiece}
        total={total}
        itemLabel={labels.item}
        collection={collection}
        isCollected={lightboxPiece ? collected.has(lightboxPiece.id) : false}
        isDefault={lightboxPiece ? defaultIds.has(lightboxPiece.id) : false}
        countSync={lightboxCountSync}
        onClose={closeLightbox}
        onToggle={toggleFromLightbox}
      />
      <Footer />
      <BackToTop />
      <Fairy />
    </>
  );
}

export default App;