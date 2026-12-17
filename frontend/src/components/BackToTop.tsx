import { useEffect, useState } from 'react';
import './BackToTop.css';

/* The mobile escape hatch for the map view. On a phone the map can fill the
 * whole viewport, and Leaflet turns every finger drag into a map pan — page
 * scrolling dies with the header off-screen, leaving the visitor trapped with
 * no way back to the game tabs. This fixed "back to top" button restores that
 * way as soon as the page has scrolled at all, on any collection or view. */

/* The site's mobile breakpoint — the same line Header.css turns the header
 * into its narrow-screen layout. The button exists only below it: a desktop
 * pointer has a scroll wheel and a keyboard, so there is no trap to escape. */
const MOBILE_QUERY = '(max-width: 640px)';

export default function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    let queued = false;

    /* The button shows while the page is scrolled anywhere down, and hides
       only while the visitor sits all the way at the top. Any scroll counts:
       on the map view the header is the only way back to the game tabs, and
       waiting for it to leave view delays the escape hatch too long — the
       first flick can carry it off before any deeper threshold fires. */
    const update = () => {
      queued = false;
      setVisible(mq.matches && window.scrollY > 0);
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