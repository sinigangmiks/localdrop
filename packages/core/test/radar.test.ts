import { describe, expect, it } from 'vitest';
import {
  RadarClient,
  hashAvatarDataUrl,
  type KnownPeerRecord,
  type PeerConstructor,
  type PeerDataConnectionLike,
  type PeerLike,
  type PeerResourceStore,
  type RadarDropRequest,
  type RadarPeer,
} from '../src/index';

class FakeConn implements PeerDataConnectionLike {
  private listeners = new Map<string, Array<(arg?: unknown) => void>>();
  remote?: FakeConn;
  closed = false;
  on(event: string, listener: (arg?: unknown) => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }
  emit(event: string, arg?: unknown): void {
    for (const fn of this.listeners.get(event) ?? []) fn(arg);
  }
  send(data: string | ArrayBuffer): void {
    if (this.closed || !this.remote) return;
    queueMicrotask(() => this.remote?.emit('data', data));
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    queueMicrotask(() => {
      this.emit('close');
      this.remote?.emit('close');
    });
  }
}

class FakeRadarPeer implements PeerLike {
  static hosts = new Map<string, FakeRadarPeer>();
  private listeners = new Map<string, Array<(arg?: unknown) => void>>();
  constructor(private readonly id?: string) {
    queueMicrotask(() => {
      if (this.id && FakeRadarPeer.hosts.has(this.id)) {
        this.emit('error', { type: 'unavailable-id' });
        return;
      }
      if (this.id) FakeRadarPeer.hosts.set(this.id, this);
      this.emit('open', this.id ?? 'anon');
    });
  }
  on(event: string, listener: (arg?: unknown) => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }
  emit(event: string, arg?: unknown): void {
    for (const fn of this.listeners.get(event) ?? []) fn(arg);
  }
  connect(targetId: string): PeerDataConnectionLike {
    const local = new FakeConn();
    const host = FakeRadarPeer.hosts.get(targetId);
    if (!host) {
      queueMicrotask(() => this.emit('error', { type: 'peer-unavailable' }));
      return local;
    }
    const remote = new FakeConn();
    local.remote = remote;
    remote.remote = local;
    queueMicrotask(() => {
      host.emit('connection', remote);
      local.emit('open');
      remote.emit('open');
    });
    return local;
  }
  destroy(): void {
    if (this.id) FakeRadarPeer.hosts.delete(this.id);
  }
}

const Peer = FakeRadarPeer as unknown as PeerConstructor;
const settle = (ms = 25) => new Promise((r) => setTimeout(r, ms));

describe('RadarClient', () => {
  it('elects a lobby host, discovers peers across devices, and delivers drop requests', async () => {
    FakeRadarPeer.hosts.clear();
    let peersA: RadarPeer[] = [];
    let peersB: RadarPeer[] = [];
    const reqsA: RadarDropRequest[] = [];

    const a = new RadarClient({
      Peer,
      selfId: 'dev-a',
      name: 'Phone A',
      platform: 'android',
      onPeers: (p) => {
        peersA = p;
      },
      onRequest: (r) => {
        reqsA.push(r);
      },
    });
    const b = new RadarClient({
      Peer,
      selfId: 'dev-b',
      name: 'Laptop B',
      platform: 'web',
      onPeers: (p) => {
        peersB = p;
      },
    });

    a.start();
    await settle();
    b.start();
    await settle();

    expect(peersA.map((p) => p.name)).toEqual(['Laptop B']);
    expect(peersB.map((p) => p.name)).toEqual(['Phone A']);

    b.requestDrop('dev-a', 'abc123');
    await settle();

    expect(reqsA).toHaveLength(1);
    expect(reqsA[0]?.fromName).toBe('Laptop B');
    expect(reqsA[0]?.code).toBe('abc123');

    a.stop();
    b.stop();
  });

  it('deduplicates peers reconnecting with the same selfId and hands off host role when host leaves', async () => {
    FakeRadarPeer.hosts.clear();
    let peersA: RadarPeer[] = [];
    let peersB: RadarPeer[] = [];

    const a = new RadarClient({
      Peer,
      selfId: 'dev-a',
      name: 'Phone A',
      platform: 'android',
      onPeers: (p) => {
        peersA = p;
      },
    });
    const b1 = new RadarClient({
      Peer,
      selfId: 'dev-b',
      name: 'Laptop B',
      platform: 'web',
      onPeers: (p) => {
        peersB = p;
      },
    });

    a.start();
    await settle();
    b1.start();
    await settle();

    // A second connection with the same selfId ('dev-b') should replace the first without duplicates.
    const b2 = new RadarClient({
      Peer,
      selfId: 'dev-b',
      name: 'Laptop B Reconnected',
      platform: 'web',
      onPeers: (p) => {
        peersB = p;
      },
    });
    b2.start();
    await settle();

    expect(peersA).toHaveLength(1);
    expect(peersA[0]?.name).toBe('Laptop B Reconnected');

    // Host A leaves -> B2 should re-elect itself as host and come back online.
    let statusB2 = '';
    const b3 = new RadarClient({
      Peer,
      selfId: 'dev-c',
      name: 'Tablet C',
      platform: 'ios',
      onStatus: (s) => {
        statusB2 = s;
      },
    });
    b1.stop();
    a.stop();
    await settle(400);
    b3.start();
    await settle(100);

    expect(statusB2).toBe('online');
    expect(peersB.some((p) => p.id === 'dev-c')).toBe(true);

    b2.stop();
    b3.stop();
  });

  it('propagates and updates peer avatars across radar host and guests', async () => {
    FakeRadarPeer.hosts.clear();
    const avatarA = 'data:image/png;base64,AAA=';
    const avatarB1 = 'data:image/jpeg;base64,BBB=';
    const avatarB2 = 'data:image/webp;base64,CCC=';
    let peersA: RadarPeer[] = [];
    let peersB: RadarPeer[] = [];

    let reqsA: RadarDropRequest[] = [];

    const a = new RadarClient({
      Peer,
      selfId: 'dev-a',
      name: 'Phone A',
      platform: 'android',
      avatar: avatarA,
      onPeers: (p) => {
        peersA = p;
      },
      onRequest: (r) => {
        reqsA.push(r);
      },
    });
    const b = new RadarClient({
      Peer,
      selfId: 'dev-b',
      name: 'Laptop B',
      platform: 'web',
      avatar: avatarB1,
      onPeers: (p) => {
        peersB = p;
      },
    });

    a.start();
    await settle();
    b.start();
    await settle();

    expect(peersA[0]?.avatar).toBe(avatarB1);
    expect(peersB[0]?.avatar).toBe(avatarA);

    b.updateAvatar(avatarB2);
    await settle();
    expect(peersA[0]?.avatar).toBe(avatarB2);

    // Updating name or room must preserve avatar.
    b.updateName('Laptop B2');
    b.updateRoom({ code: 'abc123', memberCount: 1, isGroup: false });
    await settle();
    expect(peersA[0]?.name).toBe('Laptop B2');
    expect(peersA[0]?.avatar).toBe(avatarB2);
    expect(peersA[0]?.room?.code).toBe('abc123');

    b.requestDrop('dev-a', 'abc123');
    await settle();
    expect(reqsA[0]?.fromAvatar).toBe(avatarB2);

    a.stop();
    b.stop();
  });

  it('delivers large chunked avatars (>220 KB) via lazy avatarHash pull, supports refresh(), and deduplicates rapid requests', async () => {
    FakeRadarPeer.hosts.clear();
    const bigAvatarA = `data:image/jpeg;base64,${'A'.repeat(220_000)}`;
    const bigAvatarB = `data:image/png;base64,${'B'.repeat(220_000)}`;
    let peersA: RadarPeer[] = [];
    let peersB: RadarPeer[] = [];
    const reqsA: RadarDropRequest[] = [];

    const a = new RadarClient({
      Peer,
      selfId: 'dev-a',
      name: 'Phone A',
      platform: 'android',
      avatar: bigAvatarA,
      onPeers: (p) => {
        peersA = p;
      },
      onRequest: (r) => {
        reqsA.push(r);
      },
    });
    const b = new RadarClient({
      Peer,
      selfId: 'dev-b',
      name: 'Laptop B',
      platform: 'web',
      avatar: bigAvatarB,
      onPeers: (p) => {
        peersB = p;
      },
    });

    a.start();
    await settle();
    b.start();
    await settle(40);

    expect(peersA[0]?.avatar).toBe(bigAvatarB);
    expect(peersB[0]?.avatar).toBe(bigAvatarA);

    // Refresh should re-sync cleanly without dropping chunked avatars.
    b.refresh();
    a.refresh();
    await settle(40);
    expect(peersA[0]?.avatar).toBe(bigAvatarB);
    expect(peersB[0]?.avatar).toBe(bigAvatarA);

    // Rapid duplicate drop requests with same (fromId + code) are deduplicated.
    b.requestDrop('dev-a', 'xyz789');
    b.requestDrop('dev-a', 'xyz789');
    await settle();
    expect(reqsA).toHaveLength(1);
    expect(reqsA[0]?.fromAvatar).toBe(bigAvatarB);

    a.stop();
    b.stop();
  });

  it('skips network radar-avatar-get on PeerResourceStore cache hit and refreshes when peer updates avatar', async () => {
    FakeRadarPeer.hosts.clear();
    const bigAvatar1 = `data:image/jpeg;base64,${'A'.repeat(40_000)}`;
    const bigAvatar2 = `data:image/jpeg;base64,${'B'.repeat(40_000)}`;
    const hash1 = hashAvatarDataUrl(bigAvatar1)!;
    const hash2 = hashAvatarDataUrl(bigAvatar2)!;

    const avatars = new Map<string, string>([[hash1, bigAvatar1]]);
    const knownPeers = new Map<string, KnownPeerRecord>();
    const storeA: PeerResourceStore = {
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
    const origSend = FakeConn.prototype.send;
    FakeConn.prototype.send = function (data: string | ArrayBuffer) {
      if (typeof data === 'string' && data.includes('"radar-avatar-get"')) {
        avatarGetCount += 1;
      }
      return origSend.call(this, data);
    };

    try {
      let peersA: RadarPeer[] = [];
      const a = new RadarClient({
        Peer,
        selfId: 'dev-a',
        peerSig: 'sig-a',
        name: 'Phone A',
        platform: 'android',
        resourceStore: storeA,
        onPeers: (p) => {
          peersA = p;
        },
      });
      const b = new RadarClient({
        Peer,
        selfId: 'dev-b',
        peerSig: 'sig-b',
        name: 'Laptop B',
        platform: 'web',
        avatar: bigAvatar1,
        avatarCrop: { x: 0.1, y: -0.1, scale: 1.5 },
      });

      a.start();
      await settle();
      b.start();
      await settle(40);

      // Cache hit on hash1: zero network radar-avatar-get requests!
      expect(avatarGetCount).toBe(0);
      expect(peersA[0]?.avatar).toBe(bigAvatar1);
      expect(peersA[0]?.avatarCrop).toEqual({ x: 0.1, y: -0.1, scale: 1.5 });
      expect(knownPeers.get('sig-b')?.avatarHash).toBe(hash1);

      // Peer B updates avatar to bigAvatar2 (cache miss) -> pulls over network and saves to storeA.
      b.updateAvatar(bigAvatar2, { x: -0.2, y: 0.2, scale: 2 });
      await settle(40);
      expect(avatarGetCount).toBeGreaterThan(0);
      expect(peersA[0]?.avatar).toBe(bigAvatar2);
      expect(avatars.get(hash2)).toBe(bigAvatar2);
      expect(knownPeers.get('sig-b')?.avatarHash).toBe(hash2);

      a.stop();
      b.stop();
    } finally {
      FakeConn.prototype.send = origSend;
    }
  });
});
