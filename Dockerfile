# Zelda Tracker — production app image.
#
# The Express backend serves the built React frontend from ../frontend/dist,
# so the image carries backend/ and frontend/dist as siblings under /app —
# the layout src/app.js resolves. The frontend is compiled in a first stage
# (npm ci + npm run build inside frontend/), so neither the Node toolchain,
# the frontend sources, nor its dev dependencies ship in the runtime image.
# Build from the repo root (scripts/push_image.sh does this for you):
#
#   docker build -t zelda-tracker .
#
# Secrets are never baked in — .env is excluded via .dockerignore and the
# runtime config comes entirely from compose environment variables.

# --- Stage 1: build the React frontend -------------------------------------
FROM node:22-bookworm-slim AS build

WORKDIR /app/frontend

# Dependencies first. This layer is cached until the lockfile changes, so
# ordinary code edits don't re-run npm ci.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

# The app sources (.dockerignore keeps node_modules, dist and secrets out of
# the context), then the production build: tsc + vite write frontend/dist.
COPY frontend/ ./
RUN npm run build

# --- Stage 2: runtime -------------------------------------------------------
FROM node:22-bookworm-slim
# Pinned LTS for reproducibility. The app is plain Express/CommonJS with no
# native modules, so bumping this to match a newer dev Node (e.g.
# node:26-bookworm-slim) is a safe one-line change.

WORKDIR /app

# Install production dependencies first. This layer is cached until the
# lockfile changes, so ordinary code edits don't re-run npm install.
COPY backend/package.json backend/package-lock.json ./backend/
RUN cd backend && npm ci --omit=dev

# Copy the application and the built frontend. Keeping backend/ and
# frontend/dist as siblings under /app is the layout src/app.js expects (it
# resolves the site as ../frontend/dist). --chown so the unprivileged runtime
# user can read them. backend/scripts/ and backend/schema.sql travel with
# backend/ so `node backend/scripts/migrate.js` works inside the container.
COPY --chown=node:node backend/ ./backend/
COPY --chown=node:node --from=build /app/frontend/dist ./frontend/dist

# Drop privileges: run as the base image's unprivileged "node" user.
USER node

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "backend/src/server.js"]
