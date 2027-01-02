import type { Browser } from 'playwright-core';
export declare const closeBrowser: (browser: Browser, server?: { close(): Promise<void> }) => Promise<unknown>;
