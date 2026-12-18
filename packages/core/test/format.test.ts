import { describe, expect, it } from 'vitest';
import { formatDuration, formatEta } from '../src/index';

describe('formatEta', () => {
  it('formats remaining time from bytes and throughput', () => {
    expect(formatEta(512, 1024)).toBe('<1s');
    expect(formatEta(10_000, 1000)).toBe('10s');
    expect(formatEta(90_000, 1000)).toBe('1m 30s');
    expect(formatEta(3_600_000, 1000)).toBe('1h 0m');
    expect(formatEta(3_600_000, 1000)).toBe(formatDuration(3600));
  });

  it('returns an em-dash for non-positive or non-finite inputs', () => {
    expect(formatEta(0, 1000)).toBe('—');
    expect(formatEta(-100, 1000)).toBe('—');
    expect(formatEta(1000, 0)).toBe('—');
    expect(formatEta(1000, -50)).toBe('—');
    expect(formatEta(Number.NaN, 1000)).toBe('—');
    expect(formatEta(1000, Number.POSITIVE_INFINITY)).toBe('—');
  });
});
