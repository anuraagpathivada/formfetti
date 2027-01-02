// Pega's Infinity Authoring tool waits for its OAuth sign-in on http://localhost:8888/callback, listening on the
// container's loopback only (seen in the container: ::ffff:127.0.0.1:8888). Docker delivers the browser's callback to
// the container's network address instead, so it would never arrive. This relay listens on the container's own network
// addresses, port 8888 (not on loopback, where the tool listens), and passes each connection to 127.0.0.1:8888.
import { createConnection, createServer } from 'node:net';
import { networkInterfaces } from 'node:os';

const PORT = 8888;
const addresses = Object.values(networkInterfaces()).flat().filter(item => item && !item.internal && item.family === 'IPv4').map(item => item.address);
for (const address of addresses) {
  createServer(socket => {
    const upstream = createConnection({ host: '127.0.0.1', port: PORT });
    socket.pipe(upstream).pipe(socket);
    const close = () => { socket.destroy(); upstream.destroy(); };
    socket.on('error', close); upstream.on('error', close);
  }).on('error', error => console.error(`[callback-relay] ${address}:${PORT}: ${error.message}`))
    .listen(PORT, address, () => console.log(`[callback-relay] ${address}:${PORT} → 127.0.0.1:${PORT} (Set up in Pega sign-in)`));
}
