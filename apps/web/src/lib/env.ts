import type { PeerConstructor } from '@localdrop/core';
import Peer from 'peerjs';

/**
 * PeerJS is loaded once here so the rest of the app depends only on the small
 * structural interface from @localdrop/core.
 */
export const PeerImpl = Peer as unknown as PeerConstructor;

const env = import.meta.env;

function numberOr(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Empty object means "use the PeerJS public broker". Point these at your own
 * peerjs-server (see apps/signaling) for LAN-only or private deployments.
 */
export const peerOptions: Record<string, unknown> = (() => {
  const host = env.VITE_PEER_HOST as string | undefined;
  if (!host) return {};
  return {
    host,
    port: numberOr(env.VITE_PEER_PORT as string | undefined, 443),
    path: (env.VITE_PEER_PATH as string | undefined) || '/',
    secure: (env.VITE_PEER_SECURE as string | undefined) !== 'false',
    key: (env.VITE_PEER_KEY as string | undefined) || 'peerjs',
  };
})();

const iceFromEnv = String(env.VITE_ICE_SERVERS ?? '')
  .split(',')
  .map((entry: string) => entry.trim())
  .filter((entry: string) => entry.length > 0);

export const iceServers: string[] | undefined = iceFromEnv.length > 0 ? iceFromEnv : undefined;
