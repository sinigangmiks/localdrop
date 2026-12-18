import { describe, expect, it } from 'vitest';
import {
  createTransferId,
  formatRoomCode,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  parseRoomFromUrl,
  peerIdForRoom,
  roomJoinUrl,
  sanitizeRoomInput,
} from '../src/index';

describe('room codes', () => {
  it('generates six valid characters', () => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const code = generateRoomCode();
      expect(code).toHaveLength(6);
      expect(code).toMatch(/^[a-z0-9]{6}$/);
      expect(isValidRoomCode(code)).toBe(true);
    }
  });

  it('does not repeat itself', () => {
    const codes = new Set(Array.from({ length: 200 }, () => generateRoomCode()));
    expect(codes.size).toBeGreaterThan(150);
  });

  it('normalizes pasted codes with separators and casing', () => {
    expect(normalizeRoomCode('K7M-2QA')).toBe('k7m2qa');
    expect(normalizeRoomCode(' k7m 2qa ')).toBe('k7m2qa');
    expect(normalizeRoomCode('ld-k7m2qa')).toBe('ldk7m2qa');
  });

  it('caps typed input at the code length', () => {
    expect(sanitizeRoomInput('ab-cd-ef-gh')).toBe('abcdef');
    expect(sanitizeRoomInput('!!!')).toBe('');
  });

  it('rejects malformed codes', () => {
    expect(isValidRoomCode('abc')).toBe(false);
    expect(isValidRoomCode('abcdefg')).toBe(false);
    expect(isValidRoomCode('abcde!')).toBe(false);
  });

  it('formats codes for display', () => {
    expect(formatRoomCode('k7m2qa')).toBe('K7M-2QA');
    expect(formatRoomCode('abc')).toBe('ABC');
  });

  it('derives a stable peer id', () => {
    expect(peerIdForRoom('K7M-2QA')).toBe('ld-k7m2qa');
    expect(peerIdForRoom('k7m2qa')).toBe(peerIdForRoom('K7M2QA'));
  });

  it('builds and parses join links', () => {
    const url = roomJoinUrl('https://drop.example/', 'K7M2QA');
    expect(url).toBe('https://drop.example/?room=k7m2qa');
    expect(parseRoomFromUrl(url)).toBe('k7m2qa');
    expect(parseRoomFromUrl('https://drop.example/?room=K7M-2QA')).toBe('k7m2qa');
    expect(parseRoomFromUrl('  K7M-2QA ')).toBe('k7m2qa');
    expect(parseRoomFromUrl('https://drop.example/?room=nope')).toBeNull();
    expect(parseRoomFromUrl('https://drop.example/')).toBeNull();
    expect(parseRoomFromUrl('')).toBeNull();
  });
});

describe('transfer ids', () => {
  it('are 16 hex characters and unique', () => {
    const ids = new Set(Array.from({ length: 100 }, () => createTransferId()));
    expect(ids.size).toBe(100);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{16}$/);
  });
});
