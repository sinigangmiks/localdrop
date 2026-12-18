import type { KnownPeerRecord, PeerResourceStore } from '@localdrop/core';
import { Directory, File, Paths } from 'expo-file-system';

const MANIFEST_FILENAME = 'ld-known-peers.json';
const AVATAR_FILE_PREFIX = 'ld-kp-';
const MAX_KNOWN_PEERS = 50;
const MAX_CACHED_AVATARS = 48;

interface KnownPeersManifest {
  peers: Record<string, KnownPeerRecord>;
  avatarOrder: string[];
  avatarExts: Record<string, string>;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  let pad = 0;
  if (len >= 2) {
    if (clean[len - 1] === '=') pad += 1;
    if (clean[len - 2] === '=') pad += 1;
  }
  const out = new Uint8Array(Math.max(0, Math.floor((len * 3) / 4) - pad));
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]!);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]!);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]!);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]!);
    if (c0 < 0 || c1 < 0) break;
    const triple = (c0 << 18) | (c1 << 12) | ((c2 >= 0 ? c2 : 0) << 6) | (c3 >= 0 ? c3 : 0);
    if (p < out.length) out[p++] = (triple >>> 16) & 0xff;
    if (clean[i + 2] !== '=' && p < out.length) out[p++] = (triple >>> 8) & 0xff;
    if (clean[i + 3] !== '=' && p < out.length) out[p++] = triple & 0xff;
  }
  return out;
}

function extFromDataUrl(dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma).toLowerCase() : '';
  if (header.includes('png')) return 'png';
  if (header.includes('webp')) return 'webp';
  if (header.includes('gif')) return 'gif';
  if (header.includes('heic') || header.includes('heif')) return 'heic';
  return 'jpg';
}

function mimeFromExt(ext: string): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'heic') return 'image/heic';
  return 'image/jpeg';
}

function loadManifestSync(): KnownPeersManifest {
  try {
    const file = new File(Paths.cache, MANIFEST_FILENAME);
    if (!file.exists) return { peers: {}, avatarOrder: [], avatarExts: {} };
    const parsed = JSON.parse(file.textSync()) as Partial<KnownPeersManifest>;
    return {
      peers: parsed.peers && typeof parsed.peers === 'object' ? parsed.peers : {},
      avatarOrder: Array.isArray(parsed.avatarOrder) ? parsed.avatarOrder : [],
      avatarExts: parsed.avatarExts && typeof parsed.avatarExts === 'object' ? parsed.avatarExts : {},
    };
  } catch {
    return { peers: {}, avatarOrder: [], avatarExts: {} };
  }
}

const manifest: KnownPeersManifest = loadManifestSync();

function saveManifest(): void {
  try {
    const file = new File(Paths.cache, MANIFEST_FILENAME);
    file.write(JSON.stringify(manifest));
  } catch {
    // Ignore cache write failures.
  }
}

function avatarFileFor(hash: string, ext?: string): File {
  const resolvedExt = ext ?? manifest.avatarExts[hash] ?? 'jpg';
  return new File(Paths.cache, `${AVATAR_FILE_PREFIX}${hash}.${resolvedExt}`);
}

function deleteAvatarFile(hash: string): void {
  try {
    const file = avatarFileFor(hash);
    if (file.exists) file.delete();
  } catch {
    // Ignore delete failure.
  }
  manifest.avatarOrder = manifest.avatarOrder.filter((h) => h !== hash);
  delete manifest.avatarExts[hash];
}

function isHashReferencedByOtherPeer(hash: string, excludePeerSig?: string): boolean {
  for (const [sig, peer] of Object.entries(manifest.peers)) {
    if (sig !== excludePeerSig && peer.avatarHash === hash) return true;
  }
  return false;
}

export function getKnownAvatarFileUri(hash?: string): string | null {
  if (!hash) return null;
  if (!manifest.avatarExts[hash] && !manifest.avatarOrder.includes(hash)) return null;
  const file = avatarFileFor(hash);
  return file.exists ? file.uri : null;
}

export function clearKnownPeersCache(): number {
  let removed = 0;
  manifest.peers = {};
  manifest.avatarOrder = [];
  manifest.avatarExts = {};
  try {
    const cacheDir = new Directory(Paths.cache);
    for (const entry of cacheDir.list()) {
      if (
        entry instanceof File &&
        (entry.name === MANIFEST_FILENAME || entry.name.startsWith(AVATAR_FILE_PREFIX))
      ) {
        try {
          entry.delete();
          removed += 1;
        } catch {
          // Ignore locked files.
        }
      }
    }
  } catch {
    // Ignore cache listing failures.
  }
  return removed;
}

export const mobilePeerResourceStore: PeerResourceStore = {
  hasAvatarHash(hash: string): boolean {
    if (!hash) return false;
    if (!manifest.avatarExts[hash] && !manifest.avatarOrder.includes(hash)) return false;
    return avatarFileFor(hash).exists;
  },

  async loadAvatar(hash: string): Promise<string | undefined> {
    if (!hash) return undefined;
    try {
      const ext = manifest.avatarExts[hash] ?? 'jpg';
      const file = avatarFileFor(hash, ext);
      if (!file.exists) {
        manifest.avatarOrder = manifest.avatarOrder.filter((h) => h !== hash);
        delete manifest.avatarExts[hash];
        return undefined;
      }
      const b64 = await file.base64();
      if (!b64) return undefined;
      // Touch LRU order.
      manifest.avatarOrder = [...manifest.avatarOrder.filter((h) => h !== hash), hash];
      saveManifest();
      return `data:${mimeFromExt(ext)};base64,${b64}`;
    } catch {
      return undefined;
    }
  },

  saveAvatar(hash: string, dataUrl: string): void {
    if (!hash || !dataUrl.startsWith('data:image/')) return;
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return;
    const payload = dataUrl.slice(comma + 1);
    if (!payload) return;
    const ext = extFromDataUrl(dataUrl);
    try {
      const file = avatarFileFor(hash, ext);
      if (!file.exists) {
        const bytes = base64ToBytes(payload);
        if (bytes.length === 0) return;
        file.write(bytes);
      }
      manifest.avatarExts[hash] = ext;
      manifest.avatarOrder = [...manifest.avatarOrder.filter((h) => h !== hash), hash];
      while (manifest.avatarOrder.length > MAX_CACHED_AVATARS) {
        const oldest = manifest.avatarOrder.shift();
        if (oldest) deleteAvatarFile(oldest);
      }
      saveManifest();
    } catch {
      // Ignore disk cache write errors.
    }
  },

  upsertPeer(peer: KnownPeerRecord): void {
    if (!peer.peerSig) return;
    const prev = manifest.peers[peer.peerSig];
    if (prev?.avatarHash && prev.avatarHash !== peer.avatarHash && !isHashReferencedByOtherPeer(prev.avatarHash, peer.peerSig)) {
      deleteAvatarFile(prev.avatarHash);
    }
    manifest.peers[peer.peerSig] = peer;

    const entries = Object.values(manifest.peers);
    if (entries.length > MAX_KNOWN_PEERS) {
      entries.sort((a, b) => a.lastSeenAt - b.lastSeenAt);
      const toRemove = entries.slice(0, entries.length - MAX_KNOWN_PEERS);
      for (const old of toRemove) {
        delete manifest.peers[old.peerSig];
        if (old.avatarHash && !isHashReferencedByOtherPeer(old.avatarHash)) {
          deleteAvatarFile(old.avatarHash);
        }
      }
    }
    saveManifest();
  },

  getPeer(peerSig: string): KnownPeerRecord | undefined {
    return manifest.peers[peerSig];
  },
};
