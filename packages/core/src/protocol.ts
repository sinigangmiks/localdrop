import { FRAME_HEADER_BYTES, MIN_CHUNK_SIZE, PROTOCOL_VERSION } from './constants';

export type Platform = 'web' | 'android' | 'ios' | 'unknown';

const PLATFORMS: readonly Platform[] = ['web', 'android', 'ios', 'unknown'];

export interface AvatarCrop {
  x: number;
  y: number;
  scale: number;
  ar?: number;
}

export interface FileMeta {
  /** Stable per-transfer id, also used as the 2-byte frame header field. */
  id: number;
  name: string;
  size: number;
  mime: string;
}

export interface HelloMessage {
  t: 'hello';
  v: number;
  name: string;
  platform: Platform;
  peerId?: string;
  peerSig?: string;
  avatar?: string;
  avatarHash?: string;
  avatarCrop?: AvatarCrop;
}

export interface OfferMessage {
  t: 'offer';
  v: number;
  transferId: string;
  files: FileMeta[];
  totalBytes: number;
  chunkSize: number;
  targetPeerId?: string;
  fromPeerId?: string;
  fromPeerSig?: string;
  fromAvatar?: string;
  fromAvatarCrop?: AvatarCrop;
}

export interface AcceptMessage {
  t: 'accept';
  transferId: string;
  fromPeerId?: string;
  targetPeerId?: string;
}

export interface RejectMessage {
  t: 'reject';
  transferId: string;
  reason?: string;
  fromPeerId?: string;
  targetPeerId?: string;
}

export interface ProgressMessage {
  t: 'progress';
  transferId: string;
  fileId: number;
  received: number;
}

export interface CompleteMessage {
  t: 'complete';
  transferId: string;
  fromPeerId?: string;
  targetPeerId?: string;
}

export interface CancelMessage {
  t: 'cancel';
  transferId: string;
  reason?: string;
  fromPeerId?: string;
  targetPeerId?: string;
}

export interface RouteMessage {
  t: 'route';
  targetPeerId?: string;
}

export interface PingMessage {
  t: 'ping';
  ts: number;
  pong?: boolean;
}

export interface AvatarGetMessage {
  t: 'avatar-get';
  peerId: string;
  hash: string;
}

export interface AvatarChunkMessage {
  t: 'avatar-chunk';
  peerId: string;
  hash?: string;
  total: number;
  index: number;
  chunk: string;
}

export interface RequestDropMessage {
  t: 'request-drop';
  fromName: string;
  note?: string;
  fromPeerSig?: string;
  fromAvatar?: string;
  fromAvatarCrop?: AvatarCrop;
}

export interface ChatMessage {
  t: 'chat';
  id: string;
  text: string;
  ts: number;
  fromName?: string;
  fromPeerId?: string;
  fromPeerSig?: string;
  fromAvatar?: string;
  fromAvatarCrop?: AvatarCrop;
}

export interface GroupMember {
  id: string;
  name: string;
  platform: Platform;
  peerSig?: string;
  avatar?: string;
  avatarHash?: string;
  avatarCrop?: AvatarCrop;
}

export interface RosterMessage {
  t: 'roster';
  peers: GroupMember[];
}

export interface TypingMessage {
  t: 'typing';
  active: boolean;
  fromName?: string;
  fromPeerId?: string;
}

export interface ReactMessage {
  t: 'react';
  targetId: string;
  emoji: string;
  fromName?: string;
  fromPeerId?: string;
}

export type ControlMessage =
  | HelloMessage
  | OfferMessage
  | AcceptMessage
  | RejectMessage
  | ProgressMessage
  | CompleteMessage
  | CancelMessage
  | PingMessage
  | RequestDropMessage
  | ChatMessage
  | RosterMessage
  | TypingMessage
  | ReactMessage
  | AvatarGetMessage
  | AvatarChunkMessage
  | RouteMessage;

export function encodeControl(message: ControlMessage): string {
  return JSON.stringify(message);
}

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_AVATAR_LENGTH = 7_100_000;
export const MAX_INLINE_AVATAR_LENGTH = 16_000;
export const MAX_AVATAR_CHUNKS = 520;

export function parseAvatar(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (!value.startsWith('data:image/') || value.length > MAX_AVATAR_LENGTH) return undefined;
  return value;
}

export function hashAvatarDataUrl(dataUrl?: string): string | undefined {
  const valid = parseAvatar(dataUrl);
  if (!valid) return undefined;
  const len = valid.length;
  const step = Math.max(1, Math.floor(len / 4096));
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  h1 ^= len & 0xffff;
  h1 = Math.imul(h1, 0x01000193);
  h2 ^= (len >>> 16) & 0xffff;
  h2 = Math.imul(h2, 0x01000193);

  const headEnd = Math.min(len, 64);
  for (let i = 0; i < headEnd; i += 1) {
    const c = valid.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  const tailStart = Math.max(headEnd, len - 64);
  for (let i = tailStart; i < len; i += 1) {
    const c = valid.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  for (let i = 0; i < len; i += step) {
    const c = valid.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ ((c << 3) ^ i), 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function compactAvatarForControl(avatar?: string): string | undefined {
  const valid = parseAvatar(avatar);
  if (!valid || valid.length > MAX_INLINE_AVATAR_LENGTH) return undefined;
  return valid;
}

export function parseAvatarCrop(value: unknown): AvatarCrop | undefined {
  if (!isRecord(value)) return undefined;
  const { x, y, scale, ar } = value;
  if (!isNumber(x) || x < -0.5 || x > 0.5) return undefined;
  if (!isNumber(y) || y < -0.5 || y > 0.5) return undefined;
  if (!isNumber(scale) || scale < 1 || scale > 4) return undefined;
  const crop: AvatarCrop = { x, y, scale };
  if (ar !== undefined) {
    if (!isNumber(ar) || ar < 0.1 || ar > 10) return undefined;
    crop.ar = ar;
  }
  return crop;
}

export function createHello(
  name: string,
  platform: Platform,
  peerId?: string,
  avatar?: string,
  extra?: { peerSig?: string; avatarCrop?: AvatarCrop },
): HelloMessage {
  const msg: HelloMessage = { t: 'hello', v: PROTOCOL_VERSION, name, platform };
  if (peerId) msg.peerId = peerId;
  if (extra?.peerSig && extra.peerSig.length > 0) msg.peerSig = extra.peerSig.slice(0, 64);
  const validAvatar = parseAvatar(avatar);
  if (validAvatar) msg.avatar = validAvatar;
  const validCrop = parseAvatarCrop(extra?.avatarCrop);
  if (validCrop) msg.avatarCrop = validCrop;
  return msg;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isFileMeta(value: unknown): value is FileMeta {
  if (!isRecord(value)) return false;
  return (
    isNumber(value.id) &&
    Number.isInteger(value.id) &&
    value.id >= 0 &&
    value.id <= 65_535 &&
    isString(value.name) &&
    value.name.length > 0 &&
    value.name.length <= 1024 &&
    isNumber(value.size) &&
    value.size >= 0 &&
    isString(value.mime)
  );
}

function optionalString(value: unknown): boolean {
  return value === undefined || isString(value);
}

/**
 * Parses an untrusted control payload. Returns null for anything malformed so
 * a hostile or buggy peer can never crash the receiving app.
 */
export function parseControl(raw: string): ControlMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isString(parsed.t)) return null;

  switch (parsed.t) {
    case 'hello': {
      if (!isNumber(parsed.v) || !isString(parsed.name)) return null;
      const platform = PLATFORMS.includes(parsed.platform as Platform)
        ? (parsed.platform as Platform)
        : 'unknown';
      const msg: HelloMessage = { t: 'hello', v: parsed.v, name: parsed.name.slice(0, 64), platform };
      if (isString(parsed.peerId)) msg.peerId = parsed.peerId.slice(0, 64);
      if (isString(parsed.peerSig) && parsed.peerSig.length > 0) {
        msg.peerSig = parsed.peerSig.slice(0, 64);
      }
      const avatar = parseAvatar(parsed.avatar);
      if (avatar) msg.avatar = avatar;
      if (isString(parsed.avatarHash) && parsed.avatarHash.length > 0) {
        msg.avatarHash = parsed.avatarHash.slice(0, 64);
      }
      const avatarCrop = parseAvatarCrop(parsed.avatarCrop);
      if (avatarCrop) msg.avatarCrop = avatarCrop;
      return msg;
    }
    case 'offer': {
      if (!isString(parsed.transferId) || !Array.isArray(parsed.files)) return null;
      if (!isNumber(parsed.totalBytes) || parsed.totalBytes < 0 || !isNumber(parsed.chunkSize)) return null;
      if (!Number.isInteger(parsed.chunkSize) || parsed.chunkSize < MIN_CHUNK_SIZE) return null;
      const files: FileMeta[] = [];
      for (const candidate of parsed.files) {
        if (!isFileMeta(candidate)) return null;
        files.push({ id: candidate.id, name: candidate.name, size: candidate.size, mime: candidate.mime });
      }
      if (files.length === 0 || files.length > 65_535) return null;
      const msg: OfferMessage = {
        t: 'offer',
        v: isNumber(parsed.v) ? parsed.v : PROTOCOL_VERSION,
        transferId: parsed.transferId.slice(0, 64),
        files,
        totalBytes: parsed.totalBytes,
        chunkSize: parsed.chunkSize,
      };
      if (isString(parsed.targetPeerId)) msg.targetPeerId = parsed.targetPeerId.slice(0, 64);
      if (isString(parsed.fromPeerId)) msg.fromPeerId = parsed.fromPeerId.slice(0, 64);
      if (isString(parsed.fromPeerSig) && parsed.fromPeerSig.length > 0) {
        msg.fromPeerSig = parsed.fromPeerSig.slice(0, 64);
      }
      const fromAvatar = parseAvatar(parsed.fromAvatar);
      if (fromAvatar) msg.fromAvatar = fromAvatar;
      const fromAvatarCrop = parseAvatarCrop(parsed.fromAvatarCrop);
      if (fromAvatarCrop) msg.fromAvatarCrop = fromAvatarCrop;
      return msg;
    }
    case 'accept': {
      if (!isString(parsed.transferId)) return null;
      const msg: AcceptMessage = { t: 'accept', transferId: parsed.transferId };
      if (isString(parsed.fromPeerId)) msg.fromPeerId = parsed.fromPeerId.slice(0, 64);
      if (isString(parsed.targetPeerId)) msg.targetPeerId = parsed.targetPeerId.slice(0, 64);
      return msg;
    }
    case 'reject': {
      if (!isString(parsed.transferId) || !optionalString(parsed.reason)) return null;
      const message: RejectMessage = { t: 'reject', transferId: parsed.transferId };
      if (isString(parsed.reason)) message.reason = parsed.reason.slice(0, 200);
      if (isString(parsed.fromPeerId)) message.fromPeerId = parsed.fromPeerId.slice(0, 64);
      if (isString(parsed.targetPeerId)) message.targetPeerId = parsed.targetPeerId.slice(0, 64);
      return message;
    }
    case 'progress': {
      if (
        !isString(parsed.transferId) ||
        !isNumber(parsed.fileId) ||
        parsed.fileId < 0 ||
        !isNumber(parsed.received) ||
        parsed.received < 0
      ) {
        return null;
      }
      return {
        t: 'progress',
        transferId: parsed.transferId,
        fileId: parsed.fileId,
        received: parsed.received,
      };
    }
    case 'complete': {
      if (!isString(parsed.transferId)) return null;
      const msg: CompleteMessage = { t: 'complete', transferId: parsed.transferId };
      if (isString(parsed.fromPeerId)) msg.fromPeerId = parsed.fromPeerId.slice(0, 64);
      if (isString(parsed.targetPeerId)) msg.targetPeerId = parsed.targetPeerId.slice(0, 64);
      return msg;
    }
    case 'cancel': {
      if (!isString(parsed.transferId) || !optionalString(parsed.reason)) return null;
      const message: CancelMessage = { t: 'cancel', transferId: parsed.transferId };
      if (isString(parsed.reason)) message.reason = parsed.reason.slice(0, 200);
      if (isString(parsed.fromPeerId)) message.fromPeerId = parsed.fromPeerId.slice(0, 64);
      if (isString(parsed.targetPeerId)) message.targetPeerId = parsed.targetPeerId.slice(0, 64);
      return message;
    }
    case 'route': {
      const msg: RouteMessage = { t: 'route' };
      if (isString(parsed.targetPeerId)) msg.targetPeerId = parsed.targetPeerId.slice(0, 64);
      return msg;
    }
    case 'ping': {
      if (!isNumber(parsed.ts)) return null;
      const msg: PingMessage = { t: 'ping', ts: parsed.ts };
      if (parsed.pong === true) msg.pong = true;
      return msg;
    }
    case 'avatar-get': {
      if (
        !isString(parsed.peerId) ||
        parsed.peerId.length === 0 ||
        !isString(parsed.hash) ||
        parsed.hash.length === 0
      ) {
        return null;
      }
      return {
        t: 'avatar-get',
        peerId: parsed.peerId.slice(0, 64),
        hash: parsed.hash.slice(0, 64),
      };
    }
    case 'avatar-chunk': {
      if (
        !isString(parsed.peerId) ||
        parsed.peerId.length === 0 ||
        !isNumber(parsed.total) ||
        !Number.isInteger(parsed.total) ||
        parsed.total < 1 ||
        parsed.total > MAX_AVATAR_CHUNKS ||
        !isNumber(parsed.index) ||
        !Number.isInteger(parsed.index) ||
        parsed.index < 0 ||
        parsed.index >= parsed.total ||
        !isString(parsed.chunk) ||
        parsed.chunk.length > 20_000
      ) {
        return null;
      }
      const msg: AvatarChunkMessage = {
        t: 'avatar-chunk',
        peerId: parsed.peerId.slice(0, 64),
        total: parsed.total,
        index: parsed.index,
        chunk: parsed.chunk,
      };
      if (isString(parsed.hash) && parsed.hash.length > 0) {
        msg.hash = parsed.hash.slice(0, 64);
      }
      return msg;
    }
    case 'request-drop': {
      if (!isString(parsed.fromName) || !optionalString(parsed.note)) return null;
      const message: RequestDropMessage = {
        t: 'request-drop',
        fromName: parsed.fromName.slice(0, 64),
      };
      if (isString(parsed.note)) message.note = parsed.note.slice(0, 200);
      if (isString(parsed.fromPeerSig) && parsed.fromPeerSig.length > 0) {
        message.fromPeerSig = parsed.fromPeerSig.slice(0, 64);
      }
      const fromAvatar = parseAvatar(parsed.fromAvatar);
      if (fromAvatar) message.fromAvatar = fromAvatar;
      const fromAvatarCrop = parseAvatarCrop(parsed.fromAvatarCrop);
      if (fromAvatarCrop) message.fromAvatarCrop = fromAvatarCrop;
      return message;
    }
    case 'chat': {
      if (!isString(parsed.id) || !isString(parsed.text) || !isNumber(parsed.ts)) return null;
      const text = parsed.text.slice(0, 4000);
      if (text.trim().length === 0) return null;
      const msg: ChatMessage = {
        t: 'chat',
        id: parsed.id.slice(0, 64),
        text,
        ts: parsed.ts,
      };
      if (isString(parsed.fromName)) msg.fromName = parsed.fromName.slice(0, 64);
      if (isString(parsed.fromPeerId)) msg.fromPeerId = parsed.fromPeerId.slice(0, 64);
      if (isString(parsed.fromPeerSig) && parsed.fromPeerSig.length > 0) {
        msg.fromPeerSig = parsed.fromPeerSig.slice(0, 64);
      }
      const fromAvatar = parseAvatar(parsed.fromAvatar);
      if (fromAvatar) msg.fromAvatar = fromAvatar;
      const fromAvatarCrop = parseAvatarCrop(parsed.fromAvatarCrop);
      if (fromAvatarCrop) msg.fromAvatarCrop = fromAvatarCrop;
      return msg;
    }
    case 'roster': {
      if (!Array.isArray(parsed.peers)) return null;
      const peers: GroupMember[] = [];
      for (const p of parsed.peers) {
        if (!isRecord(p) || !isString(p.id) || !isString(p.name)) return null;
        const platform = PLATFORMS.includes(p.platform as Platform)
          ? (p.platform as Platform)
          : 'unknown';
        const member: GroupMember = { id: p.id.slice(0, 64), name: p.name.slice(0, 64), platform };
        if (isString(p.peerSig) && p.peerSig.length > 0) {
          member.peerSig = p.peerSig.slice(0, 64);
        }
        const avatar = parseAvatar(p.avatar);
        if (avatar) member.avatar = avatar;
        if (isString(p.avatarHash) && p.avatarHash.length > 0) {
          member.avatarHash = p.avatarHash.slice(0, 64);
        }
        const avatarCrop = parseAvatarCrop(p.avatarCrop);
        if (avatarCrop) member.avatarCrop = avatarCrop;
        peers.push(member);
      }
      return { t: 'roster', peers };
    }
    case 'typing': {
      if (typeof parsed.active !== 'boolean') return null;
      const msg: TypingMessage = { t: 'typing', active: parsed.active };
      if (isString(parsed.fromName)) msg.fromName = parsed.fromName.slice(0, 64);
      if (isString(parsed.fromPeerId)) msg.fromPeerId = parsed.fromPeerId.slice(0, 64);
      return msg;
    }
    case 'react': {
      if (!isString(parsed.targetId) || !isString(parsed.emoji)) return null;
      const targetId = parsed.targetId.slice(0, 64);
      if (targetId.length === 0) return null;
      if (parsed.emoji.trim().length === 0 || parsed.emoji.length > 16) return null;
      const msg: ReactMessage = { t: 'react', targetId, emoji: parsed.emoji };
      if (isString(parsed.fromName)) msg.fromName = parsed.fromName.slice(0, 64);
      if (isString(parsed.fromPeerId)) msg.fromPeerId = parsed.fromPeerId.slice(0, 64);
      return msg;
    }
    default:
      return null;
  }
}

export interface DecodedFrame {
  fileId: number;
  chunkIndex: number;
  payload: Uint8Array;
}

export function encodeFrame(
  fileId: number,
  chunkIndex: number,
  payload: ArrayBuffer | Uint8Array,
): ArrayBuffer {
  const source = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
  const frame = new Uint8Array(FRAME_HEADER_BYTES + source.byteLength);
  frame[0] = (fileId >>> 8) & 0xff;
  frame[1] = fileId & 0xff;
  frame[2] = (chunkIndex >>> 24) & 0xff;
  frame[3] = (chunkIndex >>> 16) & 0xff;
  frame[4] = (chunkIndex >>> 8) & 0xff;
  frame[5] = chunkIndex & 0xff;
  frame.set(source, FRAME_HEADER_BYTES);
  return frame.buffer;
}

export function decodeFrame(buffer: ArrayBuffer): DecodedFrame | null {
  if (buffer.byteLength < FRAME_HEADER_BYTES) return null;
  const bytes = new Uint8Array(buffer);
  const fileId = (bytes[0]! << 8) | bytes[1]!;
  const chunkIndex =
    ((bytes[2]! << 24) | (bytes[3]! << 16) | (bytes[4]! << 8) | bytes[5]!) >>> 0;
  return {
    fileId,
    chunkIndex,
    payload: new Uint8Array(buffer, FRAME_HEADER_BYTES),
  };
}
