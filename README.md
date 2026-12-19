# Zelda Tracker — reworked

The collectible tracker for The Legend of Zelda games (heart pieces, shards,
upgrades, and more across ten games), rebuilt as a React app with a
Node/Express + MySQL backend. Breath of the Wild and Link's Awakening also
carry ported interactive maps; progress syncs to an account or stays on the
device for guests.

## Layout

    frontend/   the React app (Vite + TypeScript) — pages, styles, data, sync,
                the ported interactive maps
    backend/    Express + MySQL API (auth sessions, progress deltas) and the
                static serving of the built frontend
    scripts/    push_image.sh — build and push the production image

## Development

Two processes, one origin each:

    # backend — needs the local MySQL container (backend/compose.yaml)
    cd backend
    npm install          # once
    cp .env.example .env # once — then edit the passwords
    npm run db:up        # once — start MySQL 8.4
    npm run migrate      # once — create the tables (safe to re-run)
    npm run dev          # http://localhost:3000

    # frontend — Vite dev server with HMR
    cd frontend
    npm install          # once
    npm run dev          # http://localhost:5173

Open http://localhost:5173. The Vite server proxies `/api/...` to the backend
on :3000, so auth sessions and progress sync work exactly as in production —
no CORS anywhere. The backend on :3000 serves whatever is in `frontend/dist`;
run `npm run build` in `frontend/` first if you want that port to show the
app too.

## Production

    cd frontend
    npm run build        # outputs frontend/dist

The backend serves `frontend/dist` (with clean URLs: `/` and `/signin`, and
redirects from `/index.html` / `/signin.html`), so one process owns both the
API and the site — see `backend/README.md` for the deploy notes.

### Docker

The production image bundles both halves: the first stage compiles the React
frontend into `frontend/dist`, the second runs the backend serving it — no
toolchain or sources in the runtime image. From the repo root:

    docker build -t zelda-tracker .     # or: scripts/push_image.sh [tag]

For the production stack (`compose.prod.yaml` — app + MySQL 8.4, meant to sit
behind a reverse proxy that terminates TLS), the image is built and pushed
from the dev machine and pulled on the target VM:

    scripts/push_image.sh               # build + push :<git-sha> and :latest
    cp .env.prod.example .env           # fill in DB_PASSWORD, DB_ROOT_PASSWORD, JWT_SECRET
    docker compose -f compose.prod.yaml up -d
    docker compose -f compose.prod.yaml run --rm app node backend/scripts/migrate.js

The migrate command is idempotent — re-run it after schema changes. The stack
refuses to start if a required secret is missing (`${VAR:?...}`), and MySQL is
never published: only the app reaches it, over the internal network. In
Portainer, create the stack from `compose.prod.yaml` and set the same
environment variables — see the comments in that file.

## The frontend

- `src/App.tsx` — the tracker page: collection selection (URL hash), filters,
  collected state, the save pipeline (store write → sync mirrors → queue
  flush), export/import.
- `src/SignIn.tsx` — the sign-in page (`/signin`), wired to the backend auth
  API. `src/main.tsx` picks the room from the pathname.
- `src/views.ts` — the view registry: selections that are not generated
  collections (the BotW and Link's Awakening maps) swap the grid for their
  own lazy component. `src/map/` holds the ported map engine — leaflet and
  the markers load on demand, never in the initial bundle — and publishes
  live completion counts that the header shows as the BotW band counters,
  through the `src/lib/map-progress.ts` bridge; `src/lib/la-map-sync.ts`
  mirrors Link's Awakening map completions onto the game's heart-piece and
  seashell collections so the two never drift.
- `src/lib/storage.ts` — localStorage persistence, legacy migrations.
- `src/lib/sync.ts` — account sync: the server's state wins on load, local
  changes queue as per-item deltas, offline edits survive reloads, and guest
  progress uploads instead of being overwritten for collections the account
  has never touched.
- `src/data/collections.ts` — the generated light index: 1161 pieces across
  40 collections and 10 games. The display data lives in per-game chunks
  under `src/data/content/`, loaded lazily per selection. The source is the
  vendored `data/zelda-games.json`; regenerate with
  `node scripts/generate-collections.mjs` after editing it.
- `src/index.css` — the whole site's styling (the original `style.css`, with
  the header rules in `src/components/Header.css`).

## Checks

    cd frontend
    npm run build        # tsc + vite build
    npm run lint         # oxlint
    npm run test         # vitest — progress pipeline, collection ordering,
                         # cache policy, map bridges

## Credits & legal

Fan-made tracker · not affiliated with Nintendo. The Legend of Zelda © Nintendo.

Collectible data from the [Zelda Dungeon Wiki](https://www.zeldadungeon.net/wiki/);
game icons from [Zelda Dungeon](https://www.zeldadungeon.net/).

© Diarmid Rendell · [GitHub](https://github.com/DiarmidGR)
