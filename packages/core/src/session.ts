import { DEFAULT_ICE_SERVERS, KEEPALIVE_INTERVAL_MS } from './constants';
import { encodeControl, parseControl, type ControlMessage, type GroupMember } from './protocol';
import { createTransferId, peerIdForRoom } from './room';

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
  /** Fires if host reassignment promotes a guest to host. */
  onRoleChange?: (role: SessionRole) => void;
  /** Fires on guests when the host explicitly ends/destroys the room. */
  onRoomClosed?: () => void;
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

async function toArrayBuffer(data: unknown): Promise<ArrayBuffer | null> {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    const view = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy.buffer;
  }
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return await data.arrayBuffer();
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
  private roleValue: SessionRole;
  private peer: PeerLike | null = null;
  private connections = new Set<PeerDataConnectionLike>();
  private peerMeta = new Map<PeerDataConnectionLike, GroupMember>();
  private selfMember: GroupMember | null = null;
  private latestRoster: GroupMember[] = [];
  private targetedSenderTarget = new Map<PeerDataConnectionLike, string>();
  private pendingGroupPeers: PeerDataConnectionLike[] = [];
  private groupAllowed = false;
  private pendingHandoffHostId: string | null = null;
  private handoffRetryCount = 0;
  private statusValue: SessionStatus = 'idle';
  private closed = false;
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;

  constructor(options: SessionOptions) {
    this.options = options;
    this.roleValue = options.role;
    this.roomId = peerIdForRoom(options.code);
  }

  get role(): SessionRole {
    return this.roleValue;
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

    const { Peer } = this.options;
    const role = this.roleValue;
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
      const enriched: ControlMessage = { ...message, peerId: this.selfId };
      this.selfMember = {
        id: this.selfId,
        name: message.name,
        platform: message.platform,
        avatar: message.avatar,
      };
      this.sendRaw(encodeControl(enriched));
      if (this.roleValue === 'host') this.broadcastRoster();
      return;
    }

    let outgoing: ControlMessage = message;
    if (
      message.t === 'offer' ||
      message.t === 'accept' ||
      message.t === 'reject' ||
      message.t === 'complete' ||
      message.t === 'cancel' ||
      message.t === 'chat'
    ) {
      outgoing = { ...message, fromPeerId: message.fromPeerId ?? this.selfId };
    }

    if (
      this.roleValue === 'host' &&
      (outgoing.t === 'offer' ||
        outgoing.t === 'accept' ||
        outgoing.t === 'reject' ||
        outgoing.t === 'complete' ||
        outgoing.t === 'cancel') &&
      outgoing.targetPeerId
    ) {
      const targetConn = this.findConnByPeerId(outgoing.targetPeerId);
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
    if (this.roleValue !== 'guest' || this.connections.size === 0) return;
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
    if (this.peer.open === false && !this.connected) {
      this.restartSignaling();
      return;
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
    if (this.roleValue === 'guest' && this.peer.open !== false) {
      this.connectAsGuest();
    }
  }

  close(destroyRoom = false): void {
    if (this.closed) return;
    if (this.roleValue === 'host' && this.connections.size > 0) {
      if (destroyRoom) {
        const packet = encodeControl({ t: 'room-closed' });
        for (const conn of this.connections) {
          try {
            conn.send(packet);
          } catch {
            // Ignore closing peer.
          }
        }
      } else if (this.groupAllowed || this.peerMeta.size > 1) {
        const nextHost = [...this.peerMeta.values()][0];
        if (nextHost) {
          const packet = encodeControl({ t: 'host-handoff', newHostId: nextHost.id });
          for (const conn of this.connections) {
            try {
              conn.send(packet);
            } catch {
              // Ignore closing peer.
            }
          }
        }
      }
    }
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
    if (this.roleValue === 'host' && this.connections.size >= 1 && !this.groupAllowed) {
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
        if (!this.closed) {
          this.options.onGroupRequest?.(this.pendingGroupPeers.length);
        }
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

    const markOpen = () => {
      if (this.closed || !this.connections.has(connection)) return;
      this.setStatus('connected');
      this.options.onPeersChange?.(this.connections.size);
      this.startKeepAlive();
    };

    if (connection.open) {
      markOpen();
    }
    connection.on('open', markOpen);

    connection.on('data', (data) => {
      void this.handleData(data, connection);
    });

    connection.on('close', () => {
      if (!this.connections.delete(connection)) return;
      this.peerMeta.delete(connection);
      this.targetedSenderTarget.delete(connection);
      this.options.onPeersChange?.(this.connections.size);
      if (this.roleValue === 'host') this.broadcastRoster();
      if (this.connections.size > 0) return;

      this.stopKeepAlive();
      if (this.closed) return;
      if (this.roleValue === 'host') {
        this.setStatus('waiting');
        return;
      }

      const handoffTarget =
        this.pendingHandoffHostId ??
        (this.latestRoster.length > 2
          ? this.latestRoster.slice(1).find((m) => m.id !== this.latestRoster[0]?.id)?.id ?? null
          : null);
      if (handoffTarget) {
        if (handoffTarget === this.selfId) {
          this.promoteToHost();
          return;
        }
        this.handoffRetryCount = 0;
        this.setStatus('reconnecting');
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (!this.closed && this.connections.size === 0) {
            this.connectAsGuest();
          }
        }, 550);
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
      if (this.closed || !this.connections.has(connection)) return;
      if (this.connections.size > 1) return;
      if (this.roleValue === 'guest' && this.reconnectAttempts < 2) return;
      this.emitError('peer-error', 'The data channel reported an error.', error);
    });
  }

  private async handleData(data: unknown, sourceConn: PeerDataConnectionLike): Promise<void> {
    if (typeof data === 'string') {
      const message = parseControl(data);
      if (!message) return;

      if (this.roleValue === 'host') {
        if (message.t === 'hello') {
          this.peerMeta.set(sourceConn, {
            id: message.peerId ?? createTransferId(),
            name: message.name,
            platform: message.platform,
            avatar: message.avatar,
          });
          this.broadcastRoster();
          if (this.connections.size <= 1) {
            this.options.onControl?.(message);
          }
          return;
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
            const targetConn = this.findConnByPeerId(message.targetPeerId);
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

        // Relay group chat and untargeted offers/cancels/requests to other peers.
        if (
          message.t === 'chat' ||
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

      if (message.t === 'room-closed') {
        this.pendingHandoffHostId = null;
        this.latestRoster = [];
        this.options.onRoomClosed?.();
        this.close();
        return;
      }

      if (message.t === 'host-handoff') {
        this.pendingHandoffHostId = message.newHostId;
        if (message.newHostId === this.selfId) {
          this.promoteToHost();
        } else {
          this.setStatus('reconnecting');
        }
        return;
      }

      if (message.t === 'roster') {
        this.latestRoster = message.peers;
        this.options.onRosterChange?.(message.peers.filter((p) => p.id !== this.selfId));
        return;
      }

      if (message.t === 'route') return;

      if (
        (message.t === 'offer' ||
          message.t === 'accept' ||
          message.t === 'reject' ||
          message.t === 'complete' ||
          message.t === 'cancel' ||
          message.t === 'chat') &&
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

    const buffer = await toArrayBuffer(data);
    if (!buffer) return;

    if (this.roleValue === 'host') {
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

  private relayRaw(payload: string | ArrayBuffer, excludeConn: PeerDataConnectionLike): void {
    for (const conn of this.connections) {
      if (conn === excludeConn) continue;
      try {
        conn.send(payload);
      } catch {
        // Ignore stale peer.
      }
    }
  }

  private broadcastRoster(): void {
    const all: GroupMember[] = [];
    if (this.selfMember) all.push(this.selfMember);
    for (const meta of this.peerMeta.values()) {
      all.push(meta);
    }
    this.options.onRosterChange?.([...this.peerMeta.values()]);
    const packet = encodeControl({ t: 'roster', peers: all });
    for (const conn of this.connections) {
      try {
        conn.send(packet);
      } catch {
        // Ignore stale peer.
      }
    }
  }

  private sendRaw(data: string | ArrayBuffer): void {
    if (this.connections.size === 0) {
      this.emitError('not-connected', 'No device is connected yet.');
      return;
    }
    for (const connection of this.connections) {
      try {
        connection.send(data);
      } catch (error) {
        this.emitError('connection-lost', 'The connection dropped while sending.', error);
      }
    }
  }

  private promoteToHost(): void {
    if (this.closed) return;
    this.roleValue = 'host';
    this.groupAllowed = true;
    this.pendingHandoffHostId = null;
    this.latestRoster = [];
    this.handoffRetryCount = 0;
    this.stopKeepAlive();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    for (const conn of this.connections) {
      try {
        conn.close();
      } catch {
        // Ignore.
      }
    }
    this.connections.clear();
    this.peerMeta.clear();
    this.targetedSenderTarget.clear();
    try {
      this.peer?.destroy();
    } catch {
      // Ignore.
    }
    this.peer = null;
    this.options.onRoleChange?.('host');
    this.options.onPeersChange?.(0);
    this.options.onRosterChange?.([]);

    this.setStatus('reconnecting');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.closed) return;
      this.start();
    }, 150);
  }

  private handlePeerError(error: unknown): void {
    const type = errorTypeOf(error);
    if (type === 'unavailable-id') {
      if (this.roleValue === 'host' && this.groupAllowed && this.handoffRetryCount < 4) {
        this.handoffRetryCount += 1;
        try {
          this.peer?.destroy();
        } catch {
          // Ignore.
        }
        this.peer = null;
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (!this.closed) this.start();
        }, 350);
        return;
      }
      this.setStatus('error');
      this.emitError('room-taken', 'That code is already in use. Generate a new one.', error);
      return;
    }
    if (type === 'peer-unavailable') {
      if (this.roleValue === 'guest' && this.pendingHandoffHostId && this.handoffRetryCount < 4) {
        this.handoffRetryCount += 1;
        this.setStatus('reconnecting');
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (!this.closed && this.connections.size === 0) this.connectAsGuest();
        }, 450);
        return;
      }
      this.setStatus('error');
      this.emitError(
        'room-not-found',
        'No device is hosting that code. Check the code and try again.',
        error,
      );
      return;
    }
    if (type === 'webrtc') {
      if (this.statusValue === 'connected') return;
      this.setStatus('error');
      this.emitError(
        'connection-lost',
        'Could not establish direct peer-to-peer connection. Check Wi-Fi or firewall.',
        error,
      );
      return;
    }
    if (
      type === 'network' ||
      type === 'socket-error' ||
      type === 'socket-closed' ||
      type === 'server-error' ||
      type === 'disconnected'
    ) {
      if (this.statusValue === 'connected') {
        return;
      }
      if (this.reconnectAttempts < 3) {
        this.restartSignaling();
        return;
      }
      this.setStatus('error');
      this.emitError(
        'peer-error',
        `Could not reach the signaling server (${type}). Check your internet or custom server.`,
        error,
      );
      return;
    }
    const detail =
      error instanceof Error && error.message ? `: ${error.message}` : '';
    this.emitError(
      'peer-error',
      type ? `Signaling error (${type})${detail}` : `The signaling server reported an error${detail}`,
      error,
    );
  }

  private restartSignaling(): void {
    if (this.closed || this.reconnectTimer) return;
    const delay = 800 * Math.pow(2, this.reconnectAttempts);
    this.reconnectAttempts += 1;
    this.setStatus('reconnecting');
    try {
      this.peer?.destroy();
    } catch {
      // Ignore.
    }
    this.peer = null;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closed && this.connections.size === 0) {
        this.start();
      }
    }, delay);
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
    this.stopKeepAlive();
    this.keepAliveTimer = setInterval(() => {
      if (this.closed || !this.connected) return;
      for (const connection of this.connections) {
        try {
          connection.send(encodeControl({ t: 'ping', ts: Date.now() }));
        } catch {
          // Ignore transient keepalive failures; channel close/error handles drops.
        }
      }
    }, KEEPALIVE_INTERVAL_MS);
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
