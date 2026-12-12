import { Platform } from 'react-native';
import type { Platform as DropPlatform } from '@localdrop/core';

export const platform: DropPlatform =
  Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'unknown';

/** Empty object keeps PeerJS on its public broker. */
export const peerOptions: Record<string, unknown> = (() => {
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

const iceFromEnv = String(process.env.EXPO_PUBLIC_ICE_SERVERS ?? '')
  .split(',')
  .map((entry) => entry.trim())
  .filter((entry) => entry.length > 0);

export const iceServers: string[] | undefined = iceFromEnv.length > 0 ? iceFromEnv : undefined;

/** Optional: the deployed web app URL, used when sharing a join link. */
export const webAppUrl = process.env.EXPO_PUBLIC_WEB_URL ?? '';
