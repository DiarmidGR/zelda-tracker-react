/* The counter bridge's latest-snapshot behaviour. The header's counter boxes
 * mount when their game is selected — often after the hover warm-up (map/
 * preload.ts) or the map engine has already published — and an event reaches
 * only the subscribers present when it fires. The bridge keeps the latest
 * snapshot and hands it to every new subscriber, so a freshly mounted box
 * starts from the current counts instead of sitting on the pending em dash. */
import { afterEach, describe, expect, it, vi } from 'vitest';

/* The bridge speaks window CustomEvents; the node test environment has no
 * window, so give it an EventTarget-backed stand-in. */
function installWindow(): void {
  const target = new EventTarget();
  vi.stubGlobal('window', {
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  });
}

/* The latest snapshot lives in module state, so each test gets a fresh copy
 * of the bridge rather than inheriting the previous test's publishes. */
async function freshBridge() {
  vi.resetModules();
  installWindow();
  return await import('./map-progress');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('map progress bridge', () => {
  it('publishes reach the subscribers present at publish time', async () => {
    const { publishMapProgress, subscribeMapProgress } = await freshBridge();
    const seen: unknown[] = [];
    const unsubscribe = subscribeMapProgress((s) => seen.push(s));

    publishMapProgress({ korok: { collected: 1, total: 900 } });
    publishMapProgress({ korok: { collected: 2, total: 900 } });
    expect(seen).toEqual([
      { korok: { collected: 1, total: 900 } },
      { korok: { collected: 2, total: 900 } },
    ]);

    unsubscribe();
    publishMapProgress({ korok: { collected: 3, total: 900 } });
    expect(seen).toHaveLength(2);
  });

  it('a subscriber that arrives after a publish starts from the latest snapshot', async () => {
    const { publishMapProgress, subscribeMapProgress } = await freshBridge();
    publishMapProgress({ shrine: { collected: 5, total: 137 } });
    publishMapProgress({ shrine: { collected: 6, total: 137 } });

    const seen: unknown[] = [];
    subscribeMapProgress((s) => seen.push(s));
    expect(seen).toEqual([{ shrine: { collected: 6, total: 137 } }]);
  });

  it('hasPublishedMapProgress reports whether anything was published', async () => {
    const { hasPublishedMapProgress, publishMapProgress } = await freshBridge();
    expect(hasPublishedMapProgress()).toBe(false);
    publishMapProgress({});
    expect(hasPublishedMapProgress()).toBe(true);
  });
});
