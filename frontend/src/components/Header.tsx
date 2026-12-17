import { useCallback, useEffect, useRef, useState } from 'react';
import { GAMES, type GameMeta } from '../data/games';
import { VIEW_BY_ID } from '../views';
import './Header.css';

/* Warm a game's title artwork into the browser cache so selecting its tab
 * later swaps the band's logo instantly — no fetch wait, and the image's
 * alt text never paints mid-swap. Fire-and-forget; each src is warmed once. */
const warmedLogos = new Set<string>();
function warmLogo(game: GameMeta): void {
  const src = game.titleLogo;
  if (!src || warmedLogos.has(src)) return;
  warmedLogos.add(src);
  new Image().src = src;
}

interface HeaderProps {
  /** The selected collection's id. */
  selectedId: string;
  /** Select a collection; game tabs pick the game's first collection. */
  onSelect: (id: string) => void;
  /** Collection id -> collected count, recomputed from storage on every
   * save so tabs you are not sitting on stay truthful. */
  counts: Record<string, number>;
  /** The confirmed session, or null for guests (the backend cannot place
   * the visitor — the default label already fits). */
  user: { email: string } | null;
  /** Real sign-out: POST the logout, then land on /signin. */
  onSignOut: () => void;
  /** Warm a game's content chunk (fire-and-forget) so selecting it later is
   * instant. Called on hover/focus of a game tab. */
  onPreload: (gameId: string) => void;
}

// The site header, in the original's three stacked rows: the identity bar
// (brand left, account utility right), the game tab row (every game a tab,
// evenly spread), and the band pairing the selected game's fixed-size title
// artwork with its collection chips. Structure and class names match the
// original index.html so the ported stylesheet applies unchanged; every
// variable box is fixed, so switching games or collections never reflows
// the header.
export default function Header({
  selectedId,
  onSelect,
  counts,
  user,
  onSignOut,
  onPreload,
}: HeaderProps) {
  const activeGame =
    GAMES.find((g) => g.collections.some((c) => c.id === selectedId)) ?? GAMES[0];
  const activeCollection =
    activeGame.collections.find((c) => c.id === selectedId) ?? activeGame.collections[0];

  /* A view selection (the BotW map) replaces the whole collection workspace,
   * so the band goes with it: the band's two halves — the game's title
   * artwork and its collection chips — have nothing to say on a page that is
   * just the view, and keeping them would leave dead space above it. The
   * header shrinks to the identity bar and the game tab row, and the view
   * fills everything between them and the footer. */
  const isView = VIEW_BY_ID.has(selectedId);

  /* ------------------------------------------------------------------ *
   * Chip-strip fades and the active-chip nudge                          *
   * (ported from app.js)                                                *
   * ------------------------------------------------------------------ */

  const stripRef = useRef<HTMLDivElement>(null);
  const [fades, setFades] = useState({
    hasOverflow: false,
    scrolledStart: true,
    scrolledEnd: false,
  });

  // The chip strip only scrolls when the chips outrun it (sideways; below
  // 640px it is a vertical column). When it does, its edges fade (CSS) to
  // say "more this way" — the fade follows the scroll position, so
  // whichever end holds content fades and the true end never does.
  const syncStripFades = useCallback(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const sideways = getComputedStyle(strip).overflowX === 'auto';
    const max = strip.scrollWidth - strip.clientWidth;
    setFades({
      hasOverflow: sideways && max > 1,
      scrolledStart: strip.scrollLeft <= 1,
      scrolledEnd: strip.scrollLeft >= max - 1,
    });
  }, []);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    strip.addEventListener('scroll', syncStripFades, { passive: true });
    window.addEventListener('resize', syncStripFades);
    return () => {
      strip.removeEventListener('scroll', syncStripFades);
      window.removeEventListener('resize', syncStripFades);
    };
  }, [syncStripFades]);

  // While the strip scrolls sideways, a game switch rebuilds the chip row —
  // the strip's scrollLeft is nudged just far enough to bring the active
  // chip into view (only the strip moves, never the page), then the fades
  // are re-synced since the overflow depends on the new chips.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const button = strip.querySelector<HTMLButtonElement>('button.active');
    if (button) {
      const b = button.getBoundingClientRect();
      const s = strip.getBoundingClientRect();
      if (b.left < s.left) strip.scrollLeft += b.left - s.left;
      else if (b.right > s.right) strip.scrollLeft += b.right - s.right;
    }
    syncStripFades();
  }, [activeGame.id, syncStripFades]);

  const stripClass = [
    'switch-line',
    fades.hasOverflow ? 'has-overflow' : '',
    fades.scrolledStart ? 'scrolled-start' : '',
    fades.scrolledEnd ? 'scrolled-end' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <header className={isView ? 'site-header view-mode' : 'site-header'}>
      {/* The identity bar: brand left, account utility right. Guests see the
          quiet walk to the sign-in door; a confirmed session flips it to a
          real sign-out. */}
      <div className="wrap header-bar">
        <h1 className="brand">
          <span className="gold">Zelda</span> Tracker
        </h1>
        {user ? (
          <a
            className="btn signout"
            title={`Signed in as ${user.email}`}
            href="/signin"
            onClick={(ev) => {
              ev.preventDefault();
              onSignOut();
            }}
          >
            Sign out
          </a>
        ) : (
          <a className="btn signout" href="/signin">
            Sign in
          </a>
        )}
      </div>

      {/* The game tab bar: one tab per game, evenly spread so all of them are
          visible at every width — the selection is never hidden in overflow. */}
      <div className="wrap nav-row">
        <div className="segmented game-switch" role="group" aria-label="Choose a game">
          {GAMES.map((game) => {
            const active = game.id === activeGame.id;
            /* A game with no collections would select nothing — render it as
               a disabled "coming soon" tab instead. (Today every game in
               data/games.ts carries at least one collection.) */
            const ready = game.collections.length > 0;
            const label = ready ? game.title : `${game.title} — coming soon`;
            return (
              <button
                key={game.id}
                type="button"
                className={active ? 'active' : undefined}
                disabled={!ready}
                aria-pressed={active}
                aria-label={label}
                title={label}
                /* Warm this game's content chunk and title artwork as soon as
                   the pointer (or keyboard focus) lands on the tab, so clicking
                   it opens with no fetch wait and the band's logo is already a
                   cache hit. Fire-and-forget; safe to call repeatedly. */
                onMouseEnter={() => {
                  if (!ready) return;
                  onPreload(game.id);
                  warmLogo(game);
                }}
                onFocus={() => {
                  if (!ready) return;
                  onPreload(game.id);
                  warmLogo(game);
                }}
                onClick={() => ready && onSelect(game.collections[0].id)}
              >
                {/* The tab is its artwork: Zelda Dungeon's game-nav icons
                    carry the game's title in the image, so no text sits
                    beside them at any width — the aria-label and title
                    still carry the name for assistive tech and hover.
                    Decorative here by design; the CSS fixed box keeps the
                    layout from shifting while it loads. A game without
                    artwork (none today) falls back to its name. */}
                {game.navIcon ? (
                  <img className="game-icon" src={game.navIcon} alt="" />
                ) : (
                  game.title
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* The band: the selected game's title artwork in a fixed-size slot
          beside the collection chips. Games without artwork keep the text
          title (the slot hides entirely). Views carry no band at all. */}
      {!isView && (
        <div className="wrap header-band">
          <img
            // Keyed by the artwork so the entrance fade replays on each game
            // switch (a remount starts the animation over) while switching
            // collections within one game — same artwork — never re-animates.
            key={activeGame.titleLogo ?? 'no-logo'}
            className={activeGame.titleLogo ? 'game-logo in' : 'game-logo'}
            src={activeGame.titleLogo ?? undefined}
            alt={activeGame.title}
            hidden={!activeGame.titleLogo}
          />
          <div className="band-text">
            <p className="subtitle">
              {activeGame.titleLogo
                ? 'Collectible tracker'
                : `${activeGame.title} — collectible tracker`}
            </p>
            <div className={stripClass} ref={stripRef}>
              <div
                className="segmented collection-switch"
                role="group"
                aria-label="Choose a collection"
              >
                {activeGame.collections.map((collection) => {
                  const active = collection.id === activeCollection.id;
                  /* Future-update placeholders render disabled and quiet until
                     their data lands, the same treatment the game row gives a
                     game with no collections yet. */
                  const ready = collection.ready !== false;
                  return (
                    <button
                      key={collection.id}
                      type="button"
                      className={active ? 'active' : undefined}
                      aria-pressed={active}
                      disabled={!ready}
                      title={ready ? undefined : `${collection.label} — coming soon`}
                      onClick={() => onSelect(collection.id)}
                    >
                      {collection.icon && (
                        <img className="collection-icon" src={collection.icon} alt="" />
                      )}
                      <span className="tab-label">{collection.label}</span>
                      {/* Completion count after the name, so every tab reports
                          its own status at a glance; recomputed from storage
                          on every save so synced pairs and mirrored partner
                          collections stay truthful. Views that are not piece
                          counts (the map) carry no completion to report. */}
                      {collection.showCount !== false && (
                        <span
                          className={
                            (counts[collection.id] ?? 0) === collection.total
                              ? 'tab-count complete'
                              : 'tab-count'
                          }
                        >
                          {counts[collection.id] ?? 0}/{collection.total}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}