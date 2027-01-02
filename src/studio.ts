// The studio's design model and generators. Split in two modules (review B3); every import of './studio.ts' keeps working:
// - studio-model.ts: component kinds, the catalogue, nodes and designs, tree edits, the design parser;
// - studio-export.ts: blueprints, React SDK code, run payloads and Pega templates.
export * from './studio-model.ts';
export * from './studio-export.ts';
