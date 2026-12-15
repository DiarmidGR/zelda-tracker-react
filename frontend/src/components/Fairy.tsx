import { useEffect } from 'react';

/* Zelda Tracker — the cursor fairy.
 *
 * A small winged light that keeps the mouse pointer company, ported from
 * triforceproject.com. It flies a step behind the pointer on a spring,
 * circles the pointer once it rests, perches above whatever can be pressed
 * (turning gold there), and sheds sparks as it flies and on click. Mouse
 * only — a finger has no place to hover — and never even created under
 * prefers-reduced-motion. Everything is drawn in code (SVG wings, gradient
 * glow, CSS spark particles); there are no image files. Styling lives in
 * the "cursor fairy" section of index.css.
 *
 * The animation is imperative by nature, so the component mounts the fairy
 * into document.body inside an effect and runs the original's loop verbatim;
 * cleanup removes everything it created. */

/* What the fairy perches on: links, buttons, summaries, and anything that
 * announces itself as a button. */
const PRESS = 'a[href], button, summary, [role="button"]';
const BLUE = '150,215,255';
const GOLD = '255,212,120';

/* One wing pair (a long upper wing and a shorter lower one) over a
 * white-to-colour gradient; the second pair is mirrored with scale(-1 1). */
function side(k: number, flip: boolean): string {
  return (
    '<g' +
    (flip ? ' transform="scale(-1 1)"' : '') +
    '>' +
    '<g class="flap"><path d="M2 -1C8 -14 22 -27 36 -28C37 -17 24 -5 2 -1Z" fill="url(#fw' +
    k +
    ')"/></g>' +
    '<g class="flap lo"><path d="M2 1C9 3 20 11 25 21C15 19 6 10 2 1Z" fill="url(#fw' +
    k +
    ')"/></g>' +
    '</g>'
  );
}

/* One body: glow, wings, glint streak, and a bright core. The blue and gold
 * bodies lie on each other and cross-fade via the .hot class. */
function body(k: number, c: string): string {
  return (
    '<div class="b b' +
    k +
    '" style="--c:' +
    c +
    '">' +
    '<i class="glow"></i>' +
    '<svg viewBox="-42 -34 84 64" width="84" height="64"><defs>' +
    '<linearGradient id="fw' +
    k +
    '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="36" y2="0">' +
    '<stop offset="0" stop-color="#fff" stop-opacity=".95"/>' +
    '<stop offset=".5" stop-color="rgb(' +
    c +
    ')" stop-opacity=".6"/>' +
    '<stop offset="1" stop-color="rgb(' +
    c +
    ')" stop-opacity=".1"/></linearGradient></defs>' +
    side(k, false) +
    side(k, true) +
    '</svg>' +
    '<i class="glint"></i><i class="core"></i></div>'
  );
}

export default function Fairy() {
  useEffect(() => {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const el = document.createElement('div');
    const trail = document.createElement('div');
    el.className = 'fay';
    trail.className = 'fay-trail';
    el.setAttribute('aria-hidden', 'true');
    trail.setAttribute('aria-hidden', 'true');
    el.innerHTML = body(1, BLUE) + body(2, GOLD);
    document.body.appendChild(trail);
    document.body.appendChild(el);

    /* px/py: pointer. x/y, vx/vy: fairy position and velocity. on: visible.
     * run: the animation loop is live. last: previous frame time. moved:
     * when the pointer last moved. hot: the pressable element it is perching
     * on. sparkAt: last spark shed. alive: sparks currently in flight. */
    let px = 0;
    let py = 0;
    let x = 0;
    let y = 0;
    let vx = 0;
    let vy = 0;
    let on = false;
    let run = false;
    let last = 0;
    let moved = 0;
    let hot: Element | null = null;
    let sparkAt = 0;
    let alive = 0;
    let rafId = 0;
    /* Cached rect of the perched pressable. Reading it every frame would
     * force a synchronous layout on every animation frame — costly while
     * the grid is being rebuilt on a game switch. The rect only moves when
     * the page layout changes (scroll, resize, re-render), so refresh it at
     * most every 180ms and immediately whenever the perch target changes or
     * the page scrolls. */
    let perchRect: DOMRect | null = null;
    let perchAt = 0;

    /* A spark: a tiny glowing dot that drifts out (--dx/--dy) and fades.
     * Bursts (a click) fly further and do not sag; ordinary shed sparks fall
     * a little. Capped at 40 alive so fast swiping cannot pile them up. */
    function spark(sx: number, sy: number, burst: boolean): void {
      if (alive >= 40) return;
      const s = document.createElement('i');
      const d = 2 + Math.random() * 3;
      const a = Math.random() * 6.283;
      const r = burst ? 18 + Math.random() * 28 : 3 + Math.random() * 8;
      s.style.cssText =
        'left:' +
        sx.toFixed(1) +
        'px;top:' +
        sy.toFixed(1) +
        'px;width:' +
        d.toFixed(1) +
        'px;height:' +
        d.toFixed(1) +
        'px;--dx:' +
        (Math.cos(a) * r).toFixed(1) +
        'px;--dy:' +
        (Math.sin(a) * r + (burst ? 0 : 14 + Math.random() * 18)).toFixed(1) +
        'px;--t:' +
        (0.55 + Math.random() * 0.6).toFixed(2) +
        's;--c:' +
        (hot ? GOLD : BLUE);
      alive++;
      s.addEventListener('animationend', () => {
        s.remove();
        alive--;
      });
      trail.appendChild(s);
    }

    /* Gold while over something pressable, blue otherwise. */
    function aim(h: Element | null): void {
      if (h !== hot) {
        hot = h;
        perchAt = 0; /* new perch target: refetch its rect on the next frame */
        el.classList.toggle('hot', !!h);
      }
    }

    function step(t: number): void {
      if (!on) {
        run = false;
        return;
      }
      const dt = last ? Math.min(0.034, (t - last) / 1000) : 0.016;
      last = t;
      const a = t * 0.0021; /* slow oscillation phase for the idle bobbing */
      let gx: number;
      let gy: number;
      /* This tracker re-renders its grid on filter/search, so the pressable
       * under the fairy can vanish; drop the gold state once it is gone. */
      if (hot && !hot.isConnected) aim(null);
      if (hot && hot.isConnected) {
        /* perching: above the pressable (under it, when it sits at the very
         * top of the window), hovering within its width, gently bobbing */
        if (t - perchAt > 180) {
          perchRect = hot.getBoundingClientRect();
          perchAt = t;
        }
        const r = perchRect;
        if (r) {
          gx = Math.max(r.left + 6, Math.min(r.right - 6, px)) + Math.cos(a * 1.6) * 12;
          gy = (r.top < 40 ? r.bottom + 13 : r.top - 13) + Math.sin(a * 3.2) * 4;
        } else {
          gx = px + 26;
          gy = py - 28;
        }
      } else if (t - moved > 900) {
        /* the pointer rests: circle it */
        gx = px + Math.cos(a) * 36;
        gy = py - 6 + Math.sin(a) * 22;
      } else {
        /* in flight: at the pointer's shoulder, a step behind and above */
        gx = px + 26 + Math.cos(a * 1.3) * 5;
        gy = py - 28 + Math.sin(a * 2.1) * 6;
      }
      /* spring: stiffness 120 towards the goal, damping 15 on velocity */
      vx += ((gx - x) * 120 - vx * 15) * dt;
      vy += ((gy - y) * 120 - vy * 15) * dt;
      x += vx * dt;
      y += vy * dt;
      /* bank into the horizontal motion, up to 24 degrees */
      el.style.transform =
        'translate3d(' +
        x.toFixed(1) +
        'px,' +
        y.toFixed(1) +
        'px,0) rotate(' +
        Math.max(-24, Math.min(24, vx * 0.035)).toFixed(1) +
        'deg)';
      /* shed sparks while moving fast enough, at most every 42ms */
      if (Math.sqrt(vx * vx + vy * vy) > 150 && t - sparkAt > 42) {
        sparkAt = t;
        spark(x + (Math.random() - 0.5) * 8, y + (Math.random() - 0.5) * 8, false);
      }
      rafId = requestAnimationFrame(step);
    }

    const onPointerMove = (e: PointerEvent): void => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      px = e.clientX;
      py = e.clientY;
      moved = performance.now();
      aim(
        e.target && typeof (e.target as Element).closest === 'function'
          ? (e.target as Element).closest(PRESS)
          : null,
      );
      if (!on) {
        /* it flies in from up and to the left of the pointer */
        on = true;
        x = px - 90;
        y = py - 70;
        vx = 0;
        vy = 0;
        last = 0;
        el.classList.add('on');
      }
      if (!run) {
        run = true;
        rafId = requestAnimationFrame(step);
      }
    };

    /* scrolling under a resting pointer changes what is under it: re-aim */
    const onScroll = (): void => {
      if (on) {
        perchAt = 0; /* layout moved: the cached perch rect is stale */
        const u = document.elementFromPoint(px, py);
        aim(u && typeof u.closest === 'function' ? u.closest(PRESS) : null);
      }
    };

    /* a click sheds a burst of nine sparks from the fairy */
    const onPointerDown = (e: PointerEvent): void => {
      if (on && (!e.pointerType || e.pointerType === 'mouse')) {
        for (let i = 0; i < 9; i++) spark(x, y, true);
      }
    };

    /* the pointer left the window: fade the fairy away (it flies in again on
     * the next pointermove) */
    const onLeave = (): void => {
      on = false;
      el.classList.remove('on');
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.documentElement.addEventListener('mouseleave', onLeave);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointerdown', onPointerDown);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      el.remove();
      trail.remove();
    };
  }, []);

  return null;
}