import { useRef } from 'react';

/* The filter + actions strip between the stats panel and the grid. Markup
 * and class names match the original index.html; the world buttons carry
 * the game's own world names (Light World / Dark World, Hyrule / Lorule)
 * and hide entirely for games without a world dimension. */
export interface ToolbarProps {
  /** Raw search text; trimming/lowercasing happens at match time. */
  query: string;
  world: string;
  status: string;
  /** Does the collection split its pieces across a world dimension? */
  hasWorld: boolean;
  /** World filter options (All plus the game's worlds). */
  worlds: { value: string; label: string }[];
  /** "Search heart pieces" — follows the collection's nouns. */
  searchLabel: string;
  /** "Mark all N heart pieces as collected" — carries the collection total. */
  markAllTitle: string;
  onQuery: (query: string) => void;
  onWorld: (world: string) => void;
  onStatus: (status: string) => void;
  onMarkAll: () => void;
  onReset: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

export default function Toolbar({
  query,
  world,
  status,
  hasWorld,
  worlds,
  searchLabel,
  markAllTitle,
  onQuery,
  onWorld,
  onStatus,
  onMarkAll,
  onReset,
  onExport,
  onImport,
}: ToolbarProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="toolbar panel">
      <input
        type="search"
        className="search"
        placeholder="Search locations, items, descriptions…"
        aria-label={searchLabel}
        value={query}
        onChange={(ev) => onQuery(ev.target.value)}
      />

      {hasWorld && (
        <div className="segmented" role="group" aria-label="Filter by world">
          <button
            type="button"
            className={world === 'all' ? 'active' : undefined}
            aria-pressed={world === 'all'}
            onClick={() => onWorld('all')}
          >
            All
          </button>
          {worlds.map((w) => (
            <button
              key={w.value}
              type="button"
              className={world === w.value ? 'active' : undefined}
              aria-pressed={world === w.value}
              onClick={() => onWorld(w.value)}
            >
              {w.label}
            </button>
          ))}
        </div>
      )}

      <div className="segmented" role="group" aria-label="Filter by status">
        <button
          type="button"
          className={status === 'all' ? 'active' : undefined}
          aria-pressed={status === 'all'}
          onClick={() => onStatus('all')}
        >
          All
        </button>
        <button
          type="button"
          className={status === 'collected' ? 'active' : undefined}
          aria-pressed={status === 'collected'}
          onClick={() => onStatus('collected')}
        >
          Collected
        </button>
        <button
          type="button"
          className={status === 'remaining' ? 'active' : undefined}
          aria-pressed={status === 'remaining'}
          onClick={() => onStatus('remaining')}
        >
          Remaining
        </button>
      </div>

      <div className="toolbar-actions">
        <button type="button" className="btn" title={markAllTitle} onClick={onMarkAll}>
          Mark all
        </button>
        <button type="button" className="btn btn-danger" title="Clear all progress" onClick={onReset}>
          Reset
        </button>
        <button
          type="button"
          className="btn"
          title="Download your progress as a JSON file"
          onClick={onExport}
        >
          Export
        </button>
        <button
          type="button"
          className="btn"
          title="Load progress from a JSON file"
          onClick={() => fileRef.current?.click()}
        >
          Import
        </button>
        <input
          type="file"
          ref={fileRef}
          accept=".json,application/json"
          hidden
          onChange={(ev) => {
            const file = ev.target.files?.[0];
            if (file) onImport(file);
            ev.target.value = '';
          }}
        />
      </div>
    </div>
  );
}