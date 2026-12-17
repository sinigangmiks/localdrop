import type { FileMeta, FileSink, OutgoingFile } from '@localdrop/core';
import * as DocumentPicker from 'expo-document-picker';
import { File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export interface PickedFile {
  meta: FileMeta;
  outgoing: OutgoingFile;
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
 * regardless of file size. The URI is handed back once the file is complete.
 */
export async function createReceiveSink(
  meta: FileMeta,
  onReady: (uri: string) => void,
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
      onReady(file.uri);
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

export async function shareFiles(uris: readonly string[]): Promise<void> {
  if (uris.length === 0) return;
  if (!(await Sharing.isAvailableAsync())) return;
  for (const uri of uris) {
    await Sharing.shareAsync(uri, { dialogTitle: 'Save received file' });
  }
}
