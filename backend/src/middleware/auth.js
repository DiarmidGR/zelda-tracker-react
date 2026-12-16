// Session helpers: JWT signing plus the httpOnly cookie that carries it.
const jwt = require("jsonwebtoken");
const config = require("../config");
const pool = require("../db");

const TOKEN_TTL = "30d";

function signToken(user) {
  return jwt.sign({ sub: String(user.id), email: user.email }, config.jwtSecret, {
    expiresIn: TOKEN_TTL,
  });
}

function setSessionCookie(res, token) {
  res.cookie(config.cookie.name, token, {
    httpOnly: true, // no script can read the session
    sameSite: "lax", // sent on top-level navigation, not on cross-site posts
    secure: config.cookie.secure,
    path: "/",
    maxAge: config.cookie.maxAgeMs,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(config.cookie.name, { path: "/" });
}

// requireAuth: verify the session cookie, confirm the account still exists,
// and attach { id, email } as req.user. Routes that need a signed-in visitor
// mount this first.
//
// A valid signature only proves the token was issued by us — the account can
// be deleted while the token lives on (tokens last 30 days). So every
// authenticated request checks the user row: a missing account, or one whose
// email no longer matches the token (an id reused after deletion must not
// inherit the old session), gets the cookie cleared and a 401. The frontend
// reads any non-200 from /api/auth/me as guest, so a dead session simply
// falls back to local mode instead of erroring.
async function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[config.cookie.name];
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    res.status(401).json({ error: "Session expired — please sign in again." });
    return;
  }
  try {
    const [rows] = await pool.execute(
      "SELECT id, email FROM users WHERE id = ?",
      [Number(payload.sub)]
    );
    const user = rows[0];
    if (!user || user.email !== payload.email) {
      clearSessionCookie(res);
      res.status(401).json({ error: "Session no longer valid — please sign in again." });
      return;
    }
    req.user = { id: user.id, email: user.email };
    next();
  } catch {
    // Database unreachable: fail closed like any other auth failure. The
    // frontend shows guest mode and retries on the next load.
    res.status(401).json({ error: "Session could not be verified — please try again." });
  }
}

module.exports = { signToken, setSessionCookie, clearSessionCookie, requireAuth };
