import type { AvatarCrop, FileMeta, FileSink, OutgoingFile } from '@localdrop/core';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Image } from 'react-native';
import { clearKnownPeersCache } from './known-peers';

export interface PickedFile {
  meta: FileMeta;
  outgoing: OutgoingFile;
}

export interface ReceivedFileRecord {
  uri: string;
  name: string;
  mime: string;
}

function safeFilename(name: string): string {
  const cleaned = name.replace(/[^\w.\- ]+/g, '_').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : 'file';
}

function fileSize(uri: string): number {
  try {
    return new File(uri).info().size ?? 0;
  } catch {
    return 0;
  }
}

/** Reads byte ranges out of a picked document, reusing one file handle. */
class RangeReader {
  private handle: FileHandle | null = null;

  constructor(private readonly uri: string) {}

  async read(offset: number, length: number): Promise<ArrayBuffer> {
    if (length <= 0) return new ArrayBuffer(0);
    let bytes: Awaited<ReturnType<FileHandle['readBytes']>>;
    try {
      const handle = this.open();
      handle.offset = offset;
      bytes = await handle.readBytes(length);
    } catch {
      this.dispose();
      const handle = this.open();
      handle.offset = offset;
      bytes = await handle.readBytes(length);
    }
    if (bytes.byteLength === length) {
      return bytes.byteOffset === 0 && bytes.buffer.byteLength === bytes.byteLength
        ? bytes.buffer
        : bytes.slice().buffer;
    }

    // Short read: pad so the sender's fixed chunk framing stays valid.
    const padded = new Uint8Array(length);
    padded.set(bytes);
    return padded.buffer;
  }

  dispose(): void {
    try {
      this.handle?.close();
    } catch {
      // Already closed.
    }
    this.handle = null;
  }

  private open(): FileHandle {
    if (!this.handle) {
      this.handle = new File(this.uri).open(FileMode.ReadOnly);
    }
    return this.handle;
  }
}

export async function pickFiles(startId: number): Promise<PickedFile[]> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return [];

  const picked: PickedFile[] = [];
  result.assets.forEach((asset, index) => {
    const meta: FileMeta = {
      id: startId + index,
      name: asset.name || `file-${index + 1}`,
      size: asset.size ?? fileSize(asset.uri),
      mime: asset.mimeType || 'application/octet-stream',
    };
    const reader = new RangeReader(asset.uri);
    picked.push({
      meta,
      outgoing: {
        meta,
        read: (offset, length) => reader.read(offset, length),
        dispose: () => reader.dispose(),
      },
    });
  });

  return picked;
}

let sinkCounter = 0;

/**
 * Streams incoming chunks straight to a cache file, so memory use stays flat
 * regardless of file size. The record is handed back once the file is complete.
 */
export async function createReceiveSink(
  meta: FileMeta,
  onReady: (record: ReceivedFileRecord) => void,
): Promise<FileSink> {
  sinkCounter += 1;
  const file = new File(Paths.cache, `localdrop-${Date.now()}-${sinkCounter}-${safeFilename(meta.name)}`);
  try {
    if (file.exists) file.delete();
  } catch {
    // A stale file we cannot delete will be overwritten by create().
  }
  file.create({ overwrite: true });

  const handle = file.open(FileMode.WriteOnly);
  let closed = false;

  return {
    write: (chunk) => {
      if (closed) return;
      return handle.writeBytes(chunk);
    },
    close: () => {
      if (closed) return;
      closed = true;
      handle.close();
      onReady({
        uri: file.uri,
        name: safeFilename(meta.name),
        mime: meta.mime || 'application/octet-stream',
      });
    },
    abort: () => {
      if (closed) return;
      closed = true;
      try {
        handle.close();
      } catch {
        // Already closed.
      }
      try {
        if (file.exists) file.delete();
      } catch {
        // Best effort cleanup.
      }
    },
  };
}

/**
 * Saves received files directly to a user-chosen folder (e.g. Downloads)
 * instead of opening the system share sheet.
 */
export async function saveFilesToDevice(
  records: readonly ReceivedFileRecord[],
): Promise<{ savedCount: number; canceled: boolean }> {
  if (records.length === 0) return { savedCount: 0, canceled: false };

  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('cancel') || msg.includes('abort')) {
      return { savedCount: 0, canceled: true };
    }
    throw error;
  }

  let savedCount = 0;
  for (const record of records) {
    const source = new File(record.uri);
    const target = directory.createFile(record.name, record.mime || 'application/octet-stream');
    try {
      source.copy(target);
    } catch {
      await source.readableStream().pipeTo(target.writableStream());
    }
    savedCount += 1;
  }

  return { savedCount, canceled: false };
}

export async function shareFiles(records: readonly ReceivedFileRecord[]): Promise<void> {
  if (records.length === 0) return;
  if (!(await Sharing.isAvailableAsync())) return;
  for (const record of records) {
    await Sharing.shareAsync(record.uri, { dialogTitle: `Share ${record.name}` });
  }
}

export function cleanupCachedFiles(records: readonly ReceivedFileRecord[]): void {
  for (const record of records) {
    try {
      const file = new File(record.uri);
      if (file.exists) file.delete();
    } catch {
      // Best-effort cleanup of temp cache files.
    }
  }
}

export function buildOutgoingFromUris(
  items: readonly { uri: string; name: string; size?: number | null; mime?: string | null }[],
  startId = 0,
): PickedFile[] {
  const picked: PickedFile[] = [];
  items.forEach((item, index) => {
    const meta: FileMeta = {
      id: startId + index,
      name: item.name || `file-${index + 1}`,
      size: item.size ?? fileSize(item.uri),
      mime: item.mime || 'application/octet-stream',
    };
    const reader = new RangeReader(item.uri);
    picked.push({
      meta,
      outgoing: {
        meta,
        read: (offset, length) => reader.read(offset, length),
        dispose: () => reader.dispose(),
      },
    });
  });
  return picked;
}

export function clearLocalDropCache(): number {
  let removed = 0;
  try {
    const cacheDir = new Directory(Paths.cache);
    for (const entry of cacheDir.list()) {
      if (
        entry instanceof File &&
        (entry.name.startsWith('localdrop-') || entry.name.startsWith('ld-peer-'))
      ) {
        try {
          entry.delete();
          removed += 1;
        } catch {
          // Ignore locked files.
        }
      }
    }
  } catch {
    // Ignore cache enumeration failures.
  }
  removed += clearKnownPeersCache();
  return removed;
}

const AVATAR_PREFIX = 'localdrop-avatar';
export const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_AVATAR_WIRE_CHARS = 7_100_000;
const MAX_DISPLAY_INLINE_CHARS = 400_000;

function inferAvatarExt(mime?: string | null, name?: string | null): 'jpg' | 'png' | 'webp' | 'gif' | 'heic' {
  const m = (mime || '').toLowerCase();
  const n = (name || '').toLowerCase();
  if (m.includes('png') || n.endsWith('.png')) return 'png';
  if (m.includes('webp') || n.endsWith('.webp')) return 'webp';
  if (m.includes('gif') || n.endsWith('.gif')) return 'gif';
  if (m.includes('heic') || m.includes('heif') || n.endsWith('.heic') || n.endsWith('.heif')) return 'heic';
  return 'jpg';
}

function mimeFromAvatarUri(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  return 'image/jpeg';
}

function findStoredAvatarFile(): File | null {
  try {
    const docDir = new Directory(Paths.document);
    for (const entry of docDir.list()) {
      if (entry instanceof File && entry.name.startsWith(AVATAR_PREFIX)) {
        return entry;
      }
    }
  } catch {
    // Ignore directory listing failures.
  }
  return null;
}

export interface AvatarPreset {
  id: string;
  label: string;
  from: readonly [number, number, number];
  to: readonly [number, number, number];
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  { id: 'ember', label: 'Ember', from: [255, 107, 26], to: [220, 38, 38] },
  { id: 'cobalt', label: 'Cobalt', from: [59, 130, 246], to: [29, 78, 216] },
  { id: 'emerald', label: 'Emerald', from: [16, 185, 129], to: [4, 120, 87] },
  { id: 'amethyst', label: 'Amethyst', from: [168, 85, 247], to: [126, 34, 206] },
  { id: 'rose', label: 'Rose', from: [244, 63, 94], to: [190, 18, 60] },
  { id: 'amber', label: 'Amber', from: [245, 158, 11], to: [180, 83, 9] },
  { id: 'obsidian', label: 'Obsidian', from: [82, 82, 91], to: [24, 24, 27] },
  { id: 'ruby', label: 'Ruby', from: [239, 68, 68], to: [153, 27, 27] },
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]!) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function writeU32BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  writeU32BE(out, 0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  writeU32BE(out, 8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >>> 18) & 0x3f];
    out += BASE64_CHARS[(triple >>> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >>> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 0x3f] : '=';
  }
  return out;
}

const presetCache = new Map<string, string>();

/** Encodes a crisp 24x24 RGB PNG gradient badge (< 2.5 KB) for preset avatars. */
export function createPresetAvatarDataUrl(presetId: string): string | null {
  const cached = presetCache.get(presetId);
  if (cached) return cached;
  const preset = AVATAR_PRESETS.find((p) => p.id === presetId);
  if (!preset) return null;

  const size = 24;
  const rowBytes = 1 + size * 3;
  const raw = new Uint8Array(rowBytes * size);
  for (let y = 0; y < size; y += 1) {
    const rowOff = y * rowBytes;
    raw[rowOff] = 0; // filter None
    for (let x = 0; x < size; x += 1) {
      const t = (x + y) / (2 * (size - 1));
      const dx = x - (size - 1) / 2;
      const dy = y - (size - 1) / 2;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const highlight = dist < 4.5 ? 28 : dist < 7.5 && dist > 6.2 ? 36 : 0;
      const r = Math.min(255, Math.round(preset.from[0] * (1 - t) + preset.to[0] * t + highlight));
      const g = Math.min(255, Math.round(preset.from[1] * (1 - t) + preset.to[1] * t + highlight));
      const b = Math.min(255, Math.round(preset.from[2] * (1 - t) + preset.to[2] * t + highlight));
      const px = rowOff + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  // Zlib stored block (uncompressed, single block <= 65535 bytes)
  const zlib = new Uint8Array(2 + 5 + raw.length + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x01;
  zlib[2] = 0x01; // BFINAL=1, BTYPE=00 (stored)
  zlib[3] = raw.length & 0xff;
  zlib[4] = (raw.length >>> 8) & 0xff;
  const nlen = ~raw.length & 0xffff;
  zlib[5] = nlen & 0xff;
  zlib[6] = (nlen >>> 8) & 0xff;
  zlib.set(raw, 7);
  writeU32BE(zlib, 7 + raw.length, adler32(raw));

  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, size);
  writeU32BE(ihdr, 4, size);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = makePngChunk('IHDR', ihdr);
  const c2 = makePngChunk('IDAT', zlib);
  const c3 = makePngChunk('IEND', new Uint8Array(0));
  const png = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  png.set(sig, 0);
  png.set(c1, sig.length);
  png.set(c2, sig.length + c1.length);
  png.set(c3, sig.length + c1.length + c2.length);

  const dataUrl = `data:image/png;base64,${bytesToBase64(png)}`;
  presetCache.set(presetId, dataUrl);
  return dataUrl;
}

function detectImageFormat(
  bytes: Uint8Array,
  mime?: string | null,
  name?: string | null,
): { ext: string; mime: string } {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
    if (brand === 'heic' || brand === 'heix' || brand === 'mif1' || brand === 'msf1' || brand === 'hevc') {
      return { ext: 'heic', mime: 'image/heic' };
    }
  }
  const ext = inferAvatarExt(mime, name);
  return { ext, mime: mimeFromAvatarUri(`avatar.${ext}`) };
}

export function getStoredAvatarUri(): string | null {
  const file = findStoredAvatarFile();
  return file ? file.uri : null;
}

export async function loadStoredAvatarDisplayUri(): Promise<string | null> {
  try {
    const file = findStoredAvatarFile();
    if (!file) return null;
    const b64 = await file.base64();
    if (b64 && b64.length <= MAX_DISPLAY_INLINE_CHARS) {
      return `data:${mimeFromAvatarUri(file.uri)};base64,${b64}`;
    }
    return file.uri;
  } catch {
    return getStoredAvatarUri();
  }
}

function measureImageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width: width > 0 ? width : 1, height: height > 0 ? height : 1 }),
      () => resolve({ width: 1, height: 1 }),
    );
  });
}

export async function pickAndStoreAvatar(): Promise<{
  uri: string;
  width: number;
  height: number;
  tooLargeKb: number | null;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'image/*',
    multiple: false,
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;

  const asset = result.assets[0];
  if (asset.size && asset.size > MAX_AVATAR_FILE_BYTES) {
    const mb = (asset.size / (1024 * 1024)).toFixed(1);
    throw new Error(`Photo is ${mb} MB — please pick an image up to 5 MB.`);
  }

  const src = new File(asset.uri);
  let bytes: Uint8Array | null = null;
  try {
    bytes = await src.bytes();
  } catch {
    bytes = null;
  }
  if (!bytes || bytes.length === 0) {
    try {
      const res = await fetch(asset.uri);
      if (res.ok) {
        bytes = new Uint8Array(await res.arrayBuffer());
      }
    } catch {
      bytes = null;
    }
  }
  if (!bytes || bytes.length === 0) {
    throw new Error('Could not read the selected image.');
  }
  if (bytes.byteLength > MAX_AVATAR_FILE_BYTES) {
    try {
      if (src.exists) src.delete();
    } catch {
      // Ignore cleanup failure.
    }
    const mb = (bytes.byteLength / (1024 * 1024)).toFixed(1);
    throw new Error(`Photo is ${mb} MB — please pick an image up to 5 MB.`);
  }

  const { ext, mime } = detectImageFormat(bytes, asset.mimeType, asset.name);
  clearStoredAvatar();
  const dest = new File(Paths.document, `${AVATAR_PREFIX}-${Date.now()}.${ext}`);
  dest.write(bytes);
  try {
    if (src.uri !== dest.uri && src.exists) src.delete();
  } catch {
    // Best-effort cleanup of the temporary picker copy.
  }

  let displayUri = dest.uri;
  try {
    const b64 = await dest.base64();
    if (b64.length > 0 && b64.length <= MAX_DISPLAY_INLINE_CHARS) {
      displayUri = `data:${mime};base64,${b64}`;
    }
  } catch {
    // Keep dest.uri for native Fresco decoding.
  }

  const { width, height } = await measureImageSize(dest.uri);
  return { uri: displayUri, width, height, tooLargeKb: null };
}

export async function getAvatarTooLargeReason(): Promise<string | null> {
  try {
    const file = findStoredAvatarFile();
    if (!file) return null;
    const size = file.info().size ?? 0;
    if (size > MAX_AVATAR_FILE_BYTES) {
      const mb = (size / (1024 * 1024)).toFixed(1);
      return `Photo is ${mb} MB — please pick an image up to 5 MB.`;
    }
  } catch {
    // Ignore read failures.
  }
  return null;
}

export async function getAvatarDataUrl(presetAvatarId?: string | null): Promise<string | null> {
  try {
    const file = findStoredAvatarFile();
    if (file) {
      const b64 = await file.base64();
      if (b64 && b64.length <= MAX_AVATAR_WIRE_CHARS) {
        return `data:${mimeFromAvatarUri(file.uri)};base64,${b64}`;
      }
    }
  } catch {
    // Fall through to preset avatar if available.
  }
  return presetAvatarId ? createPresetAvatarDataUrl(presetAvatarId) : null;
}

function hashAvatarString(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const len = input.length;
  const step = Math.max(1, Math.floor(len / 4096));
  for (let i = 0; i < len; i += step) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  let pad = 0;
  if (len >= 2) {
    if (clean[len - 1] === '=') pad += 1;
    if (clean[len - 2] === '=') pad += 1;
  }
  const out = new Uint8Array(Math.max(0, Math.floor((len * 3) / 4) - pad));
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]!);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]!);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]!);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]!);
    if (c0 < 0 || c1 < 0) break;
    const triple = (c0 << 18) | (c1 << 12) | ((c2 >= 0 ? c2 : 0) << 6) | (c3 >= 0 ? c3 : 0);
    if (p < out.length) out[p++] = (triple >>> 16) & 0xff;
    if (clean[i + 2] !== '=' && p < out.length) out[p++] = (triple >>> 8) & 0xff;
    if (clean[i + 3] !== '=' && p < out.length) out[p++] = triple & 0xff;
  }
  return out;
}

const remoteAvatarUriCache = new Map<string, string>();
const MAX_REMOTE_AVATAR_CACHE = 32;

/** Writes large remote data-URI avatars (>40 KB) to disk cache and returns a lightweight file:// URI. */
export async function cacheRemoteAvatarUri(dataUrl?: string | null): Promise<string | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  if (dataUrl.length <= 40_000) return dataUrl;

  const hash = hashAvatarString(dataUrl);
  const cached = remoteAvatarUriCache.get(hash);
  if (cached) return cached;

  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const header = dataUrl.slice(0, commaIdx).toLowerCase();
  const payload = dataUrl.slice(commaIdx + 1);
  if (!header.includes(';base64') || !payload) return null;

  const ext = header.includes('png')
    ? 'png'
    : header.includes('webp')
      ? 'webp'
      : header.includes('gif')
        ? 'gif'
        : header.includes('heic') || header.includes('heif')
          ? 'heic'
          : 'jpg';

  try {
    const file = new File(Paths.cache, `ld-peer-${hash}.${ext}`);
    if (!file.exists) {
      const bytes = base64ToBytes(payload);
      if (bytes.length === 0) return null;
      file.write(bytes);
    }
    if (remoteAvatarUriCache.size >= MAX_REMOTE_AVATAR_CACHE) {
      const oldest = remoteAvatarUriCache.keys().next().value;
      if (oldest) remoteAvatarUriCache.delete(oldest);
    }
    remoteAvatarUriCache.set(hash, file.uri);
    return file.uri;
  } catch {
    return null;
  }
}

export function clearStoredAvatar(): void {
  try {
    const docDir = new Directory(Paths.document);
    for (const entry of docDir.list()) {
      if (entry instanceof File && entry.name.startsWith(AVATAR_PREFIX)) {
        try {
          entry.delete();
        } catch {
          // Ignore delete failure.
        }
      }
    }
  } catch {
    // Ignore directory listing failure.
  }
}

const DEVICE_NAME_FILENAME = 'localdrop-device-name.txt';

export function getOrAssignStoredDeviceName(generator: () => string): string {
  try {
    const file = new File(Paths.document, DEVICE_NAME_FILENAME);
    if (file.exists) {
      const saved = file.textSync().trim().slice(0, 32);
      if (saved) return saved;
    }
    const assigned = generator();
    file.write(assigned);
    return assigned;
  } catch {
    return generator();
  }
}

export function saveStoredDeviceName(name: string): void {
  const cleaned = name.trim().slice(0, 32);
  if (!cleaned) return;
  try {
    const file = new File(Paths.document, DEVICE_NAME_FILENAME);
    file.write(cleaned);
  } catch {
    // Ignore write failure.
  }
}

export interface StoredPrefs {
  mode: 'system' | 'dark' | 'light';
  accent: string;
  presetAvatarId: string | null;
  avatarCrop: AvatarCrop | null;
  peerSig: string;
  autoAccept: boolean;
  autoUpdate: boolean;
  radarVisible: boolean;
  customServer: string;
  density: 'comfortable' | 'compact';
  cornerStyle: 'sharp' | 'rounded' | 'pill';
  textScale: 'normal' | 'large';
  highContrast: boolean;
  hapticsEnabled: boolean;
  reducedMotion: boolean;
  widgetEnabled: boolean;
}

function generatePeerSig(): string {
  return `ld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const DEFAULT_PREFS: StoredPrefs = {
  mode: 'dark',
  accent: 'ember',
  presetAvatarId: null,
  avatarCrop: null,
  peerSig: '',
  autoAccept: false,
  autoUpdate: true,
  radarVisible: true,
  customServer: '',
  density: 'comfortable',
  cornerStyle: 'rounded',
  textScale: 'normal',
  highContrast: false,
  hapticsEnabled: true,
  reducedMotion: false,
  widgetEnabled: true,
};

const ACCENT_MIGRATION: Record<string, string> = {
  monochrome: 'obsidian',
  sunset: 'rose',
  aurora: 'emerald',
  cyber: 'amethyst',
  solar: 'amber',
  crimson: 'ruby',
};

const PREFS_FILENAME = 'localdrop-prefs.json';

export function loadStoredPrefs(): StoredPrefs {
  try {
    const file = new File(Paths.document, PREFS_FILENAME);
    if (!file.exists) {
      const fresh = { ...DEFAULT_PREFS, peerSig: generatePeerSig() };
      saveStoredPrefs(fresh);
      return fresh;
    }
    const raw = JSON.parse(file.textSync()) as Partial<StoredPrefs>;
    const rawAccent = typeof raw.accent === 'string' ? raw.accent : DEFAULT_PREFS.accent;
    const migratedAccent = ACCENT_MIGRATION[rawAccent] ?? rawAccent;
    const hasPeerSig = typeof raw.peerSig === 'string' && raw.peerSig.trim().length > 0;
    const peerSig = hasPeerSig ? raw.peerSig!.trim().slice(0, 64) : generatePeerSig();
    const rawCrop = raw.avatarCrop;
    const avatarCrop: AvatarCrop | null =
      rawCrop &&
      typeof rawCrop === 'object' &&
      typeof rawCrop.x === 'number' &&
      typeof rawCrop.y === 'number' &&
      typeof rawCrop.scale === 'number'
        ? {
            x: rawCrop.x,
            y: rawCrop.y,
            scale: rawCrop.scale,
            ...(typeof rawCrop.ar === 'number' ? { ar: rawCrop.ar } : {}),
          }
        : null;
    const loaded: StoredPrefs = {
      mode: raw.mode === 'system' || raw.mode === 'dark' || raw.mode === 'light' ? raw.mode : DEFAULT_PREFS.mode,
      accent: migratedAccent,
      presetAvatarId: typeof raw.presetAvatarId === 'string' ? raw.presetAvatarId : null,
      avatarCrop,
      peerSig,
      autoAccept: typeof raw.autoAccept === 'boolean' ? raw.autoAccept : DEFAULT_PREFS.autoAccept,
      autoUpdate: typeof raw.autoUpdate === 'boolean' ? raw.autoUpdate : DEFAULT_PREFS.autoUpdate,
      radarVisible: typeof raw.radarVisible === 'boolean' ? raw.radarVisible : DEFAULT_PREFS.radarVisible,
      customServer: typeof raw.customServer === 'string' ? raw.customServer : DEFAULT_PREFS.customServer,
      density: raw.density === 'compact' ? 'compact' : DEFAULT_PREFS.density,
      cornerStyle:
        raw.cornerStyle === 'sharp' || raw.cornerStyle === 'rounded' || raw.cornerStyle === 'pill'
          ? raw.cornerStyle
          : DEFAULT_PREFS.cornerStyle,
      textScale: raw.textScale === 'large' ? 'large' : DEFAULT_PREFS.textScale,
      highContrast: typeof raw.highContrast === 'boolean' ? raw.highContrast : DEFAULT_PREFS.highContrast,
      hapticsEnabled: typeof raw.hapticsEnabled === 'boolean' ? raw.hapticsEnabled : DEFAULT_PREFS.hapticsEnabled,
      reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : DEFAULT_PREFS.reducedMotion,
      widgetEnabled: typeof raw.widgetEnabled === 'boolean' ? raw.widgetEnabled : DEFAULT_PREFS.widgetEnabled,
    };
    if (!hasPeerSig) saveStoredPrefs(loaded);
    return loaded;
  } catch {
    return { ...DEFAULT_PREFS, peerSig: generatePeerSig() };
  }
}

export function saveStoredPrefs(prefs: StoredPrefs): void {
  try {
    const file = new File(Paths.document, PREFS_FILENAME);
    file.write(JSON.stringify(prefs));
  } catch {
    // Ignore write failure.
  }
}
