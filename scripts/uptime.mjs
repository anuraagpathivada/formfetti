// Checks every online piece once and says which are down (docs/monitoring.md lists the same addresses for an
// uptime service that checks every few minutes and alerts).
//   npm run uptime                 the live addresses
//   STUDIO=… RUNNER_25=… RUNNER_26=… DOCS=… npm run uptime   other addresses (e.g. a staging copy)
// Exit code 1 when anything is down.
const studio = process.env.STUDIO ?? 'https://formfetti.vercel.app';
const checks = [
  ['Studio page', `${studio}/`, status => status === 200],
  ['Studio functions + database', `${studio}/api/health`, status => status === 200],
  ['Publisher 25.1', `${studio}/api/publish-25/health`, status => status === 200],
  ['Publisher 26.1', `${studio}/api/publish-26/health`, status => status === 200],
  ['Runner 25.1', `${process.env.RUNNER_25 ?? 'https://formfetti-runner-25.vercel.app'}/api/health`, status => status === 200],
  ['Runner 26.1', `${process.env.RUNNER_26 ?? 'https://formfetti-runner-26.vercel.app'}/api/health`, status => status === 200],
  ['Docs', `${process.env.DOCS ?? 'https://formfetti-docs.vercel.app'}/`, status => status === 200],
];
let down = 0;
await Promise.all(checks.map(async ([name, url, healthy]) => {
  const started = Date.now();
  const answer = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000) }).catch(error => ({ status: 0, error }));
  const ok = healthy(answer.status);
  if (!ok) down++;
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(30)} ${String(answer.status || 'no answer').padEnd(10)} ${Date.now() - started} ms  ${url}`);
}));
console.log(down ? `${down} of ${checks.length} down.` : `All ${checks.length} up.`);
process.exit(down ? 1 : 0);
