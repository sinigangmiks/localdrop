import { Platform } from 'react-native';
import type { Platform as DropPlatform } from '@localdrop/core';

export const platform: DropPlatform =
  Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'unknown';

const basePeerOptions: Record<string, unknown> = (() => {
  const host = process.env.EXPO_PUBLIC_PEER_HOST;
  if (!host) return {};
  const port = Number(process.env.EXPO_PUBLIC_PEER_PORT ?? 443);
  return {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 443,
    path: process.env.EXPO_PUBLIC_PEER_PATH ?? '/',
    secure: process.env.EXPO_PUBLIC_PEER_SECURE !== 'false',
    key: process.env.EXPO_PUBLIC_PEER_KEY ?? 'peerjs',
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
    const secure = url.protocol === 'https:' || url.protocol === 'wss:';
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

const iceFromEnv = String(process.env.EXPO_PUBLIC_ICE_SERVERS ?? '')
  .split(',')
  .map((entry) => entry.trim())
  .filter((entry) => entry.length > 0);

export const iceServers: string[] | undefined = iceFromEnv.length > 0 ? iceFromEnv : undefined;

/** Optional: the deployed web app URL, used when sharing a join link. */
export const webAppUrl = process.env.EXPO_PUBLIC_WEB_URL ?? '';
