# LocalDrop

Hassle-free local file sharing between phones and browsers. Pair two devices with a 6-character code (or QR code) and transfer files directly over WebRTC — nothing is uploaded to a server.

## Monorepo structure

| Path | Description |
| --- | --- |
| `packages/core` | Shared protocol, chunking, sender/receiver engine, room codes, and PeerJS session wrapper (`@localdrop/core`). |
| `apps/web` | React + Vite web app (PWA) ready for Vercel (`@localdrop/web`). |
| `apps/mobile` | Expo / React Native mobile app ready for Android APK builds via EAS (`@localdrop/mobile`). |
| `apps/signaling` | Optional self-hosted PeerJS signaling server (Node / Docker). |

## Local development

Requires Node.js >= `20.19.0` (see `.nvmrc`).

```bash
npm install
```

`postinstall` automatically builds `@localdrop/core`.

Run the web app:

```bash
npm run dev:web
```

Run tests, typechecks, and web build:

```bash
npm run typecheck
npm test
npm run build:web
```

Run the mobile app:

```bash
npm run dev:mobile
```

> **Note on Expo Go:** `@localdrop/mobile` uses `react-native-webrtc`, which requires native code. Use an EAS **development** or **preview** (APK) build rather than Expo Go.

## Publish to GitHub

```bash
git init
git add .
git commit -m "Initial commit: LocalDrop monorepo"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

GitHub Actions (`.github/workflows/ci.yml`) runs `typecheck`, `test`, and `build:web` automatically on every push and pull request to `main`.

## Deploy the web app to Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
2. Leave **Root Directory** at the repository root (`.`). Vercel automatically reads `vercel.json`:
   - Install Command: `npm ci`
   - Build Command: `npm run build:web`
   - Output Directory: `apps/web/dist`
3. Environment variables are **optional** (by default the app uses the public PeerJS broker). To point at a self-hosted signaling server or custom STUN/TURN servers, copy the variables from `apps/web/.env.example`.
4. Deploy. Every push to `main` redeploys automatically.

## Build the Android APK with Expo EAS

1. Install the EAS CLI and sign in:

   ```bash
   npm install -g eas-cli
   eas login
   ```

2. Link the mobile project to your Expo account (this adds `extra.eas.projectId` to `apps/mobile/app.json`):

   ```bash
   cd apps/mobile
   eas init
   ```

3. Build an installable Android APK using the `preview` profile defined in `apps/mobile/eas.json`:

   ```bash
   eas build -p android --profile preview
   ```

   To build a Play Store bundle (`.aab`) instead:

   ```bash
   eas build -p android --profile production
   ```

4. Optional: set `EXPO_PUBLIC_WEB_URL` to your Vercel deployment URL (e.g. `https://localdrop.vercel.app`) in EAS environment variables or `apps/mobile/.env` so shared codes include a one-tap join link. See `apps/mobile/.env.example` for all options.

5. Optional: connect your GitHub repo in the Expo dashboard (**Project → GitHub**) to trigger EAS builds automatically on push.

## Optional self-hosted signaling server

By default both apps use the public PeerJS cloud broker only to exchange WebRTC handshakes (file bytes always flow peer-to-peer). For LAN-only or private deployments:

```bash
docker compose up -d
```

See [apps/signaling/README.md](apps/signaling/README.md) for TLS/reverse-proxy details.

## License

MIT
