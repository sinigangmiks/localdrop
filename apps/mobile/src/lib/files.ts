import type { FileMeta, FileSink, OutgoingFile } from '@localdrop/core';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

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
    const handle = this.open();
    handle.offset = offset;
    const bytes = await handle.readBytes(length);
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

/**
 * Streams incoming chunks straight to a cache file, so memory use stays flat
 * regardless of file size. The record is handed back once the file is complete.
 */
export async function createReceiveSink(
  meta: FileMeta,
  onReady: (record: ReceivedFileRecord) => void,
): Promise<FileSink> {
  const file = new File(Paths.cache, `localdrop-${Date.now()}-${safeFilename(meta.name)}`);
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
      if (entry instanceof File && entry.name.startsWith('localdrop-')) {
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
  return removed;
}

const AVATAR_FILENAME = 'localdrop-avatar.img';

export function getStoredAvatarUri(): string | null {
  try {
    const file = new File(Paths.document, AVATAR_FILENAME);
    return file.exists ? `${file.uri}?t=${Date.now()}` : null;
  } catch {
    return null;
  }
}

export function getStoredAvatarDataUrl(): string | undefined {
  try {
    const file = new File(Paths.document, AVATAR_FILENAME);
    if (!file.exists) return undefined;
    const size = file.size ?? 0;
    if (size === 0 || size > 24_000) return undefined;
    const b64 = file.base64Sync();
    return b64 ? `data:image/jpeg;base64,${b64}` : undefined;
  } catch {
    return undefined;
  }
}

export async function pickAndStoreAvatar(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'image/*',
    multiple: false,
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;

  const src = new File(result.assets[0].uri);
  const dest = new File(Paths.document, AVATAR_FILENAME);
  try {
    if (dest.exists) dest.delete();
  } catch {
    // Ignore delete failure.
  }
  src.copy(dest);
  return `${dest.uri}?t=${Date.now()}`;
}

export function clearStoredAvatar(): void {
  try {
    const file = new File(Paths.document, AVATAR_FILENAME);
    if (file.exists) file.delete();
  } catch {
    // Ignore delete failure.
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
