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
    const { dispose } = createBotWMap(container);
    return dispose;
  }, []);

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label="Breath of the Wild interactive map"
    />
  );
}