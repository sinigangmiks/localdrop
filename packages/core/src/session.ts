import { DEFAULT_ICE_SERVERS, KEEPALIVE_INTERVAL_MS, PONG_STALE_MS } from './constants';
import {
  compactAvatarForControl,
  encodeControl,
  parseAvatar,
  parseControl,
  type ControlMessage,
  type GroupMember,
  type HelloMessage,
} from './protocol';
import { createTransferId, peerIdForRoom } from './room';

const MAX_CONTROL_PACKET_CHARS = 32_000;
const SESSION_AVATAR_CHUNK_CHARS = 20_000;

export type SessionRole = 'host' | 'guest';

export type SessionStatus =
  | 'idle'
  | 'signaling'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'closed'
  | 'error';

export type SessionErrorCode =
  | 'room-taken'
  | 'room-not-found'
  | 'peer-error'
  | 'connection-lost'
  | 'not-connected';

export interface SessionError {
  code: SessionErrorCode;
  message: string;
  cause?: unknown;
}

/**
 * Structural view of the slice of PeerJS we use. Keeping it structural lets
 * React Native inject the class after WebRTC globals have been installed.
 */
export interface PeerDataConnectionLike {
  on(event: string, listener: (argument?: unknown) => void): void;
  send(data: string | ArrayBuffer): void;
  close(): void;
  readonly dataChannel?: { bufferedAmount?: number; binaryType?: string } | null;
  readonly open?: boolean;
}

export interface PeerLike {
  on(event: string, listener: (argument?: unknown) => void): void;
  connect(id: string, options?: Record<string, unknown>): PeerDataConnectionLike;
  destroy(): void;
  reconnect?(): void;
  readonly open?: boolean;
}

export type PeerConstructor = new (
  id?: string,
  options?: Record<string, unknown>,
) => PeerLike;

export interface SessionOptions {
  /** The PeerJS constructor, injected so each platform controls module load order. */
  Peer: PeerConstructor;
  role: SessionRole;
  code: string;
  peerOptions?: Record<string, unknown>;
  iceServers?: readonly string[];
  onStatus?: (status: SessionStatus, detail?: string) => void;
  onControl?: (message: ControlMessage) => void;
  onBinary?: (payload: ArrayBuffer) => void;
  onError?: (error: SessionError) => void;
  /** Fires on the host when an additional peer tries to join an active 1:1 room. */
  onGroupRequest?: (pendingCount: number) => void;
  /** Fires whenever the number of connected peers changes. */
  onPeersChange?: (count: number) => void;
  /** Fires whenever the group member roster updates. */
  onRosterChange?: (members: GroupMember[]) => void;
}

export function defaultPeerOptions(
  iceServers: readonly string[] = DEFAULT_ICE_SERVERS,
): Record<string, unknown> {
  return {
    debug: 0,
    config: {
      iceServers: iceServers.map((urls) => ({ urls })),
      iceCandidatePoolSize: 4,
    },
  };
}

function toArrayBufferSync(data: unknown): ArrayBuffer | null {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    if (
      data.byteOffset === 0 &&
      data.byteLength === data.buffer.byteLength &&
      data.buffer instanceof ArrayBuffer
    ) {
      return data.buffer;
    }
    const view = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy.buffer;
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
 * Signaling + data-channel lifecycle for one 1:1 session.
 *
 * The host claims a deterministic peer id derived from the room code, so a
 * guest only needs the code to find it. Everything after the handshake is a
 * direct, DTLS-encrypted WebRTC data channel: file bytes never touch a server.
 */
export class LocalDropSession {
  readonly roomId: string;
  readonly selfId: string = createTransferId();
  private readonly options: SessionOptions;
  private peer: PeerLike | null = null;
  private connections = new Set<PeerDataConnectionLike>();
  private peerMeta = new Map<PeerDataConnectionLike, GroupMember>();
  private selfMember: GroupMember | null = null;
  private targetedSenderTarget = new Map<PeerDataConnectionLike, string>();
  private pendingGroupPeers: PeerDataConnectionLike[] = [];
  private blobChains = new WeakMap<PeerDataConnectionLike, Promise<void>>();
  private lastSeenAt = new Map<PeerDataConnectionLike, number>();
  private offerConnByTransferId = new Map<string, PeerDataConnectionLike>();
  private pendingOutboundControls: ControlMessage[] = [];
  private lastHello: HelloMessage | null = null;
  private avatarCache = new Map<string, string>();
  private pendingAvatarChunks = new Map<string, { total: number; parts: string[] }>();
  private lastRoster: GroupMember[] = [];
  private groupAllowed = false;
  private statusValue: SessionStatus = 'idle';
  private closed = false;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;

  constructor(options: SessionOptions) {
    this.options = options;
    this.roomId = peerIdForRoom(options.code);
  }

  get status(): SessionStatus {
    return this.statusValue;
  }

  get connected(): boolean {
    return this.statusValue === 'connected' && this.connections.size > 0;
  }

  get peerCount(): number {
    return this.connections.size;
  }

  start(): void {
    if (this.peer || this.closed) return;

    const { Peer, role } = this.options;
    this.setStatus('signaling');

    const peerOptions = {
      ...defaultPeerOptions(this.options.iceServers),
      ...this.options.peerOptions,
    };
    const peer = new Peer(role === 'host' ? this.roomId : undefined, peerOptions);
    this.peer = peer;

    peer.on('open', () => {
      if (this.closed) return;
      this.reconnectAttempts = 0;
      if (role === 'host') {
        if (this.connections.size === 0) this.setStatus('waiting');
        return;
      }
      if (this.connections.size === 0) this.connectAsGuest();
    });

    peer.on('connection', (connection) => {
      if (this.closed) return;
      this.attach(connection as PeerDataConnectionLike);
    });

    peer.on('error', (error) => {
      this.handlePeerError(error);
    });

    peer.on('disconnected', () => {
      this.handleDisconnect();
    });
  }

  sendControl(message: ControlMessage): void {
    if (message.t === 'hello') {
      const validAvatar = parseAvatar(message.avatar);
      const enriched: HelloMessage = {
        ...message,
        peerId: this.selfId,
        ...(validAvatar ? { avatar: validAvatar } : { avatar: undefined }),
      };
      if (!validAvatar) delete enriched.avatar;
      this.lastHello = enriched;
      if (validAvatar) {
        this.avatarCache.set(this.selfId, validAvatar);
      } else {
        this.avatarCache.delete(this.selfId);
      }
      this.selfMember = {
        id: this.selfId,
        name: enriched.name,
        platform: enriched.platform,
        ...(validAvatar ? { avatar: validAvatar } : {}),
      };
      if (this.connections.size === 0) {
        this.emitError('not-connected', 'No device is connected yet.');
        return;
      }
      for (const connection of this.connections) {
        if (connection.open === false) continue;
        this.sendHelloTo(connection, enriched);
      }
      if (this.options.role === 'host') this.broadcastRoster();
      return;
    }

    if (
      this.connections.size === 0 &&
      !this.closed &&
      (this.statusValue === 'connecting' ||
        this.statusValue === 'reconnecting' ||
        this.statusValue === 'waiting') &&
      (message.t === 'offer' ||
        message.t === 'accept' ||
        message.t === 'reject' ||
        message.t === 'complete' ||
        message.t === 'cancel' ||
        message.t === 'chat' ||
        message.t === 'request-drop')
    ) {
      this.pendingOutboundControls.push(message);
      return;
    }

    let outgoing: ControlMessage = message;
    if (
      message.t === 'offer' ||
      message.t === 'accept' ||
      message.t === 'reject' ||
      message.t === 'complete' ||
      message.t === 'cancel' ||
      message.t === 'chat' ||
      message.t === 'typing' ||
      message.t === 'react'
    ) {
      outgoing = { ...message, fromPeerId: message.fromPeerId ?? this.selfId };
    }

    if (outgoing.t === 'offer' || outgoing.t === 'chat' || outgoing.t === 'request-drop') {
      const compactAvatar = compactAvatarForControl(outgoing.fromAvatar);
      if (compactAvatar) {
        outgoing = { ...outgoing, fromAvatar: compactAvatar };
      } else if (outgoing.fromAvatar !== undefined) {
        const { fromAvatar: _drop, ...rest } = outgoing;
        outgoing = rest as ControlMessage;
      }
    }

    if (
      this.options.role === 'host' &&
      (outgoing.t === 'offer' ||
        outgoing.t === 'accept' ||
        outgoing.t === 'reject' ||
        outgoing.t === 'complete' ||
        outgoing.t === 'cancel') &&
      outgoing.targetPeerId
    ) {
      const targetConn = this.findTargetConn(outgoing.targetPeerId, outgoing.transferId);
      if (targetConn) {
        try {
          targetConn.send(encodeControl(outgoing));
        } catch (error) {
          this.emitError('connection-lost', 'The connection dropped while sending.', error);
        }
      }
      return;
    }

    this.sendRaw(encodeControl(outgoing));
  }

  setFrameTarget(targetPeerId?: string): void {
    if (this.options.role !== 'guest' || this.connections.size === 0) return;
    this.sendRaw(encodeControl({ t: 'route', targetPeerId }));
  }

  sendFrame(frame: ArrayBuffer, targetPeerId?: string): void {
    if (targetPeerId) {
      const targetConn = this.findConnByPeerId(targetPeerId);
      if (targetConn) {
        try {
          targetConn.send(frame);
        } catch (error) {
          this.emitError('connection-lost', 'The connection dropped while sending.', error);
        }
        return;
      }
      if (this.options.role === 'host') return;
    }
    this.sendRaw(frame);
  }

  bufferedAmount(): number {
    let max = 0;
    for (const conn of this.connections) {
      const amount = conn.dataChannel?.bufferedAmount ?? 0;
      if (amount > max) max = amount;
    }
    return max;
  }

  /**
   * Approves or declines waiting peers who tried to join an active 1:1 room.
   * Approving enables group mode for the rest of this room session.
   */
  allowGroup(allow: boolean): void {
    const waiting = this.pendingGroupPeers.splice(0);
    if (!allow) {
      for (const conn of waiting) {
        try {
          conn.close();
        } catch {
          // Ignore.
        }
      }
      return;
    }
    this.groupAllowed = true;
    for (const conn of waiting) {
      this.activateConnection(conn);
    }
  }

  /**
   * Called when an app returns from background (e.g. Android AppState -> active).
   * Reconnects the signaling socket and, for guests, re-dials the host if the
   * OS dropped the DataChannel while suspended.
   */
  ensureAlive(): void {
    if (this.closed || !this.peer) return;
    if (this.peer.open === false && this.peer.reconnect) {
      try {
        this.peer.reconnect();
      } catch {
        // Error handler handles reconnect failures.
      }
    }
    if (this.connections.size > 0) {
      for (const conn of this.connections) {
        if (conn.open) {
          try {
            conn.send(encodeControl({ t: 'ping', ts: Date.now() }));
          } catch {
            // Ignore; close listener will trigger if dead.
          }
        }
      }
      return;
    }
    if (this.options.role === 'guest' && this.peer.open !== false) {
      this.connectAsGuest();
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopKeepAlive();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    for (const conn of [...this.connections, ...this.pendingGroupPeers]) {
      try {
        conn.close();
      } catch {
        // Ignore teardown races.
      }
    }
    this.connections.clear();
    this.peerMeta.clear();
    this.targetedSenderTarget.clear();
    this.lastSeenAt.clear();
    this.offerConnByTransferId.clear();
    this.pendingOutboundControls = [];
    this.avatarCache.clear();
    this.pendingAvatarChunks.clear();
    this.lastRoster = [];
    this.pendingGroupPeers = [];
    this.options.onPeersChange?.(0);
    try {
      this.peer?.destroy();
    } catch {
      // Ignore teardown races.
    }
    this.peer = null;
    this.setStatus('closed');
  }

  private connectAsGuest(): void {
    const peer = this.peer;
    if (!peer) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.setStatus('connecting');
    try {
      const connection = peer.connect(this.roomId, {
        reliable: true,
        // 'raw' keeps strings as text frames and ArrayBuffers as binary frames
        // on every runtime (browsers, react-native-webrtc), with no packing.
        serialization: 'raw',
      });
      this.attach(connection);
    } catch (error) {
      this.emitError('peer-error', 'Could not reach the signaling server.', error);
    }
  }

  private attach(connection: PeerDataConnectionLike): void {
    if (this.options.role === 'host' && this.connections.size >= 1 && !this.groupAllowed) {
      if (this.pendingGroupPeers.length >= 7) {
        try {
          connection.close();
        } catch {
          // Ignore.
        }
        return;
      }
      this.pendingGroupPeers.push(connection);
      connection.on('close', () => {
        this.pendingGroupPeers = this.pendingGroupPeers.filter((c) => c !== connection);
      });
      this.options.onGroupRequest?.(this.pendingGroupPeers.length);
      return;
    }

    this.activateConnection(connection);
  }

  private activateConnection(connection: PeerDataConnectionLike): void {
    this.connections.add(connection);
    try {
      if (connection.dataChannel) {
        connection.dataChannel.binaryType = 'arraybuffer';
      }
    } catch {
      // Some transports expose a read-only DataChannel shim.
    }

    let opened = false;
    const markOpen = () => {
      if (opened || this.closed || !this.connections.has(connection)) return;
      opened = true;
      this.lastSeenAt.set(connection, Date.now());
      this.setStatus('connected');
      this.options.onPeersChange?.(this.connections.size);
      this.startKeepAlive();
      if (this.lastHello) {
        this.sendHelloTo(connection, this.lastHello);
      }
      if (this.options.role === 'host' && (this.selfMember || this.peerMeta.size > 0)) {
        this.sendRosterTo(connection);
      }
      if (this.pendingOutboundControls.length > 0) {
        const queued = this.pendingOutboundControls.splice(0);
        for (const msg of queued) {
          this.sendControl(msg);
        }
      }
    };

    if (connection.open) {
      markOpen();
    }
    connection.on('open', markOpen);

    connection.on('data', (data) => {
      this.handleData(data, connection);
    });

    connection.on('close', () => {
      if (!this.connections.delete(connection)) return;
      this.peerMeta.delete(connection);
      this.targetedSenderTarget.delete(connection);
      this.lastSeenAt.delete(connection);
      for (const [txId, offerConn] of this.offerConnByTransferId.entries()) {
        if (offerConn === connection) this.offerConnByTransferId.delete(txId);
      }
      this.options.onPeersChange?.(this.connections.size);
      if (this.options.role === 'host') this.broadcastRoster();
      if (this.connections.size > 0) return;

      this.stopKeepAlive();
      if (this.closed) return;
      if (this.options.role === 'host') {
        this.setStatus('waiting');
        return;
      }
      // If a guest DataChannel drops unexpectedly, attempt a quick re-dial before closing.
      if (this.peer && this.peer.open !== false && this.reconnectAttempts < 2) {
        this.reconnectAttempts += 1;
        this.setStatus('reconnecting');
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (!this.closed && this.connections.size === 0) {
            this.connectAsGuest();
          }
        }, 1000);
        return;
      }
      this.setStatus('closed');
    });

    connection.on('error', (error) => {
      this.emitError('peer-error', 'The data channel reported an error.', error);
    });
  }

  private handleData(data: unknown, sourceConn: PeerDataConnectionLike): void {
    this.lastSeenAt.set(sourceConn, Date.now());
    if (typeof data === 'string') {
      const message = parseControl(data);
      if (!message) return;

      if (message.t === 'ping') {
        if (!message.pong) {
          try {
            sourceConn.send(encodeControl({ t: 'ping', ts: message.ts, pong: true }));
          } catch {
            // Ignore stale peer.
          }
        }
        return;
      }

      if (message.t === 'avatar-chunk') {
        const avatar = this.ingestAvatarChunk(message);
        if (!avatar) return;
        this.avatarCache.set(message.peerId, avatar);
        if (this.options.role === 'host') {
          let updated = false;
          for (const [conn, meta] of this.peerMeta.entries()) {
            if (meta.id === message.peerId) {
              this.peerMeta.set(conn, { ...meta, avatar });
              updated = true;
            }
          }
          if (updated) this.broadcastRoster();
        } else if (message.peerId !== this.selfId) {
          let changed = false;
          this.lastRoster = this.lastRoster.map((p) => {
            if (p.id !== message.peerId) return p;
            changed = true;
            return { ...p, avatar };
          });
          if (changed) {
            this.options.onRosterChange?.(this.lastRoster);
          }
        }
        return;
      }

      if (this.options.role === 'host') {
        if (message.t === 'hello') {
          const peerId = message.peerId ?? createTransferId();
          const avatar = message.avatar ?? this.avatarCache.get(peerId);
          if (message.avatar) {
            this.avatarCache.set(peerId, message.avatar);
          }
          this.peerMeta.set(sourceConn, {
            id: peerId,
            name: message.name,
            platform: message.platform,
            ...(avatar ? { avatar } : {}),
          });
          this.broadcastRoster();
          if (this.connections.size <= 1) {
            this.options.onControl?.(message);
          }
          return;
        }

        if (message.t === 'offer') {
          this.offerConnByTransferId.set(message.transferId, sourceConn);
        }

        if (message.t === 'route') {
          if (message.targetPeerId) {
            this.targetedSenderTarget.set(sourceConn, message.targetPeerId);
          } else {
            this.targetedSenderTarget.delete(sourceConn);
          }
          return;
        }

        if (
          (message.t === 'offer' ||
            message.t === 'accept' ||
            message.t === 'reject' ||
            message.t === 'complete' ||
            message.t === 'cancel') &&
          message.targetPeerId
        ) {
          if (message.t === 'offer') {
            this.targetedSenderTarget.set(sourceConn, message.targetPeerId);
          }
          if (message.targetPeerId === this.selfId) {
            this.options.onControl?.(message);
          } else {
            const targetConn = this.findTargetConn(message.targetPeerId, message.transferId);
            if (targetConn) {
              try {
                targetConn.send(data);
              } catch {
                // Ignore stale peer.
              }
            }
          }
          return;
        }

        if (message.t === 'offer') {
          this.targetedSenderTarget.delete(sourceConn);
        }

        // Relay group chat, typing, reactions, and untargeted offers/cancels/requests to other peers.
        if (
          message.t === 'chat' ||
          message.t === 'typing' ||
          message.t === 'react' ||
          message.t === 'offer' ||
          message.t === 'accept' ||
          message.t === 'reject' ||
          message.t === 'complete' ||
          message.t === 'cancel' ||
          message.t === 'request-drop'
        ) {
          this.relayRaw(data, sourceConn);
        }
      }

      if (message.t === 'roster') {
        const others = message.peers
          .filter((p) => p.id !== this.selfId)
          .map((p) => {
            if (p.avatar) {
              this.avatarCache.set(p.id, p.avatar);
              return p;
            }
            const cached = this.avatarCache.get(p.id);
            return cached ? { ...p, avatar: cached } : p;
          });
        this.lastRoster = others;
        this.options.onRosterChange?.(others);
        return;
      }

      if (message.t === 'route') return;

      if (
        (message.t === 'offer' ||
          message.t === 'accept' ||
          message.t === 'reject' ||
          message.t === 'complete' ||
          message.t === 'cancel' ||
          message.t === 'chat' ||
          message.t === 'typing' ||
          message.t === 'react') &&
        message.fromPeerId === this.selfId
      ) {
        return;
      }

      if (
        (message.t === 'offer' ||
          message.t === 'accept' ||
          message.t === 'reject' ||
          message.t === 'complete' ||
          message.t === 'cancel') &&
        message.targetPeerId &&
        message.targetPeerId !== this.selfId
      ) {
        return;
      }

      this.options.onControl?.(message);
      return;
    }

    const buffer = toArrayBufferSync(data);
    if (buffer) {
      this.dispatchBinary(buffer, sourceConn);
      return;
    }

    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      const prev = this.blobChains.get(sourceConn) ?? Promise.resolve();
      const next = prev
        .then(async () => {
          const decoded = await data.arrayBuffer();
          if (this.closed || !this.connections.has(sourceConn)) return;
          this.dispatchBinary(decoded, sourceConn);
        })
        .catch(() => {
          // Ignore malformed/aborted Blob reads.
        });
      this.blobChains.set(sourceConn, next);
    }
  }

  private dispatchBinary(buffer: ArrayBuffer, sourceConn: PeerDataConnectionLike): void {
    if (this.options.role === 'host') {
      const targetId = this.targetedSenderTarget.get(sourceConn);
      if (targetId) {
        if (targetId === this.selfId) {
          this.options.onBinary?.(buffer);
        } else {
          const targetConn = this.findConnByPeerId(targetId);
          try {
            targetConn?.send(buffer);
          } catch {
            // Ignore stale peer.
          }
        }
        return;
      }
      this.relayRaw(buffer, sourceConn);
    }

    this.options.onBinary?.(buffer);
  }

  private findConnByPeerId(peerId: string): PeerDataConnectionLike | null {
    for (const [conn, meta] of this.peerMeta.entries()) {
      if (meta.id === peerId) return conn;
    }
    return null;
  }

  private findTargetConn(targetPeerId: string, transferId?: string): PeerDataConnectionLike | null {
    const byPeer = this.findConnByPeerId(targetPeerId);
    if (byPeer) return byPeer;
    if (transferId) {
      const byOffer = this.offerConnByTransferId.get(transferId);
      if (byOffer && this.connections.has(byOffer) && byOffer.open !== false) return byOffer;
    }
    if (this.connections.size === 1) {
      const sole = this.connections.values().next().value;
      if (sole && sole.open !== false) return sole;
    }
    return null;
  }

  private ingestAvatarChunk(
    packet: Extract<ControlMessage, { t: 'avatar-chunk' }>,
  ): string | null {
    const existing = this.pendingAvatarChunks.get(packet.peerId);
    const entry =
      existing && existing.total === packet.total
        ? existing
        : { total: packet.total, parts: new Array<string>(packet.total) };
    entry.parts[packet.index] = packet.chunk;
    this.pendingAvatarChunks.set(packet.peerId, entry);

    for (let i = 0; i < entry.total; i += 1) {
      if (typeof entry.parts[i] !== 'string') return null;
    }
    this.pendingAvatarChunks.delete(packet.peerId);
    return parseAvatar(entry.parts.join('')) ?? null;
  }

  private sendAvatarChunksTo(conn: PeerDataConnectionLike, peerId: string, avatar: string): void {
    const total = Math.ceil(avatar.length / SESSION_AVATAR_CHUNK_CHARS);
    if (total < 1 || total > 32) return;
    for (let index = 0; index < total; index += 1) {
      const chunk = avatar.slice(
        index * SESSION_AVATAR_CHUNK_CHARS,
        (index + 1) * SESSION_AVATAR_CHUNK_CHARS,
      );
      try {
        conn.send(encodeControl({ t: 'avatar-chunk', peerId, total, index, chunk }));
      } catch {
        break;
      }
    }
  }

  private sendHelloTo(conn: PeerDataConnectionLike, hello: HelloMessage): void {
    const serialized = encodeControl(hello);
    if (serialized.length <= MAX_CONTROL_PACKET_CHARS || !hello.avatar) {
      try {
        conn.send(serialized);
      } catch {
        // Ignore stale peer.
      }
      return;
    }
    const { avatar, ...lightweight } = hello;
    try {
      conn.send(encodeControl(lightweight));
    } catch {
      return;
    }
    this.sendAvatarChunksTo(conn, hello.peerId ?? this.selfId, avatar);
  }

  private relayRaw(payload: string | ArrayBuffer, excludeConn: PeerDataConnectionLike): void {
    for (const conn of this.connections) {
      if (conn === excludeConn || conn.open === false) continue;
      try {
        conn.send(payload);
      } catch {
        // Ignore stale peer.
      }
    }
  }

  private buildRosterMembers(): { others: GroupMember[]; all: GroupMember[] } {
    const deduped = new Map<string, GroupMember>();
    for (const meta of this.peerMeta.values()) {
      deduped.set(meta.id, meta);
    }
    const others = [...deduped.values()];
    const all = this.selfMember ? [this.selfMember, ...others] : others;
    return { others, all };
  }

  private sendRosterTo(conn: PeerDataConnectionLike, rosterAll?: GroupMember[]): void {
    if (conn.open === false) return;
    const all = rosterAll ?? this.buildRosterMembers().all;
    const packet = encodeControl({ t: 'roster', peers: all });
    if (packet.length <= MAX_CONTROL_PACKET_CHARS) {
      try {
        conn.send(packet);
      } catch {
        // Ignore stale peer.
      }
      return;
    }
    const lightweight = all.map(({ avatar: _drop, ...rest }) => rest);
    try {
      conn.send(encodeControl({ t: 'roster', peers: lightweight }));
    } catch {
      return;
    }
    for (const member of all) {
      if (!member.avatar) continue;
      this.sendAvatarChunksTo(conn, member.id, member.avatar);
    }
  }

  private broadcastRoster(): void {
    const { others, all } = this.buildRosterMembers();
    this.options.onRosterChange?.(others);
    for (const conn of this.connections) {
      this.sendRosterTo(conn, all);
    }
  }

  private sendRaw(data: string | ArrayBuffer): void {
    if (this.connections.size === 0) {
      this.emitError('not-connected', 'No device is connected yet.');
      return;
    }
    for (const connection of this.connections) {
      if (connection.open === false) continue;
      try {
        connection.send(data);
      } catch (error) {
        this.emitError('connection-lost', 'The connection dropped while sending.', error);
      }
    }
  }

  private handlePeerError(error: unknown): void {
    const type = errorTypeOf(error);
    if (type === 'unavailable-id') {
      this.setStatus('error');
      this.emitError('room-taken', 'That code is already in use. Generate a new one.', error);
      return;
    }
    if (type === 'peer-unavailable') {
      this.setStatus('error');
      this.emitError(
        'room-not-found',
        'No device is hosting that code. Check the code and try again.',
        error,
      );
      return;
    }
    if (type === 'network' || type === 'server-error' || type === 'socket-error') {
      this.emitError(
        'peer-error',
        'Could not reach the signaling server. Check your internet/Wi-Fi connection or custom LAN server settings.',
        error,
      );
      return;
    }
    this.emitError('peer-error', 'The signaling server reported an error.', error);
  }

  private handleDisconnect(): void {
    if (this.closed) return;
    // Keep active P2P data-channel sessions alive even if the signaling socket idles out.
    if (this.statusValue !== 'connected') {
      this.setStatus('reconnecting');
    }
    const peer = this.peer;
    if (!peer?.reconnect || this.reconnectAttempts >= 3) {
      if (this.statusValue !== 'connected') this.setStatus('error');
      return;
    }
    if (this.reconnectTimer) return;
    const delay = 1200 * Math.pow(2, this.reconnectAttempts);
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.closed) return;
      try {
        peer.reconnect?.();
      } catch {
        // The normal error path reports the failure.
      }
    }, delay);
  }

  private startKeepAlive(): void {
    if (this.keepAliveTimer) return;
    this.keepAliveTimer = setInterval(() => {
      if (this.closed || !this.connected) return;
      const now = Date.now();
      for (const connection of [...this.connections]) {
        const lastSeen = this.lastSeenAt.get(connection) ?? now;
        if (now - lastSeen > PONG_STALE_MS) {
          try {
            connection.close();
          } catch {
            // Ignore.
          }
          continue;
        }
        if (connection.open === false) continue;
        try {
          connection.send(encodeControl({ t: 'ping', ts: now }));
        } catch {
          // Ignore transient keepalive failures; channel close/error handles drops.
        }
      }
    }, KEEPALIVE_INTERVAL_MS);
    (this.keepAliveTimer as { unref?: () => void }).unref?.();
  }

  private stopKeepAlive(): void {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  private setStatus(status: SessionStatus, detail?: string): void {
    if (this.statusValue === status) return;
    this.statusValue = status;
    this.options.onStatus?.(status, detail);
  }

  private emitError(code: SessionErrorCode, message: string, cause?: unknown): void {
    this.options.onError?.({ code, message, cause });
  }
}
