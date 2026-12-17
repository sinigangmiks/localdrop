import type { FileMeta, FileSink, OutgoingFile } from '@localdrop/core';

export interface SavedFileBlob {
  name: string;
  blob: Blob;
}

/** Wraps a browser File so the sender can stream it with bounded memory. */
export function createBrowserOutgoingFile(file: File, meta: FileMeta): OutgoingFile {
  return {
    meta,
    read: async (offset, length) => {
      const slice = file.slice(offset, offset + length);
      return await slice.arrayBuffer();
    },
  };
}

/**
 * Collects incoming chunks and hands the browser a download when the file is
 * complete, while also exposing the Blob so the user can re-save easily.
 */
export function createDownloadSink(
  meta: FileMeta,
  onReady?: (saved: SavedFileBlob) => void,
): FileSink {
  const parts: ArrayBuffer[] = [];
  let aborted = false;

  const release = (): void => {
    parts.length = 0;
  };

  return {
    write: (chunk) => {
      if (aborted) return;
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      parts.push(copy.buffer);
    },
    close: () => {
      if (aborted) return;
      const blob = new Blob(parts, { type: meta.mime || 'application/octet-stream' });
      release();
      onReady?.({ name: meta.name, blob });
      triggerDownload(blob, meta.name);
    },
    abort: () => {
      aborted = true;
      release();
    },
  };
}

export async function saveFileBlobs(files: readonly SavedFileBlob[]): Promise<void> {
  if (files.length === 0) return;

  const picker = (
    window as unknown as {
      showSaveFilePicker?: (options: { suggestedName?: string }) => Promise<{
        createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
      }>;
    }
  ).showSaveFilePicker;

  if (files.length === 1 && typeof picker === 'function') {
    const file = files[0]!;
    try {
      const handle = await picker({ suggestedName: file.name });
      const writable = await handle.createWritable();
      await writable.write(file.blob);
      await writable.close();
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }

  for (const file of files) {
    triggerDownload(file.blob, file.name);
  }
}

export async function shareFileBlobs(files: readonly SavedFileBlob[]): Promise<boolean> {
  if (files.length === 0 || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  const shareFiles = files.map(
    (entry) => new File([entry.blob], entry.name, { type: entry.blob.type || 'application/octet-stream' }),
  );
  if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: shareFiles })) {
    return false;
  }
  try {
    await navigator.share({ files: shareFiles, title: 'LocalDrop' });
    return true;
  } catch {
    return false;
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
