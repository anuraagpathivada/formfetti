// Types for scripts/fetch-pega-vendor.mjs (the .ts checks import it; npm run typecheck:node reads this).
export declare const VENDOR: string;
export declare const SOURCES: Array<{ version: string; integrity: string; copy: Array<[string, string]> }>;
export declare function vendorReady(): boolean;
export declare function fetchPegaVendor(options?: { force?: boolean; log?: (message: string) => void }): void;
/** A path inside .pega-vendor, fetching it first when missing. */
export declare function vendorPath(...parts: string[]): string;
