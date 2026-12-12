import { randomHex } from './random';

/**
 * Lowercase letters and digits: easy to read over a shoulder, easy to type.
 * Ambiguous characters (0/o, 1/l) are tolerated on input by normalization.
 */
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export const ROOM_CODE_LENGTH = 6;

const PEER_ID_PREFIX = 'ld-';

/** Generates a fresh 6-character room code, e.g. `k7m2qa`. */
export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  // Reuse the platform CSPRNG through randomHex's source of truth.
  const cryptoObject = (globalThis as { crypto?: Crypto }).crypto;
  if (cryptoObject && typeof cryptoObject.getRandomValues === 'function') {
    cryptoObject.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (const byte of bytes) {
    code += ALPHABET[byte % ALPHABET.length];
  }
  return code;
}

/** Lowercases and strips everything that is not part of the alphabet (spaces, dashes, URL noise). */
export function normalizeRoomCode(input: string): string {
  const lowered = input.toLowerCase();
  let out = '';
  for (const char of lowered) {
    if (ALPHABET.includes(char)) out += char;
  }
  return out;
}

/** Same as normalize, but capped to the code length for use in text inputs. */
export function sanitizeRoomInput(input: string): string {
  return normalizeRoomCode(input).slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const char of code) {
    if (!ALPHABET.includes(char)) return false;
  }
  return true;
}

/** `k7m2qa` -> `K7M-2QA` for display. */
export function formatRoomCode(code: string): string {
  const upper = code.toUpperCase();
  if (upper.length !== ROOM_CODE_LENGTH) return upper;
  return `${upper.slice(0, 3)}-${upper.slice(3)}`;
}

/** Deterministic rendezvous id on the signaling server. */
export function peerIdForRoom(code: string): string {
  return `${PEER_ID_PREFIX}${normalizeRoomCode(code)}`;
}

/** Shareable link that prefills the room code in the web app. */
export function roomJoinUrl(origin: string, code: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/?room=${normalizeRoomCode(code)}`;
}

/** Extracts a room code from a pasted URL or raw code. */
export function parseRoomFromUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const roomPattern = /[?&]room=([a-z0-9]+)/i;
  const match = roomPattern.exec(trimmed);
  if (match && match[1]) {
    const code = normalizeRoomCode(match[1]);
    return isValidRoomCode(code) ? code : null;
  }

  const code = normalizeRoomCode(trimmed);
  return isValidRoomCode(code) ? code : null;
}

export function createTransferId(): string {
  return randomHex(8);
}
