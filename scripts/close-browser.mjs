/** Closes a check's browser (and its Vite server). Chrome does not always report that it closed (seen 2026-12-29), so the
 *  results never wait for it longer than 5 s; the scripts end with process.exit. */
export const closeBrowser = (browser, server) => Promise.race([
  Promise.allSettled([browser.close(), server?.close()]),
  new Promise(resolve => { setTimeout(resolve, 5000); }),
]);
