#!/bin/sh
# First start: installs every dependency (npm run setup: the studio, both runners, Pega's publish packages and check
# files) into the volumes compose mounts on those folders; later starts reuse them, and install again only when a lock
# file or the list of Pega's packages changed.
set -e
cd /app
stamp=$(cat package-lock.json pega-runner/package-lock.json pega-runner/sdk26/package-lock.json scripts/publish-packages.mjs scripts/fetch-pega-vendor.mjs | sha256sum | cut -c1-16)
if [ "$(cat node_modules/.docker-installed 2>/dev/null)" != "$stamp" ]; then
  echo "First start (or new dependencies): installing, this takes several minutes..."
  npm run setup
  echo "$stamp" > node_modules/.docker-installed
fi
# Pega's authoring tool listens for its sign-in callback on the container's loopback only: relay it (callback-relay.mjs).
node docker/callback-relay.mjs &
exec npm start
