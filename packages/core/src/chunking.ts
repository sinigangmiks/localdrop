/**
 * An empty file still produces exactly one (empty) frame so the receiver gets
 * a deterministic completion signal.
 */
export function chunkCount(size: number, chunkSize: number): number {
  if (!Number.isFinite(size) || size < 0) return 0;
  if (!Number.isFinite(chunkSize) || chunkSize <= 0) return 0;
  return Math.max(1, Math.ceil(size / chunkSize));
}

/** Payload length of chunk `index`; 0 for the single chunk of an empty file. */
export function chunkLength(size: number, chunkSize: number, index: number): number {
  if (index < 0 || index >= chunkCount(size, chunkSize)) return 0;
  const start = index * chunkSize;
  return Math.min(chunkSize, Math.max(0, size - start));
}
