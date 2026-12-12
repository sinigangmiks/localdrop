/**
 * Minimal PeerJS signaling server.
 *
 * This is only a matchmaker: it relays SDP offers/answers and ICE candidates.
 * File bytes never pass through it — once the two peers connect, traffic is
 * direct (or via TURN, if you configure one).
 */
const { PeerServer } = require('peer');

const port = Number(process.env.PORT || 9000);
const path = process.env.PEER_PATH || '/';
const key = process.env.PEER_KEY || 'peerjs';
const proxied = process.env.PROXIED === 'true';
const allowDiscovery = process.env.ALLOW_DISCOVERY === 'true';

const server = PeerServer({
  port,
  path,
  key,
  proxied,
  allow_discovery: allowDiscovery,
  // How long a dropped socket is kept around waiting for a reconnect.
  expire_timeout: Number(process.env.EXPIRE_TIMEOUT || 5000),
  alive_timeout: Number(process.env.ALIVE_TIMEOUT || 60000),
});

server.on('connection', (client) => {
  console.log(`[peer] connected ${client.getId()}`);
});

server.on('disconnect', (client) => {
  console.log(`[peer] disconnected ${client.getId()}`);
});

console.log(`[localdrop] signaling server on :${port} (path "${path}", key "${key}")`);

const shutdown = () => {
  console.log('[localdrop] shutting down');
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
