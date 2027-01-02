#!/usr/bin/env node
// Formfetti for your own AI tool, as an MCP server on standard input and output (docs/own-ai-tool.md says how to connect it).
// Standard output carries the protocol only, so everything that wants to print goes to standard error.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['log', 'info', 'debug', 'dir', 'table']) console[name] = (...said) => console.error(...said);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 15)) {
  console.error(`Formfetti needs Node 22.15 or newer (24 is best). This is ${process.versions.node}.`);
  process.exit(1);
}
if (process.features.typescript) {
  try { const { serve } = await import('../server/own-tool-mcp.ts'); serve(root); }
  catch (error) { console.error(error?.code === 'ERR_MODULE_NOT_FOUND' ? `Run npm run setup in ${root} first.` : error); process.exit(1); }
} else {
  // Older Node 22 reads TypeScript only with this flag.
  const child = spawn(process.execPath, ['--no-warnings', '--experimental-strip-types', fileURLToPath(import.meta.url)], { stdio: 'inherit' });
  child.on('exit', code => process.exit(code ?? 1));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
}
