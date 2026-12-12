import type { FileMeta, FileSink, OutgoingFile } from '@localdrop/core';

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
 * complete. Chunked writes keep peak memory near one file, not one transfer.
 */
export function createDownloadSink(meta: FileMeta): FileSink {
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
      triggerDownload(blob, meta.name);
    },
    abort: () => {
      aborted = true;
      release();
    },
  };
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
