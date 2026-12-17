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

const basePeerOptions: Record<string, unknown> = (() => {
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

export function parseCustomServer(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) || /^wss?:\/\//i.test(trimmed)
      ? trimmed
      : `http://${trimmed}`;
    const url = new URL(withScheme);
    const secure =
      url.protocol === 'https:' ||
      url.protocol === 'wss:' ||
      (typeof window !== 'undefined' && window.location.protocol === 'https:' && !/^(localhost|127\.|192\.168\.|10\.|172\.)/.test(url.hostname));
    const port = url.port ? Number(url.port) : secure ? 443 : 9000;
    return {
      host: url.hostname,
      port: Number.isFinite(port) && port > 0 ? port : 9000,
      path: url.pathname && url.pathname !== '/' ? url.pathname : '/',
      secure,
      key: 'peerjs',
    };
  } catch {
    return null;
  }
}

export function getPeerOptions(customServer?: string): Record<string, unknown> {
  if (customServer) {
    const parsed = parseCustomServer(customServer);
    if (parsed) return parsed;
  }
  return basePeerOptions;
}

export const peerOptions: Record<string, unknown> = basePeerOptions;

const iceFromEnv = String(env.VITE_ICE_SERVERS ?? '')
  .split(',')
  .map((entry: string) => entry.trim())
  .filter((entry: string) => entry.length > 0);

export const iceServers: string[] | undefined = iceFromEnv.length > 0 ? iceFromEnv : undefined;
