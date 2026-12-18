const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const exponent = Math.min(UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;
  const fixed = exponent === 0 ? value.toFixed(0) : value.toFixed(decimals);
  return `${fixed.replace(/\.0$/, '')} ${UNITS[exponent]}`;
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '—';
  return `${formatBytes(bytesPerSecond, 1)}/s`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 1) return '<1s';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  if (minutes < 60) return `${minutes}m ${remainder}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function formatEta(remainingBytes: number, bytesPerSecond: number): string {
  if (
    !Number.isFinite(remainingBytes) ||
    !Number.isFinite(bytesPerSecond) ||
    remainingBytes <= 0 ||
    bytesPerSecond <= 0
  ) {
    return '—';
  }
  return formatDuration(remainingBytes / bytesPerSecond);
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '0%';
  return `${Math.min(100, Math.max(0, Math.round(value)))}%`;
}

export function formatFileList(files: readonly { name: string }[]): string {
  if (files.length === 0) return 'No files';
  if (files.length === 1) return files[0]?.name ?? '1 file';
  return `${files.length} files`;
}
