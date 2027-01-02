// The component sandbox page on the local dev server (vite.config.ts): what it may load from its opaque origin, and its
// security policy (the online studio's is sandboxHeaders in scripts/build-hosted.mjs).

/** What the component sandbox page loads from an opaque origin (vite.config.ts adds an open CORS header to those GETs only). */
export function sandboxModule(url: string): boolean {
  const path = url.split('?')[0];
  if (path.includes('..') || path.includes('%')) return false;
  return path === '/component-sandbox.html' || path.startsWith('/src/sandbox/') || path.startsWith('/node_modules/.vite/deps/')
    || path === '/@vite/client' || path === '/@react-refresh' || /^(\/@fs\/.+)?\/node_modules\/vite\/dist\/client\/[\w.-]+\.m?js$/.test(path);
}

/** The local runners (react-sdk 25.1 and 26.1). */
export const RUNNER_PORTS = [3502, 3503];
/** The sandbox page's security policy on the dev server: sandboxed, run component code, connect nowhere, framed by the
 *  studio and the runners only. */
export function sandboxPolicy(host: string): string {
  const self = /^(127\.0\.0\.1|localhost):\d{2,5}$/.test(host) ? host : '127.0.0.1:5173';
  const port = self.split(':')[1];
  // The studio frames it, and so do the runners (Run in Pega draws your React components in it: SandboxComponent).
  const studios = [`http://127.0.0.1:${port}`, `http://localhost:${port}`, ...RUNNER_PORTS.flatMap(runner => [`http://localhost:${runner}`, `http://127.0.0.1:${runner}`])].join(' ');
  return [
    // The page sandboxes itself (an opaque origin even if something frames it without the sandbox attribute).
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src http://${self} 'unsafe-eval' 'unsafe-inline'`,
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com data:',
    'img-src data: blob:',
    "connect-src 'none'",
    `frame-ancestors ${studios}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

/** What the local studio page may show in a frame (the online studio's frame-src in scripts/build-hosted.mjs): itself (the
 *  component sandbox, preview frames), blob/data previews, the local runners and the opt-in live map. A component in
 *  the sandbox that navigates its frame elsewhere (to carry data out) is refused. */
export function studioFramePolicy(host: string): string {
  const self = /^(127\.0\.0\.1|localhost):\d{2,5}$/.test(host) ? host : '127.0.0.1:5173';
  const port = self.split(':')[1];
  const local = [port, ...RUNNER_PORTS].flatMap(each => [`http://127.0.0.1:${each}`, `http://localhost:${each}`]);
  return `frame-src 'self' blob: data: ${local.join(' ')} https://www.openstreetmap.org`;
}
