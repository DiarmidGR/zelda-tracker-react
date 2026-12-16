import { useEffect, useRef, useState } from 'react';
import Footer from './components/Footer';

/* The sign-in page: a port of the original static signin.html, wired to the
 * backend auth API (POST /api/auth/login, POST /api/auth/register). Success
 * lands on the tracker; a failure shows the server's message in the
 * .form-error line under the fields. Markup and class names match the
 * original exactly — styling lives in the "Sign in" and "Register modal"
 * sections of index.css.
 *
 * Unlike the original, the cursor fairy is deliberately absent here: the
 * door page stays quiet. */

/** POST JSON to the auth API. Resolves with the parsed body, or rejects
 * with the server's error message ready to show. */
async function postJson(url: string, body: Record<string, string>): Promise<void> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  } catch (err) {
    // fetch itself throws a TypeError when the network call fails.
    if (err instanceof TypeError) {
      throw new Error('Cannot reach the server — is the backend running?');
    }
    throw err;
  }
}

/* Where a successful sign-in lands: the ?next= the door was opened with (the
 * map's sign-in prompt sends the visitor's current path, e.g. /#botw-map),
 * validated to a same-site path so it can't be turned into an open redirect;
 * otherwise the tracker's front page. */
function nextTarget(): string {
  const next = new URLSearchParams(window.location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export default function SignIn() {
  const [signInError, setSignInError] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const registerRef = useRef<HTMLDialogElement>(null);
  const registerEmailRef = useRef<HTMLInputElement>(null);

  // The page title matches the original document title.
  useEffect(() => {
    document.title = 'Sign in — Zelda Tracker';
  }, []);

  // Already signed in? The tracker is the room, not the door.
  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => {
        if (res.ok) window.location.replace(nextTarget());
      })
      .catch(() => {
        /* Backend unreachable (static preview) — stay put. */
      });
  }, []);

  // Open the register dialog: focus is trapped inside (native dialog), and
  // the caret lands in the first field — the dialog is a form, not a notice,
  // so the visitor should be able to start typing at once. Guarded because
  // showModal on an already-open dialog throws, and StrictMode
  // double-invokes effects.
  const openRegister = () => {
    const d = registerRef.current;
    if (d && !d.open) {
      d.showModal();
      registerEmailRef.current?.focus();
    }
  };

  const onSignIn = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setSignInError(null);
    const form = new FormData(ev.currentTarget);
    try {
      await postJson('/api/auth/login', {
        email: String(form.get('email') ?? ''),
        password: String(form.get('password') ?? ''),
      });
      window.location.assign(nextTarget());
    } catch (err) {
      setSignInError(err instanceof Error ? err.message : String(err));
    }
  };

  const onRegister = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setRegisterError(null);
    const form = new FormData(ev.currentTarget);
    const email = String(form.get('email') ?? '');
    const password = String(form.get('password') ?? '');
    if (password !== String(form.get('confirm') ?? '')) {
      setRegisterError('Passwords do not match.');
      return;
    }
    try {
      await postJson('/api/auth/register', { email, password });
      window.location.assign(nextTarget());
    } catch (err) {
      setRegisterError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      <main className="signin">
        <h1 className="signin-brand">
          The Legend of <span className="gold">Zelda</span>
        </h1>
        <p className="subtitle">Collectible Tracker</p>

        <svg
          className="signin-heart"
          width="30"
          height="28"
          viewBox="0 0 32 29"
          aria-hidden="true"
        >
          <path
            fill="#e5606b"
            d="M16 28.4 4.4 16.8C2.9 15.3 2 13.2 2 11 2 6.9 5.1 3.6 9 3.6c2.2 0 4.2 1.1 5.5 2.8l1.5 2 1.5-2c1.3-1.7 3.3-2.8 5.5-2.8 3.9 0 7 3.3 7 7.4 0 2.2-.9 4.3-2.4 5.8Z"
          />
        </svg>

        {/* The action is only a no-JS fallback that walks to the tracker;
            React handles submission itself. */}
        <form
          className="signin-panel panel"
          action="/"
          aria-label="Sign in"
          onSubmit={onSignIn}
        >
          <div className="signin-field">
            <label htmlFor="signin-email">Email</label>
            <input
              className="signin-input"
              id="signin-email"
              name="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>
          <div className="signin-field">
            <label htmlFor="signin-password">Password</label>
            <input
              className="signin-input"
              id="signin-password"
              name="password"
              type="password"
              placeholder="Your password"
              autoComplete="current-password"
            />
          </div>
          <p className="form-error" role="alert" hidden={!signInError}>
            {signInError}
          </p>
          <button className="btn-signin" type="submit">
            Sign in
          </button>
          {/* The register trigger: a quiet link-styled control under the CTA
              that opens the register dialog below. type="button" keeps it out
              of the sign-in form's submission. */}
          <button type="button" className="signin-register" onClick={openRegister}>
            Register new user
          </button>
        </form>

        <a className="signin-guest" href="/">
          Continue without signing in
        </a>
      </main>

      {/* Register dialog, opened by the link under the Sign in button. The
          native <dialog> mirrors the tracker's lightbox: focus is trapped
          inside, Escape closes it, and a backdrop click closes it too. */}
      <dialog
        className="register-modal"
        ref={registerRef}
        aria-labelledby="register-title"
        onClick={(ev) => {
          // Close when clicking the backdrop (the dialog element itself).
          if (ev.target === ev.currentTarget) registerRef.current?.close();
        }}
      >
        <div className="register-inner">
          <button
            type="button"
            className="register-close"
            aria-label="Close"
            onClick={() => registerRef.current?.close()}
          >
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
          <h2 id="register-title" className="register-title">
            Create account
          </h2>
          <form className="register-form" aria-label="Register" onSubmit={onRegister}>
            <div className="signin-field">
              <label htmlFor="register-email">Email</label>
              <input
                className="signin-input"
                id="register-email"
                name="email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                ref={registerEmailRef}
              />
            </div>
            <div className="signin-field">
              <label htmlFor="register-password">Password</label>
              <input
                className="signin-input"
                id="register-password"
                name="password"
                type="password"
                placeholder="Choose a password"
                autoComplete="new-password"
              />
            </div>
            <div className="signin-field">
              <label htmlFor="register-password-confirm">Confirm password</label>
              <input
                className="signin-input"
                id="register-password-confirm"
                name="confirm"
                type="password"
                placeholder="Repeat your password"
                autoComplete="new-password"
              />
            </div>
            <p className="form-error" role="alert" hidden={!registerError}>
              {registerError}
            </p>
            <button className="btn-signin" type="submit">
              Create account
            </button>
          </form>
        </div>
      </dialog>

      <Footer />
    </>
  );
}
