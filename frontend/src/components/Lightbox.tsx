import { useEffect, useRef } from 'react';
import type { CollectionIndex, Piece } from '../data/types';
import { worldLabelOf } from '../data/games';
import { cap } from '../lib/text';

/* The details modal. Markup and class names match the original index.html.
 * The dialog itself is always mounted (as in the original); its content is
 * filled when a piece opens it, and the native showModal()/close() pair —
 * plus Esc and backdrop clicks — drive the open state. */
export interface LightboxProps {
  /** The piece on display; null while closed. */
  piece: Piece | null;
  /** Total pieces in the collection ("#01 of N"). */
  total: number;
  /** Singular noun for the collection's pieces ("heart piece"). */
  itemLabel: string;
  /** The collection — its worlds map labels the piece's world tag. */
  collection: CollectionIndex;
  isCollected: boolean;
  isDefault: boolean;
  /** Count-synced lock: the referenced collection's plural noun and the
   * threshold count ("collect 100 Maiamai"). Null for ordinary pieces. */
  countSync: { count: number; itemPlural: string } | null;
  onClose: () => void;
  onToggle: () => void;
}

export default function Lightbox({
  piece,
  total,
  itemLabel,
  collection,
  isCollected,
  isDefault,
  countSync,
  onClose,
  onToggle,
}: LightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Open when a piece arrives; close when it is cleared from outside (a
  // collection switch underneath the modal). Guarded because showModal on
  // an already-open dialog throws, and StrictMode double-invokes effects.
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (piece && !d.open) d.showModal();
    if (!piece && d.open) d.close();
  }, [piece]);

  if (!piece) {
    return (
      <dialog className="lightbox" ref={dialogRef} onClose={onClose}>
        <div className="lightbox-inner">
          <button type="button" className="lightbox-close" aria-label="Close" onClick={onClose}>
            <svg
              viewBox="0 0 16 16"
              width="20"
              height="20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
            >
              <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
            </svg>
          </button>
          {/* No src until the lightbox opens: an empty src would resolve to
              the page URL and fire a failed image request on every load. */}
          <img alt="" />
          <div className="lightbox-body">
            <p className="lightbox-num" />
            <h2 />
            <div className="tags" />
            <ul className="conds" />
            <p className="desc" />
            <button type="button" className="btn btn-toggle" />
          </div>
        </div>
      </dialog>
    );
  }

  /* The cards show the item art; pieces that carry a location image (the
   * Minish Cap bottles and tiger scrolls) swap the modal to that image
   * instead — a location screenshot or the technique banner. Sprite
   * treatment belongs to the item art only — a location screenshot is a
   * full-bleed render like the heart-piece shots. */
  const usingLocationImage = !!piece.locationImage;
  const modalImage = piece.locationImage || piece.image;
  const itemArt = !usingLocationImage;
  const imgClass = [
    itemArt && piece.sprite ? 'sprite' : '',
    itemArt && piece.pixelated ? 'pixelated' : '',
  ]
    .filter(Boolean)
    .join(' ');
  // Same intrinsic-size reservation as the cards, so opening the lightbox
  // does not reflow while the image decodes.
  const modalW = usingLocationImage ? piece.locationImageWidth : piece.imageWidth;
  const modalH = usingLocationImage ? piece.locationImageHeight : piece.imageHeight;

  const hasConds = piece.conditions.length > 0 || !!piece.conditionText;

  return (
    <dialog
      className="lightbox"
      ref={dialogRef}
      onClose={onClose}
      onClick={(ev) => {
        // Close when clicking the backdrop (the dialog element itself).
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="lightbox-inner">
        <button type="button" className="lightbox-close" aria-label="Close" onClick={onClose}>
          <svg
            viewBox="0 0 16 16"
            width="20"
            height="20"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
          >
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
          </svg>
        </button>
        <img
          src={modalImage}
          alt={usingLocationImage ? piece.location : `${cap(itemLabel)} ${piece.id} thumbnail`}
          className={imgClass || undefined}
          width={modalW || undefined}
          height={modalH || undefined}
        />
        <div className="lightbox-body">
          <p className="lightbox-num">
            #{String(piece.id).padStart(2, '0')} of {total}
          </p>
          <h2>{piece.location}</h2>
          <div className="tags">
            {piece.world && (
              <span className={`tag ${piece.world}`}>{worldLabelOf(collection, piece.world)}</span>
            )}
            {piece.category && (
              <span className="tag category" title={piece.category}>
                {piece.category}
              </span>
            )}
            {isDefault && <span className="tag given">Given by default</span>}
            {piece.locationUrl && (
              <a className="tag link" href={piece.locationUrl} target="_blank" rel="noopener noreferrer">
                Zelda Dungeon {'↗'}
              </a>
            )}
          </div>
          {/* Upgrade-style pieces have no conditions list — hide the section
              entirely instead of claiming "None". */}
          <ul className="conds" hidden={!hasConds}>
            {piece.conditions.length > 0
              ? piece.conditions.map((cond, i) => <li key={i}>{cond}</li>)
              : piece.conditionText && <li>{piece.conditionText}</li>}
          </ul>
          <p className="desc" hidden={!piece.description}>
            {piece.description}
          </p>
          {/* Given-by-default pieces state the fact instead of offering an
              action. Count-synced pieces explain their lock the same way:
              the referenced collection decides, so the button reads
              "Locked — collect N …" until the total is reached and
              "Collected — all N …" once it is. */}
          <button
            type="button"
            className="btn btn-toggle"
            aria-pressed={isCollected}
            aria-disabled={countSync ? true : isDefault}
            onClick={onToggle}
          >
            {countSync
              ? isCollected
                ? `✓ Collected — all ${countSync.count} ${countSync.itemPlural}`
                : `♡ Locked — collect ${countSync.count} ${countSync.itemPlural}`
              : isDefault
                ? '✓ Collected — given by default'
                : isCollected
                  ? '✓ Collected — mark as not collected'
                  : '♡ Mark as collected'}
          </button>
        </div>
      </div>
    </dialog>
  );
}