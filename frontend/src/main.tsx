import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import SignIn from './SignIn.tsx';
import { migrateCollectionIds, migrateLegacyProgress } from './lib/storage';

/* Two rooms share one bundle, like the original's two pages: the tracker at
 * "/" and the sign-in door at "/signin". The backend (and the Vite dev
 * server's history fallback) serve index.html for both; this decides which
 * room React renders. Full page loads between them, exactly as the original
 * walked between index.html and signin.html. */
const isSignInPage = window.location.pathname.replace(/\/+$/, '') === '/signin';

// One-time migrations run before the app renders: progress saved under the
// old single-game key belongs to ALttP, and the collection-id rename folds
// stored progress, the remembered selection, and pending sync deltas onto
// the explicit "-heartpieces" ids.
migrateLegacyProgress();
migrateCollectionIds();

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isSignInPage ? <SignIn /> : <App />}</StrictMode>,
);
