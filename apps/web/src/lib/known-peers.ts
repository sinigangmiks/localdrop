import { createTransferId, type AvatarCrop, type KnownPeerRecord, type PeerResourceStore } from '@localdrop/core';

const PEER_SIG_KEY = 'localdrop.peerSig.v1';
const MANIFEST_KEY = 'localdrop.knownPeers.v1';
const IDB_NAME = 'localdrop-resources';
const IDB_STORE = 'avatars';
const MAX_KNOWN_PEERS = 50;
const MAX_CACHED_AVATARS = 48;

interface StoredManifest {
  peers: Record<string, KnownPeerRecord>;
  avatarLru: string[];
}

function loadOrCreatePeerSig(): string {
  try {
    const existing = localStorage.getItem(PEER_SIG_KEY)?.trim();
    if (existing && existing.length <= 64) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : createTransferId();
    localStorage.setItem(PEER_SIG_KEY, created);
    return created;
  } catch {
    return createTransferId();
  }
}

export const selfPeerSig: string = loadOrCreatePeerSig();

function loadManifest(): StoredManifest {
  try {
    const raw = localStorage.getItem(MANIFEST_KEY);
    if (!raw) return { peers: {}, avatarLru: [] };
    const parsed = JSON.parse(raw) as Partial<StoredManifest>;
    return {
      peers: parsed.peers && typeof parsed.peers === 'object' ? parsed.peers : {},
      avatarLru: Array.isArray(parsed.avatarLru) ? parsed.avatarLru.filter((h) => typeof h === 'string') : [],
    };
  } catch {
    return { peers: {}, avatarLru: [] };
  }
}

const manifest: StoredManifest = loadManifest();
const knownHashes = new Set<string>(manifest.avatarLru);
const listeners = new Set<() => void>();

function saveManifest(): void {
  try {
    localStorage.setItem(MANIFEST_KEY, JSON.stringify(manifest));
  } catch {
    // Ignore storage restrictions.
  }
  for (const listener of listeners) listener();
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetBlob(hash: string): Promise<Blob | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(hash);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function idbPutBlob(hash: string, blob: Blob): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, hash);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteBlob(hash: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(hash);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbClearAll(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return null;
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64$/i.exec(dataUrl.slice(0, comma));
  if (!match) return null;
  try {
    const bin = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: match[1]!.toLowerCase() });
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(blob);
  });
}

function isHashReferencedByOtherPeer(hash: string, excludeSig?: string): boolean {
  for (const [sig, peer] of Object.entries(manifest.peers)) {
    if (sig !== excludeSig && peer.avatarHash === hash) return true;
  }
  return false;
}

export const webPeerResourceStore: PeerResourceStore = {
  hasAvatarHash(hash: string): boolean {
    return knownHashes.has(hash);
  },

  async loadAvatar(hash: string): Promise<string | undefined> {
    if (!knownHashes.has(hash)) return undefined;
    const blob = await idbGetBlob(hash);
    if (!blob) {
      knownHashes.delete(hash);
      manifest.avatarLru = manifest.avatarLru.filter((h) => h !== hash);
      saveManifest();
      return undefined;
    }
    manifest.avatarLru = [...manifest.avatarLru.filter((h) => h !== hash), hash];
    saveManifest();
    return blobToDataUrl(blob);
  },

  async saveAvatar(hash: string, dataUrl: string): Promise<void> {
    const blob = dataUrlToBlob(dataUrl);
    if (!blob) return;
    await idbPutBlob(hash, blob);
    knownHashes.add(hash);
    manifest.avatarLru = [...manifest.avatarLru.filter((h) => h !== hash), hash];
    while (manifest.avatarLru.length > MAX_CACHED_AVATARS) {
      const evicted = manifest.avatarLru.shift();
      if (evicted) {
        knownHashes.delete(evicted);
        void idbDeleteBlob(evicted);
      }
    }
    saveManifest();
  },

  upsertPeer(peer: KnownPeerRecord): void {
    const prev = manifest.peers[peer.peerSig];
    const nextCrop: AvatarCrop | undefined = peer.avatarCrop;
    manifest.peers[peer.peerSig] = {
      ...peer,
      ...(nextCrop ? { avatarCrop: nextCrop } : {}),
    };

    if (prev?.avatarHash && prev.avatarHash !== peer.avatarHash && !isHashReferencedByOtherPeer(prev.avatarHash, peer.peerSig)) {
      knownHashes.delete(prev.avatarHash);
      manifest.avatarLru = manifest.avatarLru.filter((h) => h !== prev.avatarHash);
      void idbDeleteBlob(prev.avatarHash);
    }

    const entries = Object.entries(manifest.peers);
    if (entries.length > MAX_KNOWN_PEERS) {
      entries.sort((a, b) => a[1].lastSeenAt - b[1].lastSeenAt);
      const excess = entries.length - MAX_KNOWN_PEERS;
      for (let i = 0; i < excess; i += 1) {
        const [oldSig, oldPeer] = entries[i]!;
        delete manifest.peers[oldSig];
        if (oldPeer.avatarHash && !isHashReferencedByOtherPeer(oldPeer.avatarHash)) {
          knownHashes.delete(oldPeer.avatarHash);
          manifest.avatarLru = manifest.avatarLru.filter((h) => h !== oldPeer.avatarHash);
          void idbDeleteBlob(oldPeer.avatarHash);
        }
      }
    }
    saveManifest();
  },

  getPeer(peerSig: string): KnownPeerRecord | undefined {
    return manifest.peers[peerSig];
  },
};

export function getKnownPeerCount(): number {
  return Object.keys(manifest.peers).length;
}

export async function clearKnownPeersCache(): Promise<void> {
  manifest.peers = {};
  manifest.avatarLru = [];
  knownHashes.clear();
  saveManifest();
  await idbClearAll();
}

export function subscribeKnownPeers(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
