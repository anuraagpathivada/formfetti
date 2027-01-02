// Bundles the setup helper (server/setup-helper.ts + the authoring server it reuses) into one file people download
// from the online studio and run with `node setup-helper.mjs`. Usage: node scripts/build-helper.mjs <out file> [studio origin]
import { build } from 'esbuild';

const out = process.argv[2] ?? 'dist/setup-helper.mjs';
const studio = process.argv[3] ?? process.env.STUDIO_ORIGIN ?? 'https://formfetti.vercel.app';
await build({
  entryPoints: ['server/setup-helper-main.ts'], outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node22',
  banner: { js: '#!/usr/bin/env node\n// Formfetti – Set up in Pega helper. Run: node setup-helper.mjs' },
  // The studio it serves is the one it was downloaded from.
  define: { 'process.env.SETUP_HELPER_STUDIO': JSON.stringify(studio) },
  legalComments: 'none', logLevel: 'warning',
});
console.log(`Setup helper ready in ${out} (for ${studio}).`);
