#!/usr/bin/env node
// Prints the link that links a browser to the local studio (src/studio-token.ts): open it once per browser. The key
// comes from .studio-local/studio-key (readable only by this computer account); the studio makes it on its first start.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try {
  const key = readFileSync(path.join(root, '.studio-local', 'studio-key'), 'utf8').trim();
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('bad key');
  console.log(`http://127.0.0.1:5173/link-browser?key=${key}`);
} catch {
  console.error('No studio key yet: start the studio once (npm start), then run this again.');
  process.exit(1);
}
