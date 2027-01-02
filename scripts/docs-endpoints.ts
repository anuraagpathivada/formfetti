// Prints docs/dx-api-endpoints.md from the endpoint catalogue in src/dx-api.ts:
//   node --experimental-strip-types scripts/docs-endpoints.ts > docs/dx-api-endpoints.md
import { dxEndpoints } from '../src/dx-api.ts';

const esc = (value: unknown) => String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const groups = [...new Set(dxEndpoints.map(item => item.group))];
let out = `# DX API v2 endpoint catalogue

Generated from \`dxEndpoints\` in \`src/dx-api.ts\` (${dxEndpoints.length} endpoints). The workbench API explorer offers every one of them. **Checked live** notes come from Pega Infinity 26.1.1 (2026-11-13; Pulse likes, replies, mentions and followers 2026-11-15). Paths are relative to \`<server>/prweb/app/<alias>/api/application/v2/\`.

Regenerate: \`node --experimental-strip-types scripts/docs-endpoints.ts > docs/dx-api-endpoints.md\`.
`;
for (const group of groups) {
  out += `\n## ${group}\n\n| ID | Method | Path | What it does | Checked live |\n|---|---|---|---|---|\n`;
  for (const item of dxEndpoints.filter(entry => entry.group === group)) {
    out += `| \`${item.id}\` | ${item.method} | \`${item.path}\` | ${esc(item.summary)}${item.needsETag ? ' (needs If-Match)' : ''} | ${esc(item.verified ?? item.uncertain ?? '')} |\n`;
  }
}
process.stdout.write(out);
