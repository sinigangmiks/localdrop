import { defaultPeerOptions, type PeerConstructor, type PeerDataConnectionLike, type PeerLike } from './session';
import type { Platform } from './protocol';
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
  room?: RadarRoomInfo;
  avatar?: string;
}

export interface RadarDropRequest {
  id: string;
  fromId: string;
  fromName: string;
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
  room?: RadarRoomInfo;
  avatar?: string;
  lobbyCode?: string;
  peerOptions?: Record<string, unknown>;
  iceServers?: readonly string[];
  onPeers?: (peers: RadarPeer[]) => void;
  onRequest?: (request: RadarDropRequest) => void;
  onStatus?: (status: RadarStatus) => void;
}

type RadarPacket =
  | { t: 'radar-hello'; id: string; name: string; platform: string; room?: RadarRoomInfo; avatar?: string }
  | { t: 'radar-roster'; peers: RadarPeer[] }
  | { t: 'radar-ping'; ts: number }
  | {
      t: 'radar-request';
      id: string;
      targetId: string;
      fromId: string;
      fromName: string;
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

function parseAvatar(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  if (!raw.startsWith('data:image/') || raw.length > 36_000) return undefined;
  return raw;
}

function parseRadarPacket(raw: unknown): RadarPacket | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RadarPacket>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.t !== 'string') return null;
    if (parsed.t === 'radar-hello' && typeof parsed.id === 'string' && typeof parsed.name === 'string') {
      return {
        t: 'radar-hello',
        id: parsed.id.slice(0, 64),
        name: parsed.name.slice(0, 32),
        platform: typeof parsed.platform === 'string' ? parsed.platform.slice(0, 16) : 'unknown',
        room: parseRoomInfo(parsed.room),
        avatar: parseAvatar(parsed.avatar),
      };
    }
    if (parsed.t === 'radar-roster' && Array.isArray(parsed.peers)) {
      return { t: 'radar-roster', peers: parsed.peers };
    }
    if (parsed.t === 'radar-ping') {
      return { t: 'radar-ping', ts: typeof parsed.ts === 'number' ? parsed.ts : Date.now() };
    }
    if (
      parsed.t === 'radar-request' &&
      typeof parsed.id === 'string' &&
      typeof parsed.targetId === 'string' &&
      typeof parsed.fromId === 'string' &&
      typeof parsed.fromName === 'string' &&
      typeof parsed.code === 'string'
    ) {
      return {
        t: 'radar-request',
        id: parsed.id,
        targetId: parsed.targetId,
        fromId: parsed.fromId,
        fromName: parsed.fromName.slice(0, 32),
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
  private room: RadarRoomInfo | undefined;
  private avatar: string | undefined;
  private peer: PeerLike | null = null;
  private hostConn: PeerDataConnectionLike | null = null;
  private isHost = false;
  private stopped = true;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lastHostSeenAt = 0;
  private guests = new Map<PeerDataConnectionLike, RadarPeer>();

  constructor(options: RadarClientOptions) {
    this.options = options;
    this.name = options.name;
    this.room = options.room;
    this.avatar = parseAvatar(options.avatar);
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

  ensureAlive(): void {
    if (this.stopped) return;
    if (!this.peer) {
      this.connectAsGuest();
      return;
    }
    if (this.peer.open === false && this.peer.reconnect) {
      try {
        this.peer.reconnect();
      } catch {
        // Error handler handles reconnect failures.
      }
    }
    if (this.isHost) {
      this.pruneStaleGuests();
      this.broadcastRoster();
      return;
    }
    if (!this.hostConn || this.hostConn.open === false) {
      this.connectAsGuest();
      return;
    }
    this.announceSelf();
  }

  updateName(name: string): void {
    this.name = name;
    this.announceSelf();
  }

  updateRoom(room?: RadarRoomInfo): void {
    this.room = room;
    this.announceSelf();
  }

  updateAvatar(avatar?: string): void {
    this.avatar = parseAvatar(avatar);
    this.announceSelf();
  }

  private announceSelf(): void {
    if (this.stopped) return;
    if (this.isHost) {
      this.broadcastRoster();
      return;
    }
    this.sendToHost({
      t: 'radar-hello',
      id: this.options.selfId,
      name: this.name,
      platform: String(this.options.platform),
      room: this.room,
      avatar: this.avatar,
    });
  }

  requestDrop(targetId: string, code: string, kind: 'drop' | 'join' = 'drop'): void {
    if (this.stopped) return;
    const packet: RadarPacket = {
      t: 'radar-request',
      id: createTransferId(),
      targetId,
      fromId: this.options.selfId,
      fromName: this.name,
      code,
      kind,
      ts: Date.now(),
    };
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

  private teardown(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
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

  private startHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (this.stopped) return;
      if (this.peer && this.peer.open === false && this.peer.reconnect) {
        try {
          this.peer.reconnect();
        } catch {
          // Ignore.
        }
      }
      if (this.isHost) {
        if (this.pruneStaleGuests()) {
          this.broadcastRoster();
        }
        const ping = JSON.stringify({ t: 'radar-ping', ts: Date.now() } satisfies RadarPacket);
        for (const conn of this.guests.keys()) {
          try {
            conn.send(ping);
          } catch {
            // Close handler will clean up.
          }
        }
        return;
      }
      if (
        !this.hostConn ||
        this.hostConn.open === false ||
        (this.lastHostSeenAt > 0 && Date.now() - this.lastHostSeenAt > 75_000)
      ) {
        this.connectAsGuest();
        return;
      }
      this.announceSelf();
    }, 8_000);
  }

  private pruneStaleGuests(): boolean {
    const now = Date.now();
    const cutoff = now - 75_000;
    const closedCutoff = now - 15_000;
    let changed = false;
    for (const [conn, meta] of this.guests.entries()) {
      if (meta.lastSeen < cutoff || (conn.open === false && meta.lastSeen < closedCutoff)) {
        this.guests.delete(conn);
        try {
          conn.close();
        } catch {
          // Ignore.
        }
        changed = true;
      }
    }
    return changed;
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
        if (this.connectTimeoutTimer) clearTimeout(this.connectTimeoutTimer);
        this.connectTimeoutTimer = setTimeout(() => {
          this.connectTimeoutTimer = null;
          if (!this.stopped && this.hostConn === conn && conn.open === false) {
            this.scheduleRetry(() => this.connectAsGuest(), 250);
          }
        }, 9_000);

        conn.on('open', () => {
          if (this.stopped || this.hostConn !== conn) return;
          if (this.connectTimeoutTimer) {
            clearTimeout(this.connectTimeoutTimer);
            this.connectTimeoutTimer = null;
          }
          this.lastHostSeenAt = Date.now();
          this.options.onStatus?.('online');
          this.startHeartbeat();
          this.sendToHost({
            t: 'radar-hello',
            id: this.options.selfId,
            name: this.name,
            platform: String(this.options.platform),
            room: this.room,
            avatar: this.avatar,
          });
        });

        conn.on('data', (raw) => {
          this.lastHostSeenAt = Date.now();
          const packet = parseRadarPacket(raw);
          if (!packet) return;
          if (packet.t === 'radar-roster') {
            const others = packet.peers.filter((p) => p.id !== this.options.selfId);
            this.options.onPeers?.(others);
          } else if (packet.t === 'radar-request' && packet.targetId === this.options.selfId) {
            this.options.onRequest?.({
              id: packet.id,
              fromId: packet.fromId,
              fromName: packet.fromName,
              code: packet.code,
              kind: packet.kind,
              ts: packet.ts,
            });
          }
        });

        conn.on('close', () => {
          if (this.stopped || this.hostConn !== conn) return;
          this.options.onPeers?.([]);
          this.scheduleRetry(() => this.connectAsGuest());
        });

        conn.on('error', () => {
          if (this.stopped || this.hostConn !== conn) return;
          this.scheduleRetry(() => this.connectAsGuest(), 600);
        });
      } catch {
        this.scheduleRetry(() => this.connectAsGuest(), 700);
      }
    });

    peer.on('disconnected', () => {
      if (this.stopped || this.peer !== peer) return;
      try {
        peer.reconnect?.();
      } catch {
        this.scheduleRetry(() => this.connectAsGuest(), 800);
      }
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
      this.startHeartbeat();
      this.broadcastRoster();
    });

    peer.on('disconnected', () => {
      if (this.stopped || this.peer !== peer) return;
      try {
        peer.reconnect?.();
      } catch {
        this.scheduleRetry(() => this.connectAsGuest(), 800);
      }
    });

    peer.on('connection', (rawConn) => {
      if (this.stopped || this.peer !== peer) return;
      const conn = rawConn as PeerDataConnectionLike;

      conn.on('data', (raw) => {
        const packet = parseRadarPacket(raw);
        if (!packet) return;
        if (packet.t === 'radar-hello') {
          for (const [existingConn, existingMeta] of this.guests.entries()) {
            if (existingConn !== conn && existingMeta.id === packet.id) {
              this.guests.delete(existingConn);
            }
          }
          this.guests.set(conn, {
            id: packet.id,
            name: packet.name,
            platform: packet.platform,
            lastSeen: Date.now(),
            room: packet.room,
            avatar: packet.avatar,
          });
          this.broadcastRoster();
        } else if (packet.t === 'radar-request') {
          this.relayRequest(packet);
        }
      });

      conn.on('close', () => {
        if (this.guests.delete(conn)) {
          this.broadcastRoster();
        }
      });

      conn.on('error', () => {
        if (this.guests.delete(conn)) {
          this.broadcastRoster();
        }
      });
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
    if (!this.hostConn) return;
    try {
      this.hostConn.send(JSON.stringify(packet));
    } catch {
      // Connection closed; retry handler will reconnect.
    }
  }

  private relayRequest(packet: Extract<RadarPacket, { t: 'radar-request' }>): void {
    if (packet.targetId === this.options.selfId) {
      this.options.onRequest?.({
        id: packet.id,
        fromId: packet.fromId,
        fromName: packet.fromName,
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

  private broadcastRoster(): void {
    const selfEntry: RadarPeer = {
      id: this.options.selfId,
      name: this.name,
      platform: String(this.options.platform),
      lastSeen: Date.now(),
      room: this.room,
      avatar: this.avatar,
    };
    const all: RadarPeer[] = [selfEntry, ...this.guests.values()];
    const others = [...this.guests.values()];
    this.options.onPeers?.(others);

    const serialized = JSON.stringify({ t: 'radar-roster', peers: all } satisfies RadarPacket);
    for (const conn of this.guests.keys()) {
      try {
        conn.send(serialized);
      } catch {
        // Ignore stale guest.
      }
    }
  }
}
