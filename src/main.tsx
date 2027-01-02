import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { ErrorBoundary, reloadForNewVersion } from './ErrorBoundary';
import { HOSTED, HostedGate } from './HostedGate';
import './index.css';
import { Tips } from './Tips';
import './tips.css';
import './gate.css';

// Hosted site only: Vercel Web Analytics (cookieless, anonymous page views). The script and its reports stay on the
// studio's own address (/_vercel/insights), so the CSP (script-src/connect-src 'self') needs no change.
if (HOSTED) {
  const script = document.createElement('script');
  script.src = '/_vercel/insights/script.js';
  script.defer = true;
  document.head.appendChild(script);
}

// After a release, an open page may ask for files of the version it was loaded with: load the current version instead.
window.addEventListener('vite:preloadError', event => { if (reloadForNewVersion()) event.preventDefault(); });

// Loaded only when it may run: on the hosted site, after sign-in (HostedGate).
const App = lazy(() => import('./App'));
const studio = <Suspense fallback={null}><App /></Suspense>;

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><Tips />{HOSTED ? <HostedGate>{studio}</HostedGate> : studio}</ErrorBoundary></React.StrictMode>);
