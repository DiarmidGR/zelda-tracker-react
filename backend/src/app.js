// The Express app: JSON bodies, session cookies, the /api surface, and the
// static frontend served from ../frontend/dist — one origin for pages and
// API, so the frontend can call /api/... with no CORS anywhere.
const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const pool = require("./db");
const authRoutes = require("./routes/auth");
const progressRoutes = require("./routes/progress");

const app = express();

// 1mb so a whole map's completion upload (thousands of deltas in one batch)
// fits in a single request.
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// Health check: is the process up, and can it reach MySQL?
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "up" });
  } catch {
    res.status(503).json({ status: "ok", db: "down" });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/progress", progressRoutes);

// Unknown API routes answer in JSON, the shape the frontend expects.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Not found." });
});

// The static site is the built React frontend (frontend/dist — `npm run
// build` from frontend/). Clean URLs: express.static serves index.html at
// /, while /signin serves the SPA, which renders its sign-in page for that
// pathname. The .html spellings (/index.html) redirect to their clean
// addresses so existing links and bookmarks keep working.
const frontendDir = path.join(__dirname, "..", "..", "frontend", "dist");

// Clean-URL routes, declared before express.static so they win over the raw
// files sitting in the same directory. /signin is a client-side route: the
// SPA decides which room to render from the pathname.
app.get("/signin", (req, res) => {
  res.sendFile(path.join(frontendDir, "index.html"));
});
app.get("/signin.html", (req, res) => {
  res.redirect("/signin");
});
app.get("/index.html", (req, res) => {
  res.redirect("/");
});

// Stable binary asset directories get a week of caching instead of
// express.static's default max-age=0, so repeat visits — and the frontend's
// hover warm-ups — are served from cache rather than revalidating every file.
// The map's ~50 MB of tiles/markers/icons and the collectible artwork never
// change between deploys; marker JSON is fetched with ?v=<JSON_VER>, so a data
// update busts those caches when the version bumps.
//
// frontend/vite.config.ts (STABLE_ASSET_PREFIXES) mirrors this list for the
// dev/preview servers — the two packages deploy separately, so neither can
// import the other's list; frontend/test/cache-policy.test.ts pins the
// two in step instead.
const STABLE_ASSET_DIRS = ["botw", "hearts", "la"];
for (const dir of STABLE_ASSET_DIRS) {
  app.use(
    `/${dir}`,
    express.static(path.join(frontendDir, dir), {
      maxAge: "7d",
      index: false,
      redirect: false,
    })
  );
}

app.use(express.static(frontendDir));

// Final error handler: log the real error, answer generically, never leak
// internals. (express.json body-parse failures arrive as err.type.)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid JSON body." });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Server error." });
});

module.exports = app;
