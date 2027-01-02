// The files that put an exported case type app online: a Dockerfile, an nginx configuration with the forwarding to Pega
// and the security headers, and HOSTING.md for any other web server. Checked for real by scripts/verify-hosting.ts.

/** Sent with every page and file. Scripts and calls only from the app's own address; styles also inline (the UI libraries
 *  and the designs write them); pictures, videos and embedded pages from any https address, because a case can hold one. */
export const SECURITY_HEADERS: [string, string][] = [
  ['Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self' data:; img-src 'self' data: blob: https:; media-src 'self' blob: https:; frame-src https: blob:; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"],
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  ['Referrer-Policy', 'no-referrer'],
  ['Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()'],
  ['Cross-Origin-Opener-Policy', 'same-origin'],
  ['Strict-Transport-Security', 'max-age=31536000'],
];

const HEADERS_CONF = `# Security headers, sent with every page and file of the app.
# "always" also covers error answers. If a part of your app is blocked, the browser's console names the rule.
${SECURITY_HEADERS.map(([name, value]) => `add_header ${name} "${value}" always;`).join('\n')}
`;

const NGINX_CONF = `# The app's web server: its files, its links, and the calls it forwards to Pega. PEGA_SERVER and PEGA_PRWEB are filled in
# when the container starts (hosting/pega.envsh).

# The address after /pega-api exactly as the browser sent it. nginx would otherwise decode it, which breaks case and
# assignment keys with spaces or slashes.
map $request_uri $pega_path {
  default "";
  "~^/pega-api(?<rest>/.*)$" $rest;
}

server {
  listen 8080;
  server_name _;
  server_tokens off;
  root /usr/share/nginx/html;
  # Largest attachment people can add. Pega has a limit of its own.
  client_max_body_size 50m;

  gzip on;
  gzip_vary on;
  gzip_min_length 1024;
  gzip_types text/css application/javascript text/javascript application/json image/svg+xml;

  # Pega's address is looked up again while running, as cloud addresses change.
  resolver \${NGINX_LOCAL_RESOLVERS} valid=60s;
  proxy_http_version 1.1;
  proxy_set_header Connection "";
  # Only what Pega needs to know about the visitor: no cookies of this address, no addresses a visitor could make up.
  proxy_set_header Cookie "";
  proxy_set_header X-Forwarded-Host "";
  proxy_set_header X-Forwarded-For $remote_addr;
  proxy_connect_timeout 10s;
  proxy_read_timeout 120s;
  # Pega's certificate is checked. Never turn this off: for a company certificate authority, see HOSTING.md.
  proxy_ssl_server_name on;
  proxy_ssl_verify on;
  proxy_ssl_verify_depth 5;
  proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;

  # Pega's DX API. The signed-in person's token is in the call; Pega decides what they may see.
  # An address that climbs out (.. or Java's ;) is refused. An answer opened as a page can do nothing in the app's name.
  location ^~ /pega-api/ {
    # Compressing here would change Pega's version header (ETag), and Pega would refuse the next save.
    gzip off;
    if ($request_uri ~* "^[^?]*(;|(/|%2f)(\\.|%2e)+(/|%2f|\\?|$))") { return 400; }
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    proxy_hide_header Set-Cookie;
    proxy_pass \${PEGA_SERVER}/api/application/v2$pega_path;
  }
  # Only the exchange of a sign-in code for a token.
  location = /pega-oauth/token {
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    proxy_hide_header Set-Cookie;
    set $pega_token \${PEGA_PRWEB}/PRRestService/oauth2/v1/token;
    proxy_pass $pega_token;
  }
  location /pega-oauth/ { return 404; }

  location = /healthz { access_log off; default_type text/plain; return 200 "ok\\n"; }
  location ~ /\\. { return 404; }

  # Files with a version in their name never change.
  location /assets/ {
    include /etc/nginx/app-headers.conf;
    add_header Cache-Control "public, max-age=31536000, immutable";
    try_files $uri =404;
  }
  # Everything else is the app, so that links such as /case/RC-1 work.
  location / {
    include /etc/nginx/app-headers.conf;
    add_header Cache-Control "no-cache";
    try_files $uri /index.html;
  }
}
`;

const ENVSH = `# Read by nginx's start script: checks PEGA_SERVER and derives the part before /app/, where Pega's sign-in lives.
while [ "$PEGA_SERVER" != "\${PEGA_SERVER%/}" ]; do PEGA_SERVER="\${PEGA_SERVER%/}"; done
case "$PEGA_SERVER" in
  https://*) ;;
  *) echo "PEGA_SERVER must be the Pega address with the application path, such as https://pega.example.com/prweb/app/myapp" >&2; exit 1 ;;
esac
export PEGA_SERVER
export PEGA_PRWEB="\${PEGA_SERVER%%/app/*}"
`;

const DOCKERFILE = `# Builds the app, then serves it with nginx as a normal user on port 8080. See HOSTING.md.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
COPY . .
# Both end up in the app's public files: an address and a public client ID. Never pass a secret or a token here.
ARG VITE_PEGA_SERVER
ARG VITE_PEGA_CLIENT_ID
ARG VITE_PEGA_CASE_TYPE=
ARG VITE_PEGA_CASE_LIST=
RUN test -n "$VITE_PEGA_SERVER" && test -n "$VITE_PEGA_CLIENT_ID" || { echo "Set --build-arg VITE_PEGA_SERVER=... and VITE_PEGA_CLIENT_ID=..." >&2; exit 1; }
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
ARG VITE_PEGA_SERVER
ENV PEGA_SERVER=$VITE_PEGA_SERVER NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY hosting/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY hosting/security-headers.conf /etc/nginx/app-headers.conf
COPY --chmod=755 hosting/pega.envsh /docker-entrypoint.d/16-pega.envsh
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
`;

const DOCKERIGNORE = `node_modules
dist
.git
# Settings of your own computer, which can hold a token.
.env*
*.md
design.json
`;

const hostingGuide = (name: string, shadcn: boolean) => `# Put ${name} online

The app is a set of files plus two forwarding rules to Pega. It has no server code and no database, and it holds no password or
secret. People sign in with Pega, and Pega decides what they may see and do.

## Before real people use it

- [ ] Your own team has reviewed the code and the access rules **in Pega**. Hiding a field on a screen doesn't protect its data.
- [ ] The app has an \`https://\` address. Sign-in doesn't work on plain http, except on \`localhost\`.
- [ ] The app has a host name of its own, such as \`https://claims.example.com/\`. It doesn't work under a path, such as
      \`https://portal.example.com/claims/\`.
- [ ] People's browsers can reach Pega: signing in happens on Pega's own page.
- [ ] The OAuth client in Pega is **public** (authorization code + PKCE), and its redirect URIs list only addresses you use.
- [ ] \`npm audit\` shows nothing you can't explain. Update the packages and run it again regularly.
- [ ] You have tried it with the keyboard and a screen reader.

## With Docker

The image works wherever containers run, such as Kubernetes, Amazon ECS or Azure Container Apps.

1. In Pega, add the app's address, such as \`https://claims.example.com/\`, to the OAuth client's redirect URIs.
2. Run \`npm install\`${shadcn ? ' and \`npm run ui:add\`' : ''} once in this folder, and keep \`package-lock.json\`${shadcn ? ' and \`src/components/ui\`' : ''} with the code.
3. Build the image:

   \`\`\`bash
   docker build -t my-app \\
     --build-arg VITE_PEGA_SERVER=https://pega.example.com/prweb/app/myapp \\
     --build-arg VITE_PEGA_CLIENT_ID=<the public client's ID> .
   \`\`\`

4. Start it: \`docker run -p 8080:8080 my-app\`.
5. Put your load balancer or ingress in front of it. It provides https and sends requests to port 8080. Its health check is
   \`/healthz\`.

Build one image for each Pega server: the address and the client ID become part of the app's files.

The container needs to reach Pega over https, by its full DNS name: names from a hosts file (Kubernetes \`hostAliases\`) and short
service names aren't found. It runs as a normal user, not as root. If you make its file system read-only, keep
\`/etc/nginx/conf.d\` and \`/tmp\` writable.

**Large attachments:** the container passes files up to 50 MB. To change that, edit \`client_max_body_size\` in
\`hosting/nginx.conf.template\`. Pega and your load balancer have limits of their own.

**A certificate from your own company:** if Pega's certificate comes from your company's certificate authority, calls fail with
status 502. Mount a file with that authority's certificate over \`/etc/ssl/certs/ca-certificates.crt\`. Don't turn the check off.

## On another web server

This works for IIS, Apache, a CDN with a storage bucket, or a hosting service. \`hosting/nginx.conf.template\` is a working example.

The app needs the root of its own host name, not a path under another site.

1. Put \`VITE_PEGA_SERVER\` and \`VITE_PEGA_CLIENT_ID\` in \`.env.production.local\`, and run \`npm run build\`. The files are in
   \`dist\`.
2. Forward these two addresses:

   | From the app's address | To Pega |
   |---|---|
   | \`/pega-api/…\` | \`<VITE_PEGA_SERVER>/api/application/v2/…\` |
   | \`/pega-oauth/token\` | \`<the part of VITE_PEGA_SERVER before /app/>/PRRestService/oauth2/v1/token\` |

   Pass on the \`Authorization\` and \`If-Match\` headers and every method, and return the \`ETag\` header. Don't cache the answers, and
   don't decode the address: case keys contain spaces.
3. Answer every other address that isn't a file with \`index.html\`, so links such as \`/case/RC-1\` work.
4. Send the headers below.

## Security headers

| Header | Value |
|---|---|
${SECURITY_HEADERS.map(([header, value]) => `| \`${header}\` | \`${value}\` |`).join('\n')}

- Scripts and calls are allowed only from the app's own address. This protects the sign-in, which the browser keeps in the tab.
- Pictures, videos and embedded pages may come from any \`https\` address, because a case can hold one. List your own addresses
  instead if you know them.
- \`frame-ancestors 'none'\` and \`X-Frame-Options\` stop other sites from showing the app inside theirs. Change both if your
  portal should.
- \`Strict-Transport-Security\` makes browsers use https for this address for a year.

## What was checked

The container set-up is tested with a stand-in for Pega: the forwarding, links, headers and certificate check. Your network, load
balancer and identity provider are yours to test.
`;

/** Every file by its path in the exported app. */
export const hostingFiles = (name: string, shadcn: boolean): Record<string, string> => ({
  'HOSTING.md': hostingGuide(name.replace(/[\r\n`<>[\]]/g, ' ').trim() || 'the app', shadcn),
  Dockerfile: DOCKERFILE,
  '.dockerignore': DOCKERIGNORE,
  'hosting/nginx.conf.template': NGINX_CONF,
  'hosting/security-headers.conf': HEADERS_CONF,
  'hosting/pega.envsh': ENVSH,
});
