import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KEEPALIVE_INTERVAL_MS,
  LocalDropSession,
  PONG_STALE_MS,
  createHello,
  encodeFrame,
  hashAvatarDataUrl,
  type ControlMessage,
  type GroupMember,
  type KnownPeerRecord,
  type PeerConstructor,
  type PeerLike,
  type PeerResourceStore,
  type SessionStatus,
} from '../src/index';

type Listener = (argument?: unknown) => void;

class FakeDataConnection {
  open = false;
  dataChannel: { bufferedAmount: number; binaryType?: string } = {
    bufferedAmount: 0,
    binaryType: 'blob',
  };
  remote: FakeDataConnection | null = null;
  private readonly listeners = new Map<string, Listener[]>();

  on(event: string, listener: Listener): void {
    const existing = this.listeners.get(event) ?? [];
    existing.push(listener);
    this.listeners.set(event, existing);
  }

  emit(event: string, argument?: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(argument);
  }

  send(data: string | ArrayBuffer): void {
    const remote = this.remote;
    queueMicrotask(() => remote?.emit('data', data));
  }

  close(): void {
    this.open = false;
    this.emit('close');
    const remote = this.remote;
    this.remote = null;
    if (remote) {
      remote.open = false;
      remote.emit('close');
    }
  }

  link(other: FakeDataConnection): void {
    this.remote = other;
    other.remote = this;
  }

  openNow(): void {
    this.open = true;
    this.emit('open');
  }
}

class FakePeer {
  static registry = new Map<string, FakePeer>();

  readonly id: string;
  readonly open = false;
  destroyed = false;
  private readonly listeners = new Map<string, Listener[]>();
  private readonly connections: FakeDataConnection[] = [];

  constructor(id?: string, readonly options?: Record<string, unknown>) {
    this.id = id ?? `fake-${Math.random().toString(36).slice(2, 10)}`;
    if (FakePeer.registry.has(this.id)) {
      queueMicrotask(() => this.emit('error', { type: 'unavailable-id' }));
      return;
    }
    FakePeer.registry.set(this.id, this);
    queueMicrotask(() => this.emit('open'));
  }

  on(event: string, listener: Listener): void {
    const existing = this.listeners.get(event) ?? [];
    existing.push(listener);
    this.listeners.set(event, existing);
  }

  emit(event: string, argument?: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(argument);
  }

  connect(id: string): FakeDataConnection {
    const host = FakePeer.registry.get(id);
    const local = new FakeDataConnection();
    if (!host) {
      queueMicrotask(() => this.emit('error', { type: 'peer-unavailable' }));
      return local;
    }
    const remote = new FakeDataConnection();
    local.link(remote);
    this.connections.push(local);
    queueMicrotask(() => {
      host.emit('connection', remote);
      local.openNow();
      remote.openNow();
    });
    return local;
  }

  destroy(): void {
    this.destroyed = true;
    FakePeer.registry.delete(this.id);
  }

  reconnect(): void {
    queueMicrotask(() => this.emit('open'));
  }
}

const Peer = FakePeer as unknown as PeerConstructor & (new () => PeerLike);

const settle = (ms = 15): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

describe('LocalDropSession', () => {
  beforeEach(() => {
    FakePeer.registry.clear();
  });

  it('connects a guest to a host and carries control + binary data', async () => {
    const hostStatuses: SessionStatus[] = [];
    const guestStatuses: SessionStatus[] = [];
    const hostControls: ControlMessage[] = [];
    const hostBinary: ArrayBuffer[] = [];

    const host = new LocalDropSession({
      Peer,
      role: 'host',
      code: 'k7m2qa',
      onStatus: (status) => hostStatuses.push(status),
      onControl: (message) => hostControls.push(message),
      onBinary: (payload) => hostBinary.push(payload),
    });
    const guest = new LocalDropSession({
      Peer,
      role: 'guest',
      code: 'K7M-2QA',
      onStatus: (status) => guestStatuses.push(status),
    });

    host.start();
    guest.start();
    await settle();

    expect(hostStatuses).toContain('waiting');
    expect(hostStatuses.at(-1)).toBe('connected');
    expect(guestStatuses.at(-1)).toBe('connected');
    expect(host.connected).toBe(true);
    expect(guest.connected).toBe(true);

    guest.sendControl(createHello('Pixel', 'android'));
    await settle();
    expect(hostControls).toEqual([
      { t: 'hello', v: 1, name: 'Pixel', platform: 'android', peerId: guest.selfId },
    ]);

    guest.sendFrame(encodeFrame(3, 9, new Uint8Array([4, 5, 6])));
    await settle();
    expect(hostBinary).toHaveLength(1);
    expect(new Uint8Array(hostBinary[0] ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array(encodeFrame(3, 9, new Uint8Array([4, 5, 6]))),
    );
  });

  it('reports a taken room code', async () => {
    const errors: string[] = [];
    const first = new LocalDropSession({ Peer, role: 'host', code: 'abc123' });
    first.start();
    await settle();

    const second = new LocalDropSession({
      Peer,
      role: 'host',
      code: 'ABC-123',
      onError: (error) => errors.push(error.code),
    });
    second.start();
    await settle();

    expect(errors).toContain('room-taken');
    expect(second.status).toBe('error');
  });

  it('reports a missing room', async () => {
    const errors: string[] = [];
    const guest = new LocalDropSession({
      Peer,
      role: 'guest',
      code: 'zzz999',
      onError: (error) => errors.push(error.code),
    });
    guest.start();
    await settle();

    expect(errors).toContain('room-not-found');
    expect(guest.status).toBe('error');
  });

  it('marks the host as waiting again when the guest leaves', async () => {
    const statuses: SessionStatus[] = [];
    const host = new LocalDropSession({
      Peer,
      role: 'host',
      code: 'drop01',
      onStatus: (status) => statuses.push(status),
    });
    const guest = new LocalDropSession({ Peer, role: 'guest', code: 'drop01' });
    host.start();
    guest.start();
    await settle();
    expect(host.status).toBe('connected');

    guest.close();
    await settle();

    expect(statuses.at(-1)).toBe('waiting');
  });

  it('refuses to send before a peer is attached', () => {
    const errors: string[] = [];
    const session = new LocalDropSession({
      Peer,
      role: 'host',
      code: 'solo01',
      onError: (error) => errors.push(error.code),
    });
    session.start();
    session.sendControl(createHello('x', 'web'));
    expect(errors).toEqual(['not-connected']);
    session.close();
  });

  it('keeps connected status if signaling disconnects while data channel is open', async () => {
    const host = new LocalDropSession({ Peer, role: 'host', code: 'keep01' });
    const guest = new LocalDropSession({ Peer, role: 'guest', code: 'keep01' });
    host.start();
    guest.start();
    await settle();
    expect(host.connected).toBe(true);

    FakePeer.registry.get('ld-keep01')?.emit('disconnected');
    await settle();
    expect(host.status).toBe('connected');
    expect(host.connected).toBe(true);
  });

  it('prompts for group link when a second guest joins and admits them when allowed', async () => {
    let groupPrompts = 0;
    const hostControls: ControlMessage[] = [];
    const guest1Controls: ControlMessage[] = [];
    const guest2Controls: ControlMessage[] = [];

    const host = new LocalDropSession({
      Peer,
      role: 'host',
      code: 'grp001',
      onGroupRequest: (count) => {
        groupPrompts = count;
      },
      onControl: (msg) => hostControls.push(msg),
    });
    const guest1 = new LocalDropSession({
      Peer,
      role: 'guest',
      code: 'grp001',
      onControl: (msg) => guest1Controls.push(msg),
    });
    const guest2 = new LocalDropSession({
      Peer,
      role: 'guest',
      code: 'grp001',
      onControl: (msg) => guest2Controls.push(msg),
    });

    host.start();
    guest1.start();
    await settle();
    expect(host.peerCount).toBe(1);

    guest2.start();
    await settle();
    expect(groupPrompts).toBe(1);
    expect(host.peerCount).toBe(1);

    host.allowGroup(true);
    await settle();
    expect(host.peerCount).toBe(2);

    host.sendControl(createHello('Host', 'web'));
    await settle();
    expect(guest1Controls.length).toBeGreaterThanOrEqual(1);
    expect(guest2Controls.length).toBeGreaterThanOrEqual(1);

    // Guest 1 sends a chat message -> both Host and Guest 2 receive it.
    guest1.sendControl({ t: 'chat', id: 'c1', text: 'hello group', ts: 123 });
    await settle();
    expect(hostControls.some((m) => m.t === 'chat' && m.text === 'hello group')).toBe(true);
    expect(guest2Controls.some((m) => m.t === 'chat' && m.text === 'hello group')).toBe(true);
  });

  it('routes targeted group frames and completions per recipient without leaking', async () => {
    const hostFrames: ArrayBuffer[] = [];
    const guest1Frames: ArrayBuffer[] = [];
    const guest2Frames: ArrayBuffer[] = [];
    const hostControls: ControlMessage[] = [];
    const guest1Controls: ControlMessage[] = [];
    const guest2Controls: ControlMessage[] = [];

    const host = new LocalDropSession({
      Peer: FakePeer,
      role: 'host',
      code: 'grp002',
      onControl: (m) => hostControls.push(m),
      onBinary: (b) => hostFrames.push(b),
    });
    const guest1 = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'grp002',
      onControl: (m) => guest1Controls.push(m),
      onBinary: (b) => guest1Frames.push(b),
    });
    const guest2 = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'grp002',
      onControl: (m) => guest2Controls.push(m),
      onBinary: (b) => guest2Frames.push(b),
    });

    host.start();
    guest1.start();
    await settle();
    guest2.start();
    await settle();
    host.allowGroup(true);
    await settle();

    host.sendControl(createHello('Host', 'web'));
    guest1.sendControl(createHello('Guest 1', 'web'));
    guest2.sendControl(createHello('Guest 2', 'android'));
    await settle();

    // Guest 1 sends targeted binary frame + complete ONLY to Guest 2.
    guest1.setFrameTarget(guest2.selfId);
    guest1.sendFrame(new Uint8Array([1, 2, 3]).buffer, guest2.selfId);
    guest1.sendControl({ t: 'complete', transferId: 'tx-1', targetPeerId: guest2.selfId });
    await settle();

    expect(guest2Frames).toHaveLength(1);
    expect(hostFrames).toHaveLength(0);
    expect(guest2Controls.some((m) => m.t === 'complete' && m.transferId === 'tx-1')).toBe(true);
    expect(hostControls.some((m) => m.t === 'complete' && m.transferId === 'tx-1')).toBe(false);

    // Guest 1 then switches target to Host and sends frame + complete ONLY to Host.
    guest1.setFrameTarget(host.selfId);
    guest1.sendFrame(new Uint8Array([4, 5, 6]).buffer, host.selfId);
    guest1.sendControl({ t: 'complete', transferId: 'tx-1', targetPeerId: host.selfId });
    await settle();

    expect(hostFrames).toHaveLength(1);
    expect(guest2Frames).toHaveLength(1);
    expect(guest1Frames).toHaveLength(0);
    expect(hostControls.some((m) => m.t === 'complete' && m.transferId === 'tx-1')).toBe(true);
  });

  it('does not leak targeted frames to other peers when target disconnects on host', async () => {
    const guest1Frames: ArrayBuffer[] = [];
    const host = new LocalDropSession({ Peer: FakePeer, role: 'host', code: 'grp003' });
    const guest1 = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'grp003',
      onBinary: (b) => guest1Frames.push(b),
    });
    const guest2 = new LocalDropSession({ Peer: FakePeer, role: 'guest', code: 'grp003' });

    host.start();
    guest1.start();
    await settle();
    guest2.start();
    await settle();
    host.allowGroup(true);
    await settle();

    guest1.sendControl(createHello('G1', 'web'));
    guest2.sendControl(createHello('G2', 'web'));
    await settle();

    const targetId = guest2.selfId;
    guest2.close();
    await settle();

    host.sendFrame(new Uint8Array([9, 8, 7]).buffer, targetId);
    await settle();

    expect(guest1Frames).toHaveLength(0);
  });

  it('preserves FIFO order when binary frames arrive as Blobs with varying decode times', async () => {
    const received: number[] = [];
    const host = new LocalDropSession({
      Peer: FakePeer,
      role: 'host',
      code: 'blob01',
      onBinary: (buf) => {
        received.push(new Uint8Array(buf)[0]!);
      },
    });
    const guest = new LocalDropSession({ Peer: FakePeer, role: 'guest', code: 'blob01' });
    host.start();
    guest.start();
    await settle();

    // Inject two Blobs on the host's connection where the first takes longer to decode.
    const hostPeer = FakePeer.registry.get('ld-blob01');
    expect(hostPeer).toBeDefined();
    // Emit two Blobs directly via a second connection-like test or FakeDataConnection:
    // Use real Blob instances with overridden arrayBuffer to simulate out-of-order resolution.
    const slowBlob = new Blob([new Uint8Array([1])]);
    slowBlob.arrayBuffer = () =>
      new Promise((resolve) => setTimeout(() => resolve(new Uint8Array([1]).buffer), 20));
    const fastBlob = new Blob([new Uint8Array([2])]);
    fastBlob.arrayBuffer = () => Promise.resolve(new Uint8Array([2]).buffer);

    const conns = (host as unknown as { connections: Set<FakeDataConnection> }).connections;
    const hostConn = [...conns][0]!;
    hostConn.emit('data', slowBlob);
    hostConn.emit('data', fastBlob);
    await settle(50);

    expect(received).toEqual([1, 2]);
  });

  it('provides actionable guidance for network, server-error, and socket-error peer errors', async () => {
    const messages: string[] = [];
    const session = new LocalDropSession({
      Peer: FakePeer,
      role: 'host',
      code: 'net001',
      onError: (err) => messages.push(err.message),
    });
    session.start();
    await settle();

    const peer = FakePeer.registry.get('ld-net001');
    peer?.emit('error', { type: 'network' });
    peer?.emit('error', { type: 'server-error' });
    peer?.emit('error', { type: 'socket-error' });

    expect(messages).toHaveLength(3);
    for (const msg of messages) {
      expect(msg).toMatch(/internet\/Wi-Fi|LAN server/i);
    }
    session.close();
  });

  it('propagates avatars from hello into group roster updates', async () => {
    const hostAvatar = 'data:image/webp;base64,UklGRg==';
    const guestAvatar = 'data:image/png;base64,AAAA';
    let hostRoster: Array<{ id: string; avatar?: string }> = [];
    let guestRoster: Array<{ id: string; avatar?: string }> = [];

    const host = new LocalDropSession({
      Peer: FakePeer,
      role: 'host',
      code: 'avt001',
      onRosterChange: (members) => {
        hostRoster = members;
      },
    });
    const guest = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'avt001',
      onRosterChange: (members) => {
        guestRoster = members;
      },
    });

    host.start();
    guest.start();
    await settle();

    host.sendControl(createHello('Host', 'web', undefined, hostAvatar));
    guest.sendControl(createHello('Guest', 'android', undefined, guestAvatar));
    await settle();

    expect(hostRoster).toEqual([
      {
        id: guest.selfId,
        name: 'Guest',
        platform: 'android',
        avatar: guestAvatar,
        avatarHash: hashAvatarDataUrl(guestAvatar),
      },
    ]);
    expect(guestRoster).toEqual([
      {
        id: host.selfId,
        name: 'Host',
        platform: 'web',
        avatar: hostAvatar,
        avatarHash: hashAvatarDataUrl(hostAvatar),
      },
    ]);

    // Live avatar update via re-sending hello while connected updates roster on both sides.
    const hostAvatar2 = 'data:image/png;base64,BBBB';
    const guestAvatar2 = 'data:image/png;base64,CCCC';
    host.sendControl(createHello('Host', 'web', undefined, hostAvatar2));
    guest.sendControl(createHello('Guest', 'android', undefined, guestAvatar2));
    await settle();

    expect(hostRoster).toEqual([
      {
        id: guest.selfId,
        name: 'Guest',
        platform: 'android',
        avatar: guestAvatar2,
        avatarHash: hashAvatarDataUrl(guestAvatar2),
      },
    ]);
    expect(guestRoster).toEqual([
      {
        id: host.selfId,
        name: 'Host',
        platform: 'web',
        avatar: hostAvatar2,
        avatarHash: hashAvatarDataUrl(hostAvatar2),
      },
    ]);

    host.close();
    guest.close();
  });

  it('stamps fromPeerId and relays typing and react messages without echoing back', async () => {
    const hostControls: ControlMessage[] = [];
    const guest1Controls: ControlMessage[] = [];
    const guest2Controls: ControlMessage[] = [];

    const host = new LocalDropSession({
      Peer: FakePeer,
      role: 'host',
      code: 'typ001',
      onControl: (m) => hostControls.push(m),
    });
    const guest1 = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'typ001',
      onControl: (m) => guest1Controls.push(m),
    });
    const guest2 = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'typ001',
      onControl: (m) => guest2Controls.push(m),
    });

    host.start();
    guest1.start();
    await settle();
    guest2.start();
    await settle();
    host.allowGroup(true);
    await settle();

    guest1.sendControl({ t: 'typing', active: true, fromName: 'G1' });
    guest1.sendControl({ t: 'react', targetId: 'msg-1', emoji: '🔥', fromName: 'G1' });
    await settle();

    expect(hostControls).toContainEqual({
      t: 'typing',
      active: true,
      fromName: 'G1',
      fromPeerId: guest1.selfId,
    });
    expect(guest2Controls).toContainEqual({
      t: 'typing',
      active: true,
      fromName: 'G1',
      fromPeerId: guest1.selfId,
    });
    expect(hostControls).toContainEqual({
      t: 'react',
      targetId: 'msg-1',
      emoji: '🔥',
      fromName: 'G1',
      fromPeerId: guest1.selfId,
    });
    expect(guest2Controls).toContainEqual({
      t: 'react',
      targetId: 'msg-1',
      emoji: '🔥',
      fromName: 'G1',
      fromPeerId: guest1.selfId,
    });
    expect(guest1Controls.some((m) => m.t === 'typing' || m.t === 'react')).toBe(false);

    host.close();
    guest1.close();
    guest2.close();
  });

  it('delivers full 3-peer group member roster with avatars on join and leave', async () => {
    const avatarH = 'data:image/png;base64,HHHH';
    const avatar1 = 'data:image/png;base64,1111';
    const avatar2 = 'data:image/png;base64,2222';
    let hostRoster: Array<{ id: string; name: string; avatar?: string }> = [];
    let g1Roster: Array<{ id: string; name: string; avatar?: string }> = [];
    let g2Roster: Array<{ id: string; name: string; avatar?: string }> = [];

    const host = new LocalDropSession({
      Peer: FakePeer,
      role: 'host',
      code: 'grp301',
      onRosterChange: (m) => {
        hostRoster = m;
      },
    });
    const guest1 = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'grp301',
      onRosterChange: (m) => {
        g1Roster = m;
      },
    });
    const guest2 = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'grp301',
      onRosterChange: (m) => {
        g2Roster = m;
      },
    });

    host.start();
    guest1.start();
    await settle();

    host.sendControl(createHello('Host', 'web', undefined, avatarH));
    guest1.sendControl(createHello('Guest 1', 'android', undefined, avatar1));
    await settle();

    guest2.start();
    await settle();
    host.allowGroup(true);
    await settle();

    // Immediately upon open (even before guest2 sends hello), guest2 has host + guest1 in its roster.
    expect(g2Roster.map((m) => m.name)).toEqual(['Host', 'Guest 1']);

    guest2.sendControl(createHello('Guest 2', 'ios', undefined, avatar2));
    await settle();

    expect(hostRoster).toHaveLength(2);
    expect(g1Roster.map((m) => ({ name: m.name, avatar: m.avatar }))).toEqual([
      { name: 'Host', avatar: avatarH },
      { name: 'Guest 2', avatar: avatar2 },
    ]);
    expect(g2Roster.map((m) => ({ name: m.name, avatar: m.avatar }))).toEqual([
      { name: 'Host', avatar: avatarH },
      { name: 'Guest 1', avatar: avatar1 },
    ]);

    // When guest1 leaves, host and guest2 immediately update their rosters.
    guest1.close();
    await settle();
    expect(hostRoster.map((m) => m.name)).toEqual(['Guest 2']);
    expect(g2Roster.map((m) => m.name)).toEqual(['Host']);

    host.close();
    guest2.close();
  });

  it('routes deferred accept via offerConnByTransferId fallback and queues outbound accept while reconnecting', async () => {
    const hostControls: ControlMessage[] = [];
    const host = new LocalDropSession({
      Peer: FakePeer,
      role: 'host',
      code: 'def001',
      onControl: (m) => hostControls.push(m),
    });
    const guest = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'def001',
    });

    host.start();
    guest.start();
    await settle();

    // Guest sends offer (with no hello/peerMeta yet, or even if peerMeta cleared).
    guest.sendControl({
      t: 'offer',
      v: 1,
      transferId: 'tx-deferred',
      files: [{ id: 0, name: 'a.txt', size: 10, mime: 'text/plain' }],
      totalBytes: 10,
      chunkSize: 1024,
    });
    await settle();

    // Host sends targeted accept using guest's selfId (not in peerMeta yet, routed via offerConnByTransferId / sole conn).
    const guestControls: ControlMessage[] = [];
    (guest as unknown as { options: { onControl?: (m: ControlMessage) => void } }).options.onControl =
      (m) => guestControls.push(m);
    host.sendControl({
      t: 'accept',
      transferId: 'tx-deferred',
      targetPeerId: guest.selfId,
    });
    await settle();
    expect(guestControls.some((m) => m.t === 'accept' && m.transferId === 'tx-deferred')).toBe(true);

    // Simulate guest connection dropping into 'reconnecting' state, then calling sendControl(accept) while reconnecting.
    (guest as unknown as { peer: { open: boolean } }).peer.open = true;
    const guestConns = (guest as unknown as { connections: Set<FakeDataConnection> }).connections;
    const gConn = [...guestConns][0]!;
    gConn.close();
    expect(guest.status).toBe('reconnecting');

    guest.sendControl({
      t: 'accept',
      transferId: 'tx-queued',
      targetPeerId: host.selfId,
    });
    // Wait for reconnect (1000ms) + settle.
    await settle(1150);

    expect(hostControls.some((m) => m.t === 'accept' && m.transferId === 'tx-queued')).toBe(true);

    host.close();
    guest.close();
  });

  it('replies pong to ping and closes stale connections after PONG_STALE_MS', async () => {
    const host = new LocalDropSession({ Peer: FakePeer, role: 'host', code: 'png001' });
    const guest = new LocalDropSession({ Peer: FakePeer, role: 'guest', code: 'png001' });
    host.start();
    guest.start();
    await settle();

    const hostConns = (host as unknown as { connections: Set<FakeDataConnection> }).connections;
    const hConn = [...hostConns][0]!;
    let pongReceived = false;
    const origSend = hConn.send.bind(hConn);
    hConn.send = (data) => {
      if (typeof data === 'string' && data.includes('"pong":true')) {
        pongReceived = true;
      }
      origSend(data);
    };

    // Guest sends ping -> host replies pong.
    const guestConns = (guest as unknown as { connections: Set<FakeDataConnection> }).connections;
    const gConn = [...guestConns][0]!;
    gConn.send(JSON.stringify({ t: 'ping', ts: 12345 }));
    await settle();
    expect(pongReceived).toBe(true);

    // Force host's lastSeenAt for hConn to be > PONG_STALE_MS ago and verify keepalive closes it.
    vi.useFakeTimers();
    try {
      const lastSeenAt = (host as unknown as { lastSeenAt: Map<FakeDataConnection, number> }).lastSeenAt;
      lastSeenAt.set(hConn, Date.now() - PONG_STALE_MS - 1000);
      (host as unknown as { stopKeepAlive: () => void }).stopKeepAlive();
      (host as unknown as { startKeepAlive: () => void }).startKeepAlive();
      await vi.advanceTimersByTimeAsync(KEEPALIVE_INTERVAL_MS + 10);
      expect(host.peerCount).toBe(0);
    } finally {
      vi.useRealTimers();
    }
    host.close();
    guest.close();
  });

  it('chunks large avatars (>220 KB) via lazy avatar-get pull in hello/roster and omits >16 KB inline fromAvatar on offer', async () => {
    const bigAvatar = `data:image/jpeg;base64,${'X'.repeat(220_000)}`;
    let hostRoster: Array<{ id: string; name: string; avatar?: string }> = [];
    let guestRoster: Array<{ id: string; name: string; avatar?: string }> = [];
    const hostControls: ControlMessage[] = [];

    const host = new LocalDropSession({
      Peer: FakePeer,
      role: 'host',
      code: 'chk001',
      onRosterChange: (m) => {
        hostRoster = m;
      },
      onControl: (m) => hostControls.push(m),
    });
    const guest = new LocalDropSession({
      Peer: FakePeer,
      role: 'guest',
      code: 'chk001',
      onRosterChange: (m) => {
        guestRoster = m;
      },
    });

    host.start();
    guest.start();
    await settle();

    host.sendControl(createHello('Host', 'web', undefined, bigAvatar));
    guest.sendControl(createHello('Guest', 'android', undefined, bigAvatar));
    await settle(30);

    expect(hostRoster[0]?.avatar).toBe(bigAvatar);
    expect(guestRoster[0]?.avatar).toBe(bigAvatar);

    // Sending an offer with >16 KB fromAvatar should strip inline fromAvatar to keep offer tiny.
    guest.sendControl({
      t: 'offer',
      v: 1,
      transferId: 'tx-big-av',
      files: [{ id: 0, name: 'pic.jpg', size: 100, mime: 'image/jpeg' }],
      totalBytes: 100,
      chunkSize: 1024,
      fromAvatar: bigAvatar,
    });
    await settle();

    const receivedOffer = hostControls.find((m) => m.t === 'offer' && m.transferId === 'tx-big-av');
    expect(receivedOffer).toBeDefined();
    if (receivedOffer?.t === 'offer') {
      expect(receivedOffer.fromAvatar).toBeUndefined();
    }

    host.close();
    guest.close();
  });

  it('skips network avatar-get on PeerResourceStore cache hit in LocalDropSession and refreshes on avatar change', async () => {
    const bigAvatar1 = `data:image/jpeg;base64,${'Y'.repeat(40_000)}`;
    const bigAvatar2 = `data:image/jpeg;base64,${'Z'.repeat(40_000)}`;
    const hash1 = hashAvatarDataUrl(bigAvatar1)!;
    const hash2 = hashAvatarDataUrl(bigAvatar2)!;

    const avatars = new Map<string, string>([[hash1, bigAvatar1]]);
    const knownPeers = new Map<string, KnownPeerRecord>();
    const storeHost: PeerResourceStore = {
      hasAvatarHash: (h) => avatars.has(h),
      loadAvatar: async (h) => avatars.get(h),
      saveAvatar: (h, dataUrl) => {
        avatars.set(h, dataUrl);
      },
      upsertPeer: (p) => {
        knownPeers.set(p.peerSig, p);
      },
    };

    let avatarGetCount = 0;
    const origSend = FakeDataConnection.prototype.send;
    FakeDataConnection.prototype.send = function (data: string | ArrayBuffer) {
      if (typeof data === 'string' && data.includes('"avatar-get"')) {
        avatarGetCount += 1;
      }
      return origSend.call(this, data);
    };

    try {
      let hostRoster: GroupMember[] = [];
      const host = new LocalDropSession({
        Peer: FakePeer,
        role: 'host',
        code: 'res001',
        peerSig: 'sig-host',
        resourceStore: storeHost,
        onRosterChange: (m) => {
          hostRoster = m;
        },
      });
      const guest = new LocalDropSession({
        Peer: FakePeer,
        role: 'guest',
        code: 'res001',
        peerSig: 'sig-guest',
      });

      host.start();
      guest.start();
      await settle();

      guest.sendControl(
        createHello('Guest', 'android', undefined, bigAvatar1, {
          peerSig: 'sig-guest',
          avatarCrop: { x: 0.05, y: -0.05, scale: 1.8 },
        }),
      );
      await settle(40);

      expect(avatarGetCount).toBe(0);
      expect(hostRoster[0]?.avatar).toBe(bigAvatar1);
      expect(hostRoster[0]?.avatarCrop).toEqual({ x: 0.05, y: -0.05, scale: 1.8 });
      expect(knownPeers.get('sig-guest')?.avatarHash).toBe(hash1);

      // Guest changes avatar to bigAvatar2 -> pulls over network and persists hash2.
      guest.sendControl(createHello('Guest', 'android', undefined, bigAvatar2, { peerSig: 'sig-guest' }));
      await settle(40);

      expect(avatarGetCount).toBeGreaterThan(0);
      expect(hostRoster[0]?.avatar).toBe(bigAvatar2);
      expect(avatars.get(hash2)).toBe(bigAvatar2);
      expect(knownPeers.get('sig-guest')?.avatarHash).toBe(hash2);

      host.close();
      guest.close();
    } finally {
      FakeDataConnection.prototype.send = origSend;
    }
  });
});
