import type { SVGProps } from 'react';
import type { CollectionIndex } from '../data/types';
import { labelsOf } from '../data/games';
import { containerNote, pct } from '../lib/text';

/* The Triforce of Wisdom meter's silhouette: three triangles sharing
 * corners — apex (36,2), base corners (4,58) and (68,58), and the edge
 * midpoints (20,30), (52,30), (36,58) where the arms meet. Non-overlapping,
 * so one path fills the whole shape. */
const TRIFORCE_PATH =
  'M36 2 L52 30 L20 30 Z M20 30 L4 58 L36 58 Z M52 30 L36 58 L68 58 Z';

/* Progress strip: collection state, so it leads <main> rather than sitting
 * in the site header — the header stays pure identity + navigation.
 * Structure and ids match the original index.html so the ported stylesheet
 * applies unchanged. */
export default function Stats({ collection, count }: { collection: CollectionIndex; count: number }) {
  const labels = labelsOf(collection);
  const pieces = collection.heartPieces;
  const total = pieces.length;

  /* Heart row: one little heart per piece, filled as you collect. Where Link
   * starts the game with hearts of his own (the original Legend of Zelda
   * gives him 3), those come first and stay lit, so the row reads as his
   * full health rather than only his haul. The column count is chosen to
   * divide the heart count evenly (fewest rows first, capped at 12 so the
   * row stays inside the stats panel), so every row comes out full and the
   * tracker reads as a deliberate heart grid rather than a ragged wrap. If
   * nothing divides evenly, 12 columns is a sane fallback. */
  const heartTotal = total + (collection.startHearts ?? 0);
  let cols = 12;
  for (let c = 12; c >= 4; c--) {
    if (heartTotal % c === 0) {
      cols = c;
      break;
    }
  }
  const startHearts = collection.startHearts ?? 0;

  const percent = pct(count, total);

  return (
    <div className="stats panel">
      <div
        className="stats-hearts"
        aria-label="Link's hearts"
        hidden={!collection.heartRow}
        style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}
      >
        {Array.from({ length: heartTotal }, (_, i) => (
          <span
            key={i}
            className={i < startHearts + count ? 'mini-heart full' : 'mini-heart'}
            aria-hidden="true"
          >
            {'♥'}
          </span>
        ))}
      </div>
      {/* Triforce of Wisdom meter for the Zelda 1 shard collection: the
          golden triangle fills up in eight pieces, one per shard, the way
          the menu fills it as Link gathers the Triforce of Wisdom. Eight
          horizontal bands clipped to the silhouette fill bottom-up, each
          band one collected shard. Hidden for every other collection. */}
      <svg
        className="stats-triforce"
        viewBox="0 0 72 60"
        role="img"
        aria-label="Triforce of Wisdom"
        // `hidden` is valid on SVG elements in every browser (the original
        // app.js toggles the attribute directly — SVG has no .hidden
        // property); React's SVG prop types just omit it.
        {...({ hidden: !collection.triforce } as unknown as SVGProps<SVGSVGElement>)}
      >
        {/* Clip the fill bands to the silhouette so each band shows only the
            Triforce part of its slice — the middle bands wrap around the
            empty centre and the bottom ones split into the two legs. */}
        <defs>
          <clipPath id="triforce-clip">
            <path d={TRIFORCE_PATH} />
          </clipPath>
        </defs>
        {/* The dim, empty Triforce silhouette underneath the gold fill. */}
        <path className="triforce-base" d={TRIFORCE_PATH} />
        {/* Eight bands, bottom slice first: band 0 is the base and fills
            with the first shard, band 7 the apex and fills with the eighth. */}
        <g clipPath="url(#triforce-clip)">
          {Array.from({ length: 8 }, (_, i) => (
            <rect
              key={i}
              className={i < count ? 'triforce-band full' : 'triforce-band'}
              data-band={i}
              x={-2}
              y={51 - 7 * i} /* 58 is the base, 7 per band */
              width={76}
              height={7}
              aria-hidden="true"
            />
          ))}
        </g>
      </svg>
      <div className="stats-meta">
        <div className="stats-count">
          <span>{count}</span>
          <span className="stats-total">/ {total}</span>
          <span className="stats-label">{labels.collection}</span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={count}
          aria-valuetext={`${count} of ${total} ${labels.itemPlural} collected (${percent}%)`}
        >
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
        {/* null piecesPerContainer (upgrade-style collections) means "no
            heart container math" — containerNote renders a plain count. */}
        <p className="stats-note">{containerNote(count, total, collection.piecesPerContainer)}</p>
      </div>
    </div>
  );
}