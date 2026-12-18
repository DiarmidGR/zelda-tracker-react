import { useEffect, useRef } from 'react';
import { MAPS, type MapGame } from '../map/registry';

/* The interactive map view: the ported map engine mounts into the container on
 * mount and is torn down on unmount, so switching away from the tab releases
 * the tiles, markers, and event listeners. Which game's map is created is a
 * prop (see map/registry.ts), so one component serves every ported map.
 *
 * StrictMode mounts effects twice in development — the engine's handle is
 * created and disposed synchronously per effect run, and any marker fetches
 * still in flight when the first instance is disposed are abandoned instead
 * of touching the removed map (see createBotWMap / createLaMap's disposed
 * flag). */
export default function MapView({ map: game }: { map: MapGame }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const { map, dispose } = MAPS[game].create(container);
    // The map's height is whatever the page's flex column leaves it between
    // header and footer, so the container box shifts once webfonts and late
    // CSS settle after mount — cold loads especially. Leaflet only recomputes
    // its size on window resize events, so without this the map stays
    // misaligned until the visitor resizes the window or toggles fullscreen:
    // black gaps where tiles don't cover, zoom centred on stale geometry.
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    return () => {
      observer.disconnect();
      dispose();
    };
  }, [game]);

  /* The map lives in the site's .wrap column — the same band every other
   * tab's workspace occupies — so switching between the map and a collection
   * never changes the page's width, and the transition reads as one layout
   * rather than a jump from full-bleed black to a centred panel. */
  return (
    <div
      ref={containerRef}
      className="wrap"
      role="application"
      aria-label={MAPS[game].ariaLabel}
    />
  );
}
