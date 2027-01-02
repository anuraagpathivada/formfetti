// Types for scripts/run-tests.mjs (src/studio.test.ts imports it to check that no test file is left out).
export declare const TEST_DIRS: string[];
/** Every *.test.ts under src/, server/ and scripts/ (relative to the repo root, '/' separators, sorted). */
export declare function testFiles(base?: string): string[];
