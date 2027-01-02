# Formfetti for one person, in a container (docs/hosting.md "Docker").
# The image holds the studio's own source, Node and Java only. Every dependency, including Pega's packages (component
# builder, Cosmos, the runners' Pega SDK and ConstellationJS, Pega's lint and check files), is downloaded on the first
# start by `npm run setup` into volumes (docker/compose.yaml), from npm, under the package owners' terms: nothing of
# Pega's is in the image.
FROM node:24-bookworm-slim

# Java 17 runs Pega's Infinity Authoring tool (Set up in Pega); git and certificates for npm.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openjdk-17-jre-headless git ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --chown=node:node . .
# The folders the compose volumes mount on, owned by the user the studio runs as (a new volume copies this ownership).
RUN chmod +x docker/start.sh \
 && mkdir -p node_modules pega-runner/node_modules pega-runner/sdk26/node_modules .publish-modules .pega-vendor .studio-authoring \
 && chown -R node:node /app/node_modules /app/pega-runner/node_modules /app/pega-runner/sdk26/node_modules /app/.publish-modules /app/.pega-vendor /app/.studio-authoring \
 && chown node:node /app

USER node
# Listen on every interface inside the container; compose publishes the ports on the host's 127.0.0.1 only.
ENV STUDIO_BIND_HOST=0.0.0.0
EXPOSE 5173 3502 3503 8888
ENTRYPOINT ["docker/start.sh"]
