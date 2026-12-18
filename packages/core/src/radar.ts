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

type RadarPacket =
  | { t: 'radar-hello'; id: string; name: string; platform: string; avatar?: string; room?: RadarRoomInfo }
  | { t: 'radar-roster'; peers: RadarPeer[] }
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
      return { t: 'radar-roster', peers };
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
  private guests = new Map<PeerDataConnectionLike, RadarPeer>();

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

  updateName(name: string): void {
    this.name = name;
    this.announceSelf();
  }

  updateAvatar(avatar?: string): void {
    this.avatar = parseAvatar(avatar);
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
    this.sendToHost({
      t: 'radar-hello',
      id: this.options.selfId,
      name: this.name,
      platform: String(this.options.platform),
      ...(this.avatar ? { avatar: this.avatar } : {}),
      room: this.room,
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
      ...(this.avatar ? { fromAvatar: this.avatar } : {}),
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

  private clearConnectTimeout(): void {
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
  }

  private teardown(): void {
    this.clearConnectTimeout();
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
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
          this.sendToHost({
            t: 'radar-hello',
            id: this.options.selfId,
            name: this.name,
            platform: String(this.options.platform),
            ...(this.avatar ? { avatar: this.avatar } : {}),
            room: this.room,
          });
        });

        conn.on('data', (raw) => {
          if (this.stopped || this.hostConn !== conn) return;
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
              ...(packet.fromAvatar ? { fromAvatar: packet.fromAvatar } : {}),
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
          this.guests.set(conn, {
            id: packet.id,
            name: packet.name,
            platform: packet.platform,
            lastSeen: Date.now(),
            ...(packet.avatar ? { avatar: packet.avatar } : {}),
            room: packet.room,
          });
          this.broadcastRoster();
        } else if (packet.t === 'radar-request') {
          this.relayRequest(packet);
        }
      });

      conn.on('close', () => {
        if (this.stopped || this.peer !== peer) return;
        if (this.guests.delete(conn)) {
          this.broadcastRoster();
        }
      });

      conn.on('error', () => {
        if (this.stopped || this.peer !== peer) return;
        if (this.guests.delete(conn)) {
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
    if (!this.hostConn || this.hostConn.open === false) return;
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
        ...(packet.fromAvatar ? { fromAvatar: packet.fromAvatar } : {}),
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
      ...(this.avatar ? { avatar: this.avatar } : {}),
      room: this.room,
    };
    const deduped = new Map<string, RadarPeer>();
    for (const guest of this.guests.values()) {
      deduped.set(guest.id, guest);
    }
    const others = [...deduped.values()];
    const all: RadarPeer[] = [selfEntry, ...others];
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
