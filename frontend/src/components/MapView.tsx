import { useEffect, useRef } from 'react';
import { createBotWMap } from '../map/botw';

/* The Breath of the Wild interactive map view: the ported map engine mounts
 * into the container on mount and is torn down on unmount, so switching
 * away from the tab releases the tiles, markers, and event listeners.
 *
 * StrictMode mounts effects twice in development — the engine's handle is
 * created and disposed synchronously per effect run, and any marker fetches
 * still in flight when the first instance is disposed are abandoned instead
 * of touching the removed map (see createBotWMap's disposed flag). */
export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const { map, dispose } = createBotWMap(container);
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
  }, []);

  /* The map is full-bleed: the page's flex column gives it everything
   * between the header and the footer, edge to edge, so the map view owns
   * the whole band the way it did when it was first seated on the page. */
  return (
    <div
      ref={containerRef}
      role="application"
      aria-label="Breath of the Wild interactive map"
    />
  );
}