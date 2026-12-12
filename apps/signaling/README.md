# LocalDrop signaling server

PeerJS broker, used only to introduce two devices. File bytes never transit it.

## When you need it

- You want transfers to work with no third-party service involved.
- You are running LocalDrop on a LAN with no internet access.
- You want a private deployment instead of the public PeerJS cloud broker.

## Run it

```bash
cd apps/signaling
npm install
npm start                 # ws://localhost:9000
```

Docker:

```bash
docker build -t localdrop-signaling apps/signaling
docker run -p 9000:9000 localdrop-signaling
```

## Point the apps at it

Web (`apps/web/.env.local`, rebuild required because Vite inlines env at build time):

```
VITE_PEER_HOST=192.168.1.20
VITE_PEER_PORT=9000
VITE_PEER_PATH=/
VITE_PEER_KEY=peerjs
VITE_PEER_SECURE=false
```

Mobile (`apps/mobile/.env` or EAS environment):

```
EXPO_PUBLIC_PEER_HOST=192.168.1.20
EXPO_PUBLIC_PEER_PORT=9000
EXPO_PUBLIC_PEER_PATH=/
EXPO_PUBLIC_PEER_KEY=peerjs
EXPO_PUBLIC_PEER_SECURE=false
```

## Production note

A page served over HTTPS cannot open a plain `ws://` socket. If the web app is
on Vercel (HTTPS), the broker must be reachable over `wss://` with a valid
certificate — put it behind a reverse proxy (Caddy, Traefik, Cloudflare) or run
it on a host that terminates TLS, then set `VITE_PEER_SECURE=true`.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `9000` | Listen port |
| `PEER_PATH` | `/` | HTTP path the broker is mounted on |
| `PEER_KEY` | `peerjs` | Shared key; must match the clients |
| `PROXIED` | `false` | Set `true` behind a reverse proxy that strips the path |
| `ALLOW_DISCOVERY` | `false` | Experimental PeerJS peer listing; leave off |
| `EXPIRE_TIMEOUT` | `5000` | ms a disconnected socket may reconnect |
| `ALIVE_TIMEOUT` | `60000` | ms before an idle peer is dropped |
