import { parseAvatar, type AvatarCrop } from './protocol';
import type { PeerDataConnectionLike } from './session';

export interface KnownPeerRecord {
  peerSig: string;
  name: string;
  platform: string;
  avatarHash?: string;
  avatarCrop?: AvatarCrop;
  updatedAt: number;
  lastSeenAt: number;
}

export interface PeerResourceStore {
  hasAvatarHash(hash: string): boolean;
  loadAvatar(hash: string): Promise<string | undefined>;
  saveAvatar(hash: string, dataUrl: string): Promise<void> | void;
  upsertPeer(peer: KnownPeerRecord): void;
  getPeer?(peerSig: string): KnownPeerRecord | undefined;
}

export const DEFAULT_AVATAR_CACHE_LIMIT = 16;
export const AVATAR_STREAM_CHUNK_CHARS = 16_000;
export const AVATAR_STREAM_BATCH_SIZE = 4;
export const AVATAR_STREAM_HIGH_BUFFER = 192 * 1024;
export const AVATAR_STREAM_PAUSE_MS = 12;

export class AvatarLruCache {
  private readonly map = new Map<string, string>();
  private readonly limit: number;

  constructor(limit = DEFAULT_AVATAR_CACHE_LIMIT) {
    this.limit = Math.max(1, limit);
  }

  get size(): number {
    return this.map.size;
  }

  has(hash: string): boolean {
    return this.map.has(hash);
  }

  get(hash: string): string | undefined {
    const value = this.map.get(hash);
    if (value === undefined) return undefined;
    // Refresh recency
    this.map.delete(hash);
    this.map.set(hash, value);
    return value;
  }

  set(hash: string, value: string): void {
    if (this.map.has(hash)) {
      this.map.delete(hash);
    } else if (this.map.size >= this.limit) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(hash, value);
  }

  clear(): void {
    this.map.clear();
  }
}

export class AvatarChunkAssembler {
  private readonly pending = new Map<string, { total: number; parts: string[] }>();

  ingest(key: string, total: number, index: number, chunk: string): string | null {
    const existing = this.pending.get(key);
    const entry =
      existing && existing.total === total
        ? existing
        : { total, parts: new Array<string>(total) };
    entry.parts[index] = chunk;
    this.pending.set(key, entry);

    for (let i = 0; i < entry.total; i += 1) {
      if (typeof entry.parts[i] !== 'string') return null;
    }
    this.pending.delete(key);
    return parseAvatar(entry.parts.join('')) ?? null;
  }

  deleteByPrefix(prefix: string): void {
    for (const key of this.pending.keys()) {
      if (key === prefix || key.startsWith(`${prefix}:`)) {
        this.pending.delete(key);
      }
    }
  }

  clear(): void {
    this.pending.clear();
  }
}

export async function streamAvatarChunks(options: {
  conn: PeerDataConnectionLike;
  avatar: string;
  chunkChars?: number;
  isCancelled: () => boolean;
  makePacket: (index: number, total: number, chunk: string) => string;
}): Promise<void> {
  const chunkChars = options.chunkChars ?? AVATAR_STREAM_CHUNK_CHARS;
  const total = Math.ceil(options.avatar.length / chunkChars);
  if (total < 1) return;

  for (let start = 0; start < total; start += AVATAR_STREAM_BATCH_SIZE) {
    if (options.isCancelled() || options.conn.open === false) return;
    const end = Math.min(total, start + AVATAR_STREAM_BATCH_SIZE);
    for (let index = start; index < end; index += 1) {
      if (options.isCancelled()) return;
      const chunk = options.avatar.slice(index * chunkChars, (index + 1) * chunkChars);
      try {
        options.conn.send(options.makePacket(index, total, chunk));
      } catch {
        return;
      }
    }
    if (end < total) {
      const buffered = options.conn.dataChannel?.bufferedAmount ?? 0;
      if (buffered > AVATAR_STREAM_HIGH_BUFFER) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, AVATAR_STREAM_PAUSE_MS);
          (timer as { unref?: () => void }).unref?.();
        });
      } else {
        await Promise.resolve();
      }
    }
  }
}
