// Serves .vercel/output (from scripts/build-hosted.mjs) the way Vercel does: config.json routes and headers,
// static files, and the Node functions. For local checks and the pen tests (scripts/pentest-hosted.mjs).
// Usage: PORT=5176 STUDIO_ORIGIN=http://127.0.0.1:5176 SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… node scripts/serve-hosted.mjs
// OUTPUT=.vercel-runner-25/.vercel/output (and RUNNER_ORIGIN) serves an online runner instead (scripts/build-runner-hosted.mjs).
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.OUTPUT || '.vercel/output';
const config = JSON.parse(readFileSync(`${root}/config.json`, 'utf8'));
const port = Number(process.env.PORT ?? 5176);
const types = { '.map': 'application/json', '.txt': 'text/plain', '.woff': 'font/woff', '.ttf': 'font/ttf', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const functions = {};
const fn = async name => functions[name] ??= (await import(pathToFileURL(`${root}/functions/api/${name}.func/index.mjs`).href)).default;

function staticFile(path) {
  const file = normalize(join(root, 'static', decodeURIComponent(path)));
  if (!file.startsWith(normalize(join(root, 'static')))) return null;
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://local');
  let path = url.pathname;
  // Vercel itself serves Web Analytics on the site's own address (src/main.tsx): an empty script and accepted page views
  // here, so the local copy behaves like the deployed one (else the SPA fallback answers HTML and the browser refuses it).
  if (path.startsWith('/_vercel/insights/')) {
    if (path.endsWith('.js')) { res.setHeader('Content-Type', 'text/javascript'); res.end(''); } else { res.statusCode = 204; res.end(); }
    return;
  }
  for (const route of config.routes) {
    if (route.handle === 'filesystem') {
      const file = staticFile(path);
      if (file) { res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream'); res.end(readFileSync(file)); return; }
      continue;
    }
    const match = new RegExp(`^${route.src}$`).exec(path);
    if (!match) continue;
    // `has` cookies as Vercel reads them: present, with exactly this value.
    if (route.has && !route.has.every(need => need.type === 'cookie' && (req.headers.cookie ?? '').split(/;\s*/).includes(`${need.key}=${need.value.eq}`))) continue;
    for (const [key, value] of Object.entries(route.headers ?? {})) res.setHeader(key, value);
    if (route.continue) continue;
    if (route.status === 404) { res.statusCode = 404; res.end('Not found'); return; }
    if (route.status && !route.dest) { res.statusCode = route.status; res.end(); return; }
    const dest = route.dest.replace(/\$(\d)/g, (_, index) => match[Number(index)] ?? '');
    const target = new URL(dest, 'http://local');
    if (target.pathname.startsWith('/api/')) {
      for (const [key, value] of url.searchParams) if (!target.searchParams.has(key)) target.searchParams.append(key, value);
      req.url = target.pathname + target.search;
      return (await fn(target.pathname.slice(5)))(req, res);
    }
    path = target.pathname;
    const file = staticFile(path);
    if (file) { res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream'); res.end(readFileSync(file)); return; }
  }
  res.statusCode = 404; res.end('Not found');
}).listen(port, '127.0.0.1', () => console.log(`Hosted ${root} (local copy) on http://127.0.0.1:${port}`));
