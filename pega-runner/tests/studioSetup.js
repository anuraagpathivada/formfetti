// jsdom gaps that Pega's Cosmos components rely on (studio runner tests only).
window.matchMedia ??= query => ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false });
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
// Cosmos 9 (Pega 26.1) creates a CSS Custom Highlight at import time; it skips highlighting when CSS.highlights is missing.
globalThis.Highlight ??= class Highlight extends Set {};
// Cosmos 9 Stages scrolls the current stage into view on mount.
Element.prototype.scrollIntoView ??= function scrollIntoView() {};
