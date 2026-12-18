/** Bumped whenever the on-the-wire format changes in a breaking way. */
export const PROTOCOL_VERSION = 1;

/** Every binary frame starts with: uint16 file id + uint32 chunk index (big endian). */
export const FRAME_HEADER_BYTES = 6;

/**
 * 16 KiB keeps a frame inside a single SCTP packet on every WebRTC stack we
 * support (browsers, react-native-webrtc), which avoids fragmentation stalls.
 */
export const DEFAULT_CHUNK_SIZE = 16 * 1024;

/** Lower bound we accept from a peer, to keep per-frame overhead sane. */
export const MIN_CHUNK_SIZE = 512;

/** Stop queueing frames once this much data is buffered in the data channel. */
export const DEFAULT_HIGH_WATER_MARK = 1 * 1024 * 1024;

/** File ids travel in a 2-byte header field. */
export const MAX_FILES = 65_535;

/** Public STUN is enough for same-network transfers; add TURN for strict NATs. */
export const DEFAULT_ICE_SERVERS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun2.l.google.com:19302',
] as const;

export const KEEPALIVE_INTERVAL_MS = 8_000;

/** Close connections that have not responded with a pong or data within this window. */
export const PONG_STALE_MS = 28_000;

/** Warn 1 minute before closing an idle room. */
export const IDLE_WARNING_MS = 4 * 60 * 1000;

/** Automatically close idle rooms after 5 minutes without chats or file transfers. */
export const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

/** Threshold (500 MiB) above which UIs can show a large-transfer advisory. */
export const LARGE_TRANSFER_BYTES = 500 * 1024 * 1024;

/** PeerJS public broker. Self-host and override for offline/LAN-only use. */
export const PEERJS_CLOUD = {
  host: '0.peerjs.com',
  port: 443,
  path: '/',
  secure: true,
  key: 'peerjs',
} as const;
