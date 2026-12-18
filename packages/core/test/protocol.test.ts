import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHUNK_SIZE,
  MAX_AVATAR_BYTES,
  MAX_AVATAR_LENGTH,
  PROTOCOL_VERSION,
  decodeFrame,
  encodeControl,
  encodeFrame,
  hashAvatarDataUrl,
  parseAvatarCrop,
  parseControl,
  type ControlMessage,
  type FileMeta,
} from '../src/index';
import { AvatarLruCache } from '../src/avatar-cache';

const files: FileMeta[] = [
  { id: 0, name: 'photo.jpg', size: 1024, mime: 'image/jpeg' },
  { id: 1, name: 'notes.txt', size: 0, mime: 'text/plain' },
];

const messages: ControlMessage[] = [
  { t: 'hello', v: PROTOCOL_VERSION, name: 'Pixel', platform: 'android' },
  {
    t: 'offer',
    v: PROTOCOL_VERSION,
    transferId: 'aaaa1111',
    files,
    totalBytes: 1024,
    chunkSize: DEFAULT_CHUNK_SIZE,
  },
  { t: 'accept', transferId: 'aaaa1111' },
  { t: 'reject', transferId: 'aaaa1111', reason: 'not now' },
  { t: 'progress', transferId: 'aaaa1111', fileId: 0, received: 512 },
  { t: 'complete', transferId: 'aaaa1111' },
  { t: 'cancel', transferId: 'aaaa1111', reason: 'changed my mind' },
  { t: 'ping', ts: 1_700_000_000_000 },
  { t: 'request-drop', fromName: 'Alex Laptop', note: 'Send the photos?' },
  { t: 'chat', id: 'msg1', text: 'https://localdrop-web.vercel.app', ts: 1_700_000_000_123 },
  { t: 'typing', active: true, fromName: 'Alex Laptop' },
  { t: 'react', targetId: 'msg1', emoji: '👍', fromName: 'Pixel' },
  { t: 'avatar-get', peerId: 'peer-1', hash: '0123456789abcdef' },
  { t: 'avatar-chunk', peerId: 'peer-1', hash: '0123456789abcdef', total: 2, index: 0, chunk: 'abc' },
];

describe('control messages', () => {
  it('round-trips every message type', () => {
    for (const message of messages) {
      const decoded = parseControl(encodeControl(message));
      expect(decoded).toEqual(message);
    }
  });

  it('rejects garbage instead of throwing', () => {
    expect(parseControl('not json')).toBeNull();
    expect(parseControl('[]')).toBeNull();
    expect(parseControl('null')).toBeNull();
    expect(parseControl('{}')).toBeNull();
    expect(parseControl('{"t":"nope"}')).toBeNull();
    expect(parseControl('{"t":"ping"}')).toBeNull();
  });

  it('rejects offers with invalid file entries', () => {
    const base = {
      t: 'offer',
      transferId: 'x',
      files: [{ id: 0, name: 'a', size: 1, mime: 'text/plain' }],
      totalBytes: 1,
      chunkSize: 1024,
    };
    expect(parseControl(JSON.stringify({ ...base, files: [] }))).toBeNull();
    expect(parseControl(JSON.stringify({ ...base, chunkSize: 10 }))).toBeNull();
    expect(
      parseControl(JSON.stringify({ ...base, files: [{ id: 0, name: '', size: 1, mime: 'x' }] })),
    ).toBeNull();
    expect(
      parseControl(JSON.stringify({ ...base, files: [{ id: 0, name: 'a', size: -1, mime: 'x' }] })),
    ).toBeNull();
    expect(parseControl(JSON.stringify({ ...base, totalBytes: -5 }))).toBeNull();
    expect(parseControl('{"t":"progress","transferId":"x","fileId":0,"received":-1}')).toBeNull();
  });

  it('coerces unknown platforms to unknown', () => {
    const decoded = parseControl('{"t":"hello","v":1,"name":"x","platform":"toaster"}');
    expect(decoded).toEqual({ t: 'hello', v: 1, name: 'x', platform: 'unknown' });
  });

  it('drops unknown optional fields', () => {
    const decoded = parseControl('{"t":"cancel","transferId":"abc","reason":"x","evil":true}');
    expect(decoded).toEqual({ t: 'cancel', transferId: 'abc', reason: 'x' });
  });

  it('validates and round-trips avatar fields on hello, chat, and roster', () => {
    const validAvatar = 'data:image/png;base64,iVBORw0KGgo=';
    const hello = parseControl(
      JSON.stringify({ t: 'hello', v: 1, name: 'Ada', platform: 'web', avatar: validAvatar }),
    );
    expect(hello).toEqual({ t: 'hello', v: 1, name: 'Ada', platform: 'web', avatar: validAvatar });

    const invalidHello = parseControl(
      JSON.stringify({ t: 'hello', v: 1, name: 'Ada', platform: 'web', avatar: 'https://evil.test/x.png' }),
    );
    expect(invalidHello).toEqual({ t: 'hello', v: 1, name: 'Ada', platform: 'web' });

    expect(MAX_AVATAR_BYTES).toBe(5 * 1024 * 1024);
    expect(MAX_AVATAR_LENGTH).toBe(7_100_000);

    const largeValidAvatar = `data:image/jpeg;base64,${'a'.repeat(250_000)}`;
    const largeHello = parseControl(
      JSON.stringify({ t: 'hello', v: 1, name: 'Ada', platform: 'web', avatar: largeValidAvatar }),
    );
    expect(largeHello).toEqual({
      t: 'hello',
      v: 1,
      name: 'Ada',
      platform: 'web',
      avatar: largeValidAvatar,
    });

    const oversizedAvatar = `data:image/png;base64,${'a'.repeat(MAX_AVATAR_LENGTH)}`;
    const chat = parseControl(
      JSON.stringify({ t: 'chat', id: 'c1', text: 'hi', ts: 1, fromAvatar: validAvatar }),
    );
    expect(chat).toEqual({ t: 'chat', id: 'c1', text: 'hi', ts: 1, fromAvatar: validAvatar });

    const reqDrop = parseControl(
      JSON.stringify({ t: 'request-drop', fromName: 'Ada', fromAvatar: validAvatar }),
    );
    expect(reqDrop).toEqual({ t: 'request-drop', fromName: 'Ada', fromAvatar: validAvatar });

    const offer = parseControl(
      JSON.stringify({
        t: 'offer',
        v: 1,
        transferId: 'tx1',
        files: [{ id: 0, name: 'a.txt', size: 1, mime: 'text/plain' }],
        totalBytes: 1,
        chunkSize: 1024,
        fromAvatar: validAvatar,
      }),
    );
    expect(offer).toEqual({
      t: 'offer',
      v: 1,
      transferId: 'tx1',
      files: [{ id: 0, name: 'a.txt', size: 1, mime: 'text/plain' }],
      totalBytes: 1,
      chunkSize: 1024,
      fromAvatar: validAvatar,
    });

    const roster = parseControl(
      JSON.stringify({
        t: 'roster',
        peers: [
          { id: 'p1', name: 'A', platform: 'web', avatar: validAvatar },
          { id: 'p2', name: 'B', platform: 'ios', avatar: oversizedAvatar },
        ],
      }),
    );
    expect(roster).toEqual({
      t: 'roster',
      peers: [
        { id: 'p1', name: 'A', platform: 'web', avatar: validAvatar },
        { id: 'p2', name: 'B', platform: 'ios' },
      ],
    });
  });

  it('validates typing and react control messages', () => {
    expect(parseControl('{"t":"typing","active":"yes"}')).toBeNull();
    expect(parseControl('{"t":"react","targetId":"","emoji":"👍"}')).toBeNull();
    expect(parseControl('{"t":"react","targetId":"m1","emoji":""}')).toBeNull();
    expect(parseControl('{"t":"react","targetId":"m1","emoji":"   "}')).toBeNull();
    expect(parseControl(`{"t":"react","targetId":"m1","emoji":"${'a'.repeat(17)}"}`)).toBeNull();
    expect(parseControl('{"t":"react","targetId":"m1","emoji":"❤️","fromName":"Ada"}')).toEqual({
      t: 'react',
      targetId: 'm1',
      emoji: '❤️',
      fromName: 'Ada',
    });
  });

  it('hashes valid avatar data URLs deterministically and evicts LRU entries', () => {
    const a1 = `data:image/jpeg;base64,${'A'.repeat(250_000)}`;
    const a2 = `data:image/jpeg;base64,${'B'.repeat(250_000)}`;
    const h1 = hashAvatarDataUrl(a1);
    const h2 = hashAvatarDataUrl(a2);
    expect(h1).toMatch(/^[0-9a-f]{16}$/);
    expect(h1).toBe(hashAvatarDataUrl(a1));
    expect(h1).not.toBe(h2);
    expect(hashAvatarDataUrl('https://evil.test/x.png')).toBeUndefined();
    expect(hashAvatarDataUrl(`data:image/png;base64,${'a'.repeat(MAX_AVATAR_LENGTH)}`)).toBeUndefined();

    const cache = new AvatarLruCache(2);
    cache.set('k1', 'v1');
    cache.set('k2', 'v2');
    expect(cache.get('k1')).toBe('v1'); // k1 refreshed, k2 is now oldest
    cache.set('k3', 'v3'); // evicts k2
    expect(cache.has('k2')).toBe(false);
    expect(cache.get('k1')).toBe('v1');
    expect(cache.get('k3')).toBe('v3');
  });

  it('validates parseAvatarCrop bounds and round-trips peerSig + avatarCrop', () => {
    expect(parseAvatarCrop({ x: -0.5, y: 0.5, scale: 1, ar: 1.5 })).toEqual({
      x: -0.5,
      y: 0.5,
      scale: 1,
      ar: 1.5,
    });
    expect(parseAvatarCrop({ x: 0.6, y: 0, scale: 1 })).toBeUndefined();
    expect(parseAvatarCrop({ x: 0, y: -0.6, scale: 1 })).toBeUndefined();
    expect(parseAvatarCrop({ x: 0, y: 0, scale: 0.9 })).toBeUndefined();
    expect(parseAvatarCrop({ x: 0, y: 0, scale: 4.1 })).toBeUndefined();
    expect(parseAvatarCrop({ x: 0, y: 0, scale: 2, ar: 0.05 })).toBeUndefined();

    const crop = { x: 0.12, y: -0.08, scale: 2.25, ar: 1.33 };
    const hello = parseControl(
      JSON.stringify({ t: 'hello', v: 1, name: 'Ada', platform: 'ios', peerSig: 'sig-abc', avatarCrop: crop }),
    );
    expect(hello).toEqual({
      t: 'hello',
      v: 1,
      name: 'Ada',
      platform: 'ios',
      peerSig: 'sig-abc',
      avatarCrop: crop,
    });
  });
});

describe('binary frames', () => {
  it('round-trips file id, chunk index and payload', () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5]);
    const frame = encodeFrame(7, 1234, payload);
    expect(frame.byteLength).toBe(6 + payload.byteLength);

    const decoded = decodeFrame(frame);
    expect(decoded).not.toBeNull();
    expect(decoded?.fileId).toBe(7);
    expect(decoded?.chunkIndex).toBe(1234);
    expect([...(decoded?.payload ?? [])]).toEqual([1, 2, 3, 4, 5]);
  });

  it('handles the maximum header values and empty payloads', () => {
    const frame = encodeFrame(65_535, 4_294_967_295, new ArrayBuffer(0));
    const decoded = decodeFrame(frame);
    expect(decoded?.fileId).toBe(65_535);
    expect(decoded?.chunkIndex).toBe(4_294_967_295);
    expect(decoded?.payload.byteLength).toBe(0);
  });

  it('rejects truncated frames', () => {
    expect(decodeFrame(new ArrayBuffer(0))).toBeNull();
    expect(decodeFrame(new ArrayBuffer(5))).toBeNull();
  });
});
