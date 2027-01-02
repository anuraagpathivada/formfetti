# Security policy

## Reporting a vulnerability

Please report security problems privately, not as a public issue: use **Report a vulnerability** under the repository's
**Security** tab (GitHub's private vulnerability reporting).

Include:

- the version or commit, and whether you used the local studio (`npm start`), Docker, or the online studio;
- what you did and what you saw (steps, requests, screenshots);
- what an attacker could gain.

Leave out your Pega server's address, credentials, tokens and any customer data.

You will get an answer. Please allow time for a fix before you publish details.

## Supported versions

Fixes go into the latest commit on `main`. Older commits are not patched; update to the latest one.

## Scope

In scope: the studio, its local servers, the Pega runners, the setup helper, the Docker image, the online studio and its
publishing service, and the code the studio exports.

Out of scope: Pega Infinity itself and Pega's own packages (report those to Pega), and problems that need an attacker
already signed in to your machine or your Pega server.

How the studio keeps secrets, which guards its servers have and how it was tested: [docs/security.md](docs/security.md).
