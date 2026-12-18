import { useEffect, useState } from 'react';
import './BackToTop.css';

/* The mobile escape hatch for the map view. On a phone the map can fill the
 * whole viewport, and Leaflet turns every finger drag into a map pan — page
 * scrolling dies with the header off-screen, leaving the visitor trapped with
 * no way back to the game tabs. This fixed "back to top" button restores that
 * way whenever the header has mostly scrolled out of view, on any collection
 * or view. */

/* The site's mobile breakpoint — the same line Header.css turns the header
 * into its narrow-screen layout. The button exists only below it: a desktop
 * pointer has a scroll wheel and a keyboard, so there is no trap to escape. */
const MOBILE_QUERY = '(max-width: 640px)';

export default function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    let queued = false;

    /* The button shows while the header is mostly out of view — less than
       half of its height still on screen. Measuring the header itself (not a
       fixed scrollY constant) keeps the trigger right while its height moves
       with fonts, chips, and breakpoints, and keeps the button hidden while
       any part of the header is still a comfortable nav target. */
    const update = () => {
      queued = false;
      if (!mq.matches) {
        setVisible(false);
        return;
      }
      const header = document.querySelector<HTMLElement>('.site-header');
      if (!header) return;
      const rect = header.getBoundingClientRect();
      const onScreen =
        Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
      setVisible(onScreen < rect.height / 2);
    };

    /* Scroll events fire faster than a frame needs to repaint; one
       measurement per frame is plenty (the Header's chip fades pace
       themselves the same way). */
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    mq.addEventListener('change', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      mq.removeEventListener('change', schedule);
    };
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      className="back-to-top"
      aria-label="Back to top"
      title="Back to top"
      onClick={() => {
        /* Smooth scroll unless the visitor asked for reduced motion — the
           same preference index.css honours for the sheet's scroll-behavior,
           checked here because the behavior is passed explicitly. */
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      }}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
        <path d="M12 4 5 11h4v9h6v-9h4Z" fill="currentColor" />
      </svg>
    </button>
  );
}