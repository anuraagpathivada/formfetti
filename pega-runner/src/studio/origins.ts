// Which studio may talk to this runner, fixed when the runner is built (webpack DefinePlugin):
//  - local runner (npm start): the studio on http://127.0.0.1:5173 / http://localhost:5173;
//  - online runner (scripts/build-runner-hosted.mjs): only the online studio, and Pega calls go through the runner's
//    own relay with a runner ticket instead of the local dev server.
declare const __STUDIO_ORIGINS__: string[] | undefined;
declare const __HOSTED_RUNNER__: boolean | undefined;

export const STUDIO_ORIGINS: string[] = typeof __STUDIO_ORIGINS__ !== 'undefined' && Array.isArray(__STUDIO_ORIGINS__) && __STUDIO_ORIGINS__.length
  ? __STUDIO_ORIGINS__ : ['http://127.0.0.1:5173', 'http://localhost:5173'];
export const HOSTED_RUNNER: boolean = typeof __HOSTED_RUNNER__ !== 'undefined' && __HOSTED_RUNNER__ === true;
