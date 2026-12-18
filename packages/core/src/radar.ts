import { defaultPeerOptions, type PeerConstructor, type PeerDataConnectionLike, type PeerLike } from './session';
import { parseAvatar, type Platform } from './protocol';
import { createTransferId, peerIdForRoom } from './room';

export interface RadarRoomInfo {
  code: string;
  memberCount: number;
  isGroup: boolean;
}

export interface RadarPeer {
  id: string;
  name: string;
  platform: Platform | string;
  lastSeen: number;
  avatar?: string;
  room?: RadarRoomInfo;
}

export interface RadarDropRequest {
  id: string;
  fromId: string;
  fromName: string;
  fromAvatar?: string;
  code: string;
  kind?: 'drop' | 'join';
  ts: number;
}

export type RadarStatus = 'off' | 'connecting' | 'online';

export interface RadarClientOptions {
  Peer: PeerConstructor;
  selfId: string;
  name: string;
  platform: Platform | string;
  avatar?: string;
  room?: RadarRoomInfo;
  lobbyCode?: string;
  peerOptions?: Record<string, unknown>;
  iceServers?: readonly string[];
  onPeers?: (peers: RadarPeer[]) => void;
  onRequest?: (request: RadarDropRequest) => void;
  onStatus?: (status: RadarStatus) => void;
}

const MAX_RADAR_PACKET_CHARS = 32_000;
const RADAR_AVATAR_CHUNK_CHARS = 20_000;
const MAX_AVATAR_CHUNKS = 20;
const RADAR_SYNC_INTERVAL_MS = 7_000;
const RADAR_STALE_GUEST_MS = 25_000;
const REQUEST_DEDUP_WINDOW_MS = 4_000;

type RadarPacket =
  | { t: 'radar-hello'; id: string; name: string; platform: string; avatar?: string; hasAvatar?: boolean; room?: RadarRoomInfo }
  | { t: 'radar-roster'; peers: RadarPeer[]; chunked?: boolean }
  | { t: 'radar-sync'; id: string }
  | { t: 'radar-avatar-chunk'; id: string; total: number; index: number; chunk: string }
  | {
      t: 'radar-request';
      id: string;
      targetId: string;
      fromId: string;
      fromName: string;
      fromAvatar?: string;
      code: string;
      kind?: 'drop' | 'join';
      ts: number;
    };

function parseRoomInfo(raw: unknown): RadarRoomInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<RadarRoomInfo>;
  if (typeof r.code !== 'string' || r.code.length < 4 || r.code.length > 12) return undefined;
  const memberCount = typeof r.memberCount === 'number' && Number.isFinite(r.memberCount)
    ? Math.max(1, Math.min(32, Math.floor(r.memberCount)))
    : 1;
  return {
    code: r.code.slice(0, 12),
    memberCount,
    isGroup: Boolean(r.isGroup) || memberCount > 1,
  };
}

function parseRadarPacket(raw: unknown): RadarPacket | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RadarPacket>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.t !== 'string') return null;
    if (parsed.t === 'radar-hello' && typeof parsed.id === 'string' && typeof parsed.name === 'string') {
      const avatar = parseAvatar(parsed.avatar);
      return {
        t: 'radar-hello',
        id: parsed.id.slice(0, 64),
        name: parsed.name.slice(0, 32),
        platform: typeof parsed.platform === 'string' ? parsed.platform.slice(0, 16) : 'unknown',
        ...(avatar ? { avatar } : {}),
        ...(parsed.hasAvatar === true ? { hasAvatar: true } : {}),
        room: parseRoomInfo(parsed.room),
      };
    }
    if (parsed.t === 'radar-roster' && Array.isArray(parsed.peers)) {
      const peers: RadarPeer[] = [];
      for (const entry of parsed.peers) {
        if (!entry || typeof entry !== 'object') continue;
        const p = entry as Partial<RadarPeer>;
        if (typeof p.id !== 'string' || typeof p.name !== 'string') continue;
        const avatar = parseAvatar(p.avatar);
        peers.push({
          id: p.id.slice(0, 64),
          name: p.name.slice(0, 32),
          platform: typeof p.platform === 'string' ? p.platform.slice(0, 16) : 'unknown',
          lastSeen: typeof p.lastSeen === 'number' && Number.isFinite(p.lastSeen) ? p.lastSeen : Date.now(),
          ...(avatar ? { avatar } : {}),
          room: parseRoomInfo(p.room),
        });
      }
      return { t: 'radar-roster', peers, ...(parsed.chunked ? { chunked: true } : {}) };
    }
    if (parsed.t === 'radar-sync' && typeof parsed.id === 'string') {
      return { t: 'radar-sync', id: parsed.id.slice(0, 64) };
    }
    if (
      parsed.t === 'radar-avatar-chunk' &&
      typeof parsed.id === 'string' &&
      typeof parsed.total === 'number' &&
      Number.isInteger(parsed.total) &&
      parsed.total >= 1 &&
      parsed.total <= MAX_AVATAR_CHUNKS &&
      typeof parsed.index === 'number' &&
      Number.isInteger(parsed.index) &&
      parsed.index >= 0 &&
      parsed.index < parsed.total &&
      typeof parsed.chunk === 'string' &&
      parsed.chunk.length <= RADAR_AVATAR_CHUNK_CHARS + 64
    ) {
      return {
        t: 'radar-avatar-chunk',
        id: parsed.id.slice(0, 64),
        total: parsed.total,
        index: parsed.index,
        chunk: parsed.chunk,
      };
    }
    if (
      parsed.t === 'radar-request' &&
      typeof parsed.id === 'string' &&
      typeof parsed.targetId === 'string' &&
      typeof parsed.fromId === 'string' &&
      typeof parsed.fromName === 'string' &&
      typeof parsed.code === 'string'
    ) {
      const fromAvatar = parseAvatar(parsed.fromAvatar);
      return {
        t: 'radar-request',
        id: parsed.id,
        targetId: parsed.targetId,
        fromId: parsed.fromId,
        fromName: parsed.fromName.slice(0, 32),
        ...(fromAvatar ? { fromAvatar } : {}),
        code: parsed.code,
        kind: parsed.kind === 'join' ? 'join' : 'drop',
        ts: typeof parsed.ts === 'number' ? parsed.ts : Date.now(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function errorTypeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'type' in error) {
    const type = (error as { type?: unknown }).type;
    return typeof type === 'string' ? type : undefined;
  }
  return undefined;
}

function buildAvatarChunks(id: string, avatar: string): string[] {
  const total = Math.ceil(avatar.length / RADAR_AVATAR_CHUNK_CHARS);
  if (total < 1 || total > MAX_AVATAR_CHUNKS) return [];
  const packets: string[] = [];
  for (let index = 0; index < total; index += 1) {
    const chunk = avatar.slice(index * RADAR_AVATAR_CHUNK_CHARS, (index + 1) * RADAR_AVATAR_CHUNK_CHARS);
    packets.push(
      JSON.stringify({
        t: 'radar-avatar-chunk',
        id,
        total,
        index,
        chunk,
      } satisfies RadarPacket),
    );
  }
  return packets;
}

/**
 * Cross-device peer discovery over PeerJS.
 * Clients join a shared deterministic radar lobby (`ld-radar0` by default); if
 * no lobby host is online yet, the first device claims the lobby host slot and
 * automatically hands off if it leaves.
 */
export class RadarClient {
  private readonly options: RadarClientOptions;
  private readonly lobbyId: string;
  private name: string;
  private avatar: string | undefined;
  private room: RadarRoomInfo | undefined;
  private peer: PeerLike | null = null;
  private hostConn: PeerDataConnectionLike | null = null;
  private isHost = false;
  private stopped = true;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private guests = new Map<PeerDataConnectionLike, RadarPeer>();
  private avatarCache = new Map<string, string>();
  private pendingAvatarChunks = new Map<string, { total: number; parts: string[] }>();
  private guestRoster: RadarPeer[] = [];
  private recentRequests = new Map<string, number>();

  constructor(options: RadarClientOptions) {
    this.options = options;
    this.name = options.name;
    this.avatar = parseAvatar(options.avatar);
    this.room = options.room;
    this.lobbyId = peerIdForRoom(options.lobbyCode ?? 'radar0');
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connectAsGuest();
  }

  stop(): void {
    this.stopped = true;
    this.teardown();
    this.options.onPeers?.([]);
    this.options.onStatus?.('off');
  }

  refresh(): void {
    if (this.stopped) {
      this.start();
      return;
    }
    if (this.isHost) {
      this.broadcastRoster();
      return;
    }
    if (this.hostConn && this.hostConn.open !== false) {
      this.announceSelf();
      this.sendToHost({ t: 'radar-sync', id: this.options.selfId });
      return;
    }
    this.connectAsGuest();
  }

  updateName(name: string): void {
    this.name = name;
    this.announceSelf();
  }

  updateAvatar(avatar?: string): void {
    this.avatar = parseAvatar(avatar);
    if (this.avatar) {
      this.avatarCache.set(this.options.selfId, this.avatar);
    } else {
      this.avatarCache.delete(this.options.selfId);
    }
    this.announceSelf();
  }

  updateRoom(room?: RadarRoomInfo): void {
    this.room = room;
    this.announceSelf();
  }

  private announceSelf(): void {
    if (this.stopped) return;
    if (this.isHost) {
      this.broadcastRoster();
      return;
    }
    const fullHello: RadarPacket = {
      t: 'radar-hello',
      id: this.options.selfId,
      name: this.name,
      platform: String(this.options.platform),
      ...(this.avatar ? { avatar: this.avatar } : {}),
      room: this.room,
    };
    const serialized = JSON.stringify(fullHello);
    if (serialized.length <= MAX_RADAR_PACKET_CHARS || !this.avatar) {
      this.sendRawToHost(serialized);
      return;
    }

    // Large avatars exceed WebRTC's ~64 KB SCTP message limit; send lightweight hello first, then chunk the avatar.
    this.sendToHost({
      t: 'radar-hello',
      id: this.options.selfId,
      name: this.name,
      platform: String(this.options.platform),
      hasAvatar: true,
      room: this.room,
    });
    for (const chunkPayload of buildAvatarChunks(this.options.selfId, this.avatar)) {
      this.sendRawToHost(chunkPayload);
    }
  }

  requestDrop(targetId: string, code: string, kind: 'drop' | 'join' = 'drop'): void {
    if (this.stopped) return;
    const base: Extract<RadarPacket, { t: 'radar-request' }> = {
      t: 'radar-request',
      id: createTransferId(),
      targetId,
      fromId: this.options.selfId,
      fromName: this.name,
      ...(this.avatar ? { fromAvatar: this.avatar } : {}),
      code,
      kind,
      ts: Date.now(),
    };
    // Avoid exceeding WebRTC SCTP limits if requester avatar is large; peer still sees avatar from radar roster.
    const serialized = JSON.stringify(base);
    const packet =
      serialized.length > MAX_RADAR_PACKET_CHARS && base.fromAvatar
        ? ({ ...base, fromAvatar: undefined } satisfies RadarPacket)
        : base;

    if (this.isHost) {
      this.relayRequest(packet);
    } else {
      this.sendToHost(packet);
    }
  }

  private peerConfig(): Record<string, unknown> {
    return {
      ...defaultPeerOptions(this.options.iceServers),
      ...this.options.peerOptions,
    };
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
  }

  private startSyncLoop(): void {
    if (this.syncTimer) return;
    this.syncTimer = setInterval(() => {
      if (this.stopped) return;
      if (this.isHost) {
        this.broadcastRoster();
      } else if (this.hostConn && this.hostConn.open !== false) {
        this.sendToHost({ t: 'radar-sync', id: this.options.selfId });
      }
    }, RADAR_SYNC_INTERVAL_MS);
    (this.syncTimer as { unref?: () => void }).unref?.();
  }

  private teardown(): void {
    this.clearConnectTimeout();
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    try {
      this.hostConn?.close();
    } catch {
      // Ignore.
    }
    this.hostConn = null;
    for (const conn of this.guests.keys()) {
      try {
        conn.close();
      } catch {
        // Ignore.
      }
    }
    this.guests.clear();
    this.avatarCache.clear();
    this.pendingAvatarChunks.clear();
    this.guestRoster = [];
    this.recentRequests.clear();
    try {
      this.peer?.destroy();
    } catch {
      // Ignore.
    }
    this.peer = null;
    this.isHost = false;
  }

  private scheduleRetry(fn: () => void, delayMs?: number): void {
    if (this.stopped || this.retryTimer) return;
    const wait = delayMs ?? 120 + Math.floor(Math.random() * 220);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.stopped) fn();
    }, wait);
  }

  private isDuplicateRequest(packet: Extract<RadarPacket, { t: 'radar-request' }>): boolean {
    const now = Date.now();
    for (const [key, ts] of this.recentRequests.entries()) {
      if (now - ts > REQUEST_DEDUP_WINDOW_MS) {
        this.recentRequests.delete(key);
      }
    }
    const idKey = `id:${packet.id}`;
    const pairKey = `pair:${packet.fromId}:${packet.code}:${packet.kind ?? 'drop'}`;
    if (this.recentRequests.has(idKey) || this.recentRequests.has(pairKey)) {
      return true;
    }
    this.recentRequests.set(idKey, now);
    this.recentRequests.set(pairKey, now);
    return false;
  }

  private pruneStaleGuests(): void {
    const now = Date.now();
    for (const [conn, guest] of this.guests.entries()) {
      if (conn.open === false || now - guest.lastSeen > RADAR_STALE_GUEST_MS) {
        this.guests.delete(conn);
        try {
          conn.close();
        } catch {
          // Ignore.
        }
      }
    }
  }

  private ingestAvatarChunk(packet: Extract<RadarPacket, { t: 'radar-avatar-chunk' }>): string | null {
    const existing = this.pendingAvatarChunks.get(packet.id);
    const entry =
      existing && existing.total === packet.total
        ? existing
        : { total: packet.total, parts: new Array<string>(packet.total) };
    entry.parts[packet.index] = packet.chunk;
    this.pendingAvatarChunks.set(packet.id, entry);

    for (let i = 0; i < entry.total; i += 1) {
      if (typeof entry.parts[i] !== 'string') return null;
    }
    this.pendingAvatarChunks.delete(packet.id);
    return parseAvatar(entry.parts.join('')) ?? null;
  }

  private connectAsGuest(): void {
    if (this.stopped) return;
    this.teardown();
    this.options.onStatus?.('connecting');

    const peer = new this.options.Peer(undefined, this.peerConfig());
    this.peer = peer;

    peer.on('open', () => {
      if (this.stopped || this.peer !== peer) return;
      try {
        const conn = peer.connect(this.lobbyId, { reliable: true, serialization: 'raw' });
        this.hostConn = conn;

        this.clearConnectTimeout();
        this.connectTimeoutTimer = setTimeout(() => {
          this.connectTimeoutTimer = null;
          if (this.stopped || this.hostConn !== conn) return;
          this.scheduleRetry(() => this.connectAsGuest(), 200);
        }, 8000);

        conn.on('open', () => {
          if (this.stopped || this.hostConn !== conn) return;
          this.clearConnectTimeout();
          this.options.onStatus?.('online');
          this.announceSelf();
          this.startSyncLoop();
        });

        conn.on('data', (raw) => {
          if (this.stopped || this.hostConn !== conn) return;
          const packet = parseRadarPacket(raw);
          if (!packet) return;
          if (packet.t === 'radar-roster') {
            const others = packet.peers
              .filter((p) => p.id !== this.options.selfId)
              .map((p) => {
                if (p.avatar) {
                  this.avatarCache.set(p.id, p.avatar);
                  return p;
                }
                if (packet.chunked) {
                  const cached = this.avatarCache.get(p.id);
                  return cached ? { ...p, avatar: cached } : p;
                }
                this.avatarCache.delete(p.id);
                return p;
              });
            this.guestRoster = others;
            this.options.onPeers?.(others);
          } else if (packet.t === 'radar-avatar-chunk') {
            const avatar = this.ingestAvatarChunk(packet);
            if (!avatar || packet.id === this.options.selfId) return;
            this.avatarCache.set(packet.id, avatar);
            let changed = false;
            this.guestRoster = this.guestRoster.map((p) => {
              if (p.id !== packet.id) return p;
              changed = true;
              return { ...p, avatar };
            });
            if (changed) {
              this.options.onPeers?.(this.guestRoster);
            }
          } else if (packet.t === 'radar-request' && packet.targetId === this.options.selfId) {
            if (this.isDuplicateRequest(packet)) return;
            this.options.onRequest?.({
              id: packet.id,
              fromId: packet.fromId,
              fromName: packet.fromName,
              fromAvatar: packet.fromAvatar ?? this.avatarCache.get(packet.fromId),
              code: packet.code,
              kind: packet.kind,
              ts: packet.ts,
            });
          }
        });

        conn.on('close', () => {
          if (this.stopped || this.hostConn !== conn) return;
          this.clearConnectTimeout();
          this.options.onPeers?.([]);
          this.scheduleRetry(() => this.connectAsGuest());
        });

        conn.on('error', () => {
          if (this.stopped || this.hostConn !== conn) return;
          this.clearConnectTimeout();
          this.scheduleRetry(() => this.connectAsGuest(), 600);
        });
      } catch {
        this.scheduleRetry(() => this.connectAsGuest(), 700);
      }
    });

    peer.on('disconnected', () => {
      if (this.stopped || this.peer !== peer) return;
      if (peer.reconnect) {
        try {
          peer.reconnect();
          return;
        } catch {
          // Fall through to retry.
        }
      }
      this.scheduleRetry(() => this.connectAsGuest(), 800);
    });

    peer.on('error', (error) => {
      if (this.stopped || this.peer !== peer) return;
      const type = errorTypeOf(error);
      if (type === 'peer-unavailable') {
        // No lobby host is active yet — claim the host slot.
        this.becomeHost();
        return;
      }
      this.scheduleRetry(() => this.connectAsGuest(), 900);
    });
  }

  private becomeHost(): void {
    if (this.stopped) return;
    this.teardown();
    this.isHost = true;

    const peer = new this.options.Peer(this.lobbyId, this.peerConfig());
    this.peer = peer;

    peer.on('open', () => {
      if (this.stopped || this.peer !== peer) return;
      this.options.onStatus?.('online');
      this.broadcastRoster();
      this.startSyncLoop();
    });

    peer.on('connection', (rawConn) => {
      if (this.stopped || this.peer !== peer) return;
      const conn = rawConn as PeerDataConnectionLike;

      conn.on('data', (raw) => {
        if (this.stopped || this.peer !== peer) return;
        const packet = parseRadarPacket(raw);
        if (!packet) return;
        if (packet.t === 'radar-hello') {
          for (const [existingConn, existingGuest] of this.guests.entries()) {
            if (existingConn !== conn && existingGuest.id === packet.id) {
              this.guests.delete(existingConn);
              try {
                existingConn.close();
              } catch {
                // Ignore.
              }
            }
          }
          let resolvedAvatar = packet.avatar;
          if (resolvedAvatar) {
            this.avatarCache.set(packet.id, resolvedAvatar);
          } else if (packet.hasAvatar) {
            resolvedAvatar = this.avatarCache.get(packet.id);
          } else {
            this.avatarCache.delete(packet.id);
          }
          this.guests.set(conn, {
            id: packet.id,
            name: packet.name,
            platform: packet.platform,
            lastSeen: Date.now(),
            ...(resolvedAvatar ? { avatar: resolvedAvatar } : {}),
            room: packet.room,
          });
          this.broadcastRoster();
        } else if (packet.t === 'radar-avatar-chunk') {
          const avatar = this.ingestAvatarChunk(packet);
          if (!avatar) return;
          this.avatarCache.set(packet.id, avatar);
          const guest = this.guests.get(conn);
          if (guest && guest.id === packet.id) {
            this.guests.set(conn, { ...guest, avatar, lastSeen: Date.now() });
          }
          this.broadcastRoster();
        } else if (packet.t === 'radar-sync') {
          const guest = this.guests.get(conn);
          if (guest) {
            this.guests.set(conn, { ...guest, lastSeen: Date.now() });
            this.sendRosterToConn(conn);
          } else {
            this.broadcastRoster();
          }
        } else if (packet.t === 'radar-request') {
          this.relayRequest(packet);
        }
      });

      conn.on('close', () => {
        if (this.stopped || this.peer !== peer) return;
        const removed = this.guests.get(conn);
        if (this.guests.delete(conn)) {
          if (removed) {
            this.pendingAvatarChunks.delete(removed.id);
          }
          this.broadcastRoster();
        }
      });

      conn.on('error', () => {
        if (this.stopped || this.peer !== peer) return;
        const removed = this.guests.get(conn);
        if (this.guests.delete(conn)) {
          if (removed) {
            this.pendingAvatarChunks.delete(removed.id);
          }
          this.broadcastRoster();
        }
      });
    });

    peer.on('disconnected', () => {
      if (this.stopped || this.peer !== peer) return;
      if (peer.reconnect) {
        try {
          peer.reconnect();
          return;
        } catch {
          // Fall through to retry.
        }
      }
      this.scheduleRetry(() => this.connectAsGuest(), 800);
    });

    peer.on('error', (error) => {
      if (this.stopped || this.peer !== peer) return;
      const type = errorTypeOf(error);
      if (type === 'unavailable-id') {
        // Another peer claimed the lobby host first; join as guest.
        this.scheduleRetry(() => this.connectAsGuest(), 300);
        return;
      }
      this.scheduleRetry(() => this.connectAsGuest(), 2000);
    });
  }

  private sendToHost(packet: RadarPacket): void {
    this.sendRawToHost(JSON.stringify(packet));
  }

  private sendRawToHost(serialized: string): void {
    if (!this.hostConn || this.hostConn.open === false) return;
    try {
      this.hostConn.send(serialized);
    } catch {
      // Connection closed; retry handler will reconnect.
    }
  }

  private relayRequest(packet: Extract<RadarPacket, { t: 'radar-request' }>): void {
    if (packet.targetId === this.options.selfId) {
      if (this.isDuplicateRequest(packet)) return;
      this.options.onRequest?.({
        id: packet.id,
        fromId: packet.fromId,
        fromName: packet.fromName,
        fromAvatar: packet.fromAvatar ?? this.avatarCache.get(packet.fromId),
        code: packet.code,
        kind: packet.kind,
        ts: packet.ts,
      });
      return;
    }
    const serialized = JSON.stringify(packet);
    for (const [conn, guest] of this.guests.entries()) {
      if (guest.id === packet.targetId) {
        try {
          conn.send(serialized);
        } catch {
          // Ignore send failure on closing guest.
        }
      }
    }
  }

  private sendRosterToConn(conn: PeerDataConnectionLike, all?: RadarPeer[]): boolean {
    if (conn.open === false) {
      this.guests.delete(conn);
      return false;
    }
    const roster = all ?? this.buildAllRoster().all;
    const serialized = JSON.stringify({ t: 'radar-roster', peers: roster } satisfies RadarPacket);
    if (serialized.length <= MAX_RADAR_PACKET_CHARS) {
      try {
        conn.send(serialized);
        return true;
      } catch {
        this.guests.delete(conn);
        return false;
      }
    }

    const lightweight = roster.map(({ avatar: _drop, ...rest }) => rest);
    try {
      conn.send(JSON.stringify({ t: 'radar-roster', peers: lightweight, chunked: true } satisfies RadarPacket));
    } catch {
      this.guests.delete(conn);
      return false;
    }
    for (const peer of roster) {
      if (!peer.avatar) continue;
      for (const chunkPayload of buildAvatarChunks(peer.id, peer.avatar)) {
        try {
          conn.send(chunkPayload);
        } catch {
          this.guests.delete(conn);
          return false;
        }
      }
    }
    return true;
  }

  private buildAllRoster(): { others: RadarPeer[]; all: RadarPeer[] } {
    this.pruneStaleGuests();
    const selfEntry: RadarPeer = {
      id: this.options.selfId,
      name: this.name,
      platform: String(this.options.platform),
      lastSeen: Date.now(),
      ...(this.avatar ? { avatar: this.avatar } : {}),
      room: this.room,
    };
    const deduped = new Map<string, RadarPeer>();
    for (const guest of this.guests.values()) {
      deduped.set(guest.id, guest);
    }
    const others = [...deduped.values()];
    return { others, all: [selfEntry, ...others] };
  }

  private broadcastRoster(): void {
    const { others, all } = this.buildAllRoster();
    this.options.onPeers?.(others);
    let pruned = false;
    for (const conn of [...this.guests.keys()]) {
      if (!this.sendRosterToConn(conn, all)) {
        pruned = true;
      }
    }
    if (pruned) {
      this.options.onPeers?.(this.buildAllRoster().others);
    }
  }
}
