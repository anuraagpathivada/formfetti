// Review F6 (rest): the local runners' dev proxies have no key of their own, so a program on this computer can send a
// request that looks like the runner page (Origin is just a header to it) and point /runner-server at another address.
// Pega's own background calls carry the person's Pega token and go to that address. The guard closes it at the token:
// once Pega has issued a token through /pega-token, the runner sends tokens only to that server, and /runner-server
// cannot move it elsewhere (reload the runner to sign in to another server).

/** The origin of an https server URL ("https://host"), or '' when it is not one. */
function originOf(server) {
  try { const url = new URL(String(server)); return url.protocol === 'https:' ? url.origin : ''; } catch { return ''; }
}

function createTokenGuard() {
  let issuer = '';
  return {
    /** A token request to `server` succeeded: tokens belong to that server from now on. */
    issued(server) { const origin = originOf(server); if (origin) issuer = origin; },
    /** Why `server` may not become the runner's server, or '' when it may (no token yet, or the same server). */
    switchProblem(server) {
      const origin = originOf(server);
      return issuer && origin !== issuer ? `The runner is signed in to ${issuer}; reload it to use another Pega server.` : '';
    },
    /** Why a call to `server` may not carry the Authorization header, or '' when it may. */
    sendProblem(server, hasAuthorization) {
      if (!hasAuthorization || !issuer) return '';
      return originOf(server) === issuer ? '' : `The Pega token is only sent to the server that issued it (${issuer}).`;
    },
    get issuer() { return issuer; },
  };
}

module.exports = { createTokenGuard, originOf };
