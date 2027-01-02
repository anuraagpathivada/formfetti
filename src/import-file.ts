// Import design: a design JSON, or a ZIP the studio exported (every export ZIP carries design.json). Only design.json
// is read from a ZIP, and only when it is small, so a crafted archive cannot make the browser unpack anything large.
import { unzipSync } from 'fflate';
import { parseDesign } from './studio.ts';
import type { Design } from './studio.ts';
import { distrustCustom } from './component-library.ts';

export const IMPORT_MAX = 2_000_000;

const isZip = (bytes: Uint8Array) => bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

/** The design in an uploaded file (JSON or studio export ZIP); throws a message the user can act on. */
export function designFromFile(bytes: Uint8Array): Design {
  if (bytes.length > IMPORT_MAX * 5) throw new Error('Choose a file smaller than 10 MB.');
  if (!isZip(bytes)) {
    if (bytes.length > IMPORT_MAX) throw new Error('Choose a design JSON smaller than 2 MB.');
    return distrustCustom(parseDesign(JSON.parse(new TextDecoder().decode(bytes))));
  }
  let entries: Record<string, Uint8Array>;
  try { entries = unzipSync(bytes, { filter: file => /(^|\/)design\.json$/.test(file.name) && file.originalSize <= IMPORT_MAX }); }
  catch { throw new Error('This ZIP could not be read.'); }
  // The export's own design.json is at the top; a ZIP re-packed into a folder has it one level down.
  const name = Object.keys(entries).sort((a, b) => a.split('/').length - b.split('/').length)[0];
  if (!name) throw new Error('This ZIP has no design.json: import a ZIP exported from the studio, or a design JSON.');
  // A file's own "approved" status is never believed: approval comes from this person's library (distrustCustom).
  return distrustCustom(parseDesign(JSON.parse(new TextDecoder().decode(entries[name]))));
}
