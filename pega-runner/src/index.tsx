import { runnerReady } from './studio/config-override';
// from react_root.js
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import TopLevelApp from '../src/samples/TopLevelApp';
import './common.css';

const outletElement = document.getElementById('outlet');

// Online: the runner ticket must be a cookie before the SDK starts (its first step can leave for the Pega sign-in).
if (outletElement) runnerReady.finally(() => {
  const root = createRoot(outletElement);
  root.render(
    <BrowserRouter>
      <TopLevelApp />
    </BrowserRouter>
  );
});
