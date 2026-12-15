import { memo } from 'react';
import type { CollectionIndex, Piece } from '../data/types';
import { worldLabelOf } from '../data/games';
import { cap, heartLabel } from '../lib/text';

/* One collectible card. The single source of truth for everything that
 * depends on the collected state: the card's collected class and aria-label,
 * and the quick-toggle heart's glyph and label. Memoised so a toggle only
 * re-renders the card that changed — React patches it in place, keeping
 * keyboard focus on the control the user just activated. */
interface CardProps {
  piece: Piece;
  isCollected: boolean;
  /** Given-by-default and count-synced pieces get no heart at all — they can
   * never be toggled, so the control would be a dead affordance. */
  showHeart: boolean;
  /** Singular noun for the collection's pieces ("heart piece"). */
  itemLabel: string;
  collection: CollectionIndex;
  onToggle: (id: number) => void;
  onOpen: (piece: Piece) => void;
}

const Card = memo(function Card({
  piece,
  isCollected,
  showHeart,
  itemLabel,
  collection,
  onToggle,
  onOpen,
}: CardProps) {
  const worldLabel = worldLabelOf(collection, piece.world);

  return (
    <article
      className={isCollected ? 'card collected' : 'card'}
      tabIndex={0}
      role="button"
      data-id={piece.id}
      aria-label={`${cap(itemLabel)} ${piece.id}: ${piece.location}${
        isCollected ? ' (collected)' : ' (not collected)'
      }. Press Enter for details.`}
      onClick={() => onOpen(piece)}
      onKeyDown={(ev) => {
        // Only when the key originates on the card itself — the heart
        // button handles its own Enter/Space.
        if (ev.target !== ev.currentTarget) return;
        if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
          ev.preventDefault();
          onOpen(piece);
        }
      }}
    >
      <div className={piece.sprite ? 'card-thumb sprite' : 'card-thumb'}>
        <img
          src={piece.image}
          alt={`${cap(itemLabel)} ${piece.id} thumbnail`}
          loading="lazy"
          // Decode off the main thread so a burst of thumbnails (a game
          // switch rebuilds the whole grid) never blocks a frame.
          decoding="async"
          // Intrinsic dimensions so the browser reserves the image's box up
          // front — the grid does not shift as thumbnails load.
          width={piece.imageWidth || undefined}
          height={piece.imageHeight || undefined}
          className={piece.pixelated ? 'pixelated' : undefined}
        />
        {showHeart && (
          <button
            type="button"
            className="card-heart"
            aria-pressed={isCollected}
            aria-label={heartLabel(itemLabel, piece.id, piece.location, isCollected)}
            onClick={(ev) => {
              // Keep the card's own click (open details) from firing.
              ev.stopPropagation();
              onToggle(piece.id);
            }}
          >
            {isCollected ? '♥' : '♡'}
          </button>
        )}
      </div>
      <div className="card-body">
        <div className="card-head">
          <span className="card-num">#{String(piece.id).padStart(2, '0')}</span>
          {worldLabel && <span className={`tag ${piece.world}`}>{worldLabel}</span>}
          {piece.category && (
            /* The card tag ellipsizes long category names; the tooltip
               carries the full text to the hover. */
            <span className="tag category" title={piece.category}>
              {piece.category}
            </span>
          )}
        </div>
        <p className="card-loc">{piece.location}</p>
        <p className="card-cond" hidden={!piece.conditionText}>
          {piece.conditionText}
        </p>
      </div>
    </article>
  );
});

/* The collectible grid: one card per piece that matches the filters. */
export interface GridProps {
  pieces: Piece[];
  collected: Set<number>;
  defaultIds: Set<number>;
  labels: { collection: string; item: string };
  collection: CollectionIndex;
  onToggle: (id: number) => void;
  onOpen: (piece: Piece) => void;
}

export default function Grid({
  pieces,
  collected,
  defaultIds,
  labels,
  collection,
  onToggle,
  onOpen,
}: GridProps) {
  return (
    <section className="grid" aria-label={labels.collection}>
      {pieces.map((piece) => (
        <Card
          key={piece.id}
          piece={piece}
          isCollected={collected.has(piece.id)}
          showHeart={!defaultIds.has(piece.id) && !piece.countSync}
          itemLabel={labels.item}
          collection={collection}
          onToggle={onToggle}
          onOpen={onOpen}
        />
      ))}
    </section>
  );
}