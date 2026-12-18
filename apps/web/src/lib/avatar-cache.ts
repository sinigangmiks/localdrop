import type { AvatarCrop } from '@localdrop/core';
import type { CSSProperties } from 'react';

const MAX_AVATAR_CACHE = 24;
const INLINE_THRESHOLD = 32_000;

export function avatarCropStyle(crop?: AvatarCrop): CSSProperties | undefined {
  if (!crop) return undefined;
  return {
    transform: `translate(${(crop.x * 100).toFixed(2)}%, ${(crop.y * 100).toFixed(2)}%) scale(${crop.scale})`,
    transformOrigin: 'center',
  };
}

const avatarUrlPool = new Map<string, string>();

function dataUrlToBlob(dataUrl: string): Blob | null {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return null;
  const header = dataUrl.slice(0, comma);
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64$/i.exec(header);
  if (!match) return null;

  try {
    const base64 = dataUrl.slice(comma + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: match[1]!.toLowerCase() });
  } catch {
    return null;
  }
}

/**
 * Resolves a data:image/* avatar into a lightweight ObjectURL when > 32 KB,
 * using a bounded 24-entry LRU cache so multi-MB peer avatars stay fast in the DOM.
 */
export function resolveAvatarSrc(raw?: string): string | undefined {
  if (!raw) return undefined;
  if (raw.length <= INLINE_THRESHOLD) return raw;

  const cached = avatarUrlPool.get(raw);
  if (cached) {
    avatarUrlPool.delete(raw);
    avatarUrlPool.set(raw, cached);
    return cached;
  }

  const blob = dataUrlToBlob(raw);
  if (!blob) return undefined;

  const url = URL.createObjectURL(blob);
  if (avatarUrlPool.size >= MAX_AVATAR_CACHE) {
    const oldestKey = avatarUrlPool.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestUrl = avatarUrlPool.get(oldestKey);
      avatarUrlPool.delete(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    }
  }
  avatarUrlPool.set(raw, url);
  return url;
}
