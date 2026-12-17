/** Cryptographically strong bytes when the platform offers them, otherwise a decent fallback. */
export function fillRandom(bytes: Uint8Array): Uint8Array {
  const cryptoObject = (globalThis as { crypto?: Crypto }).crypto;
  if (cryptoObject && typeof cryptoObject.getRandomValues === 'function') {
    cryptoObject.getRandomValues(bytes);
    return bytes;
  }
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

export function randomHex(byteLength: number): string {
  const bytes = fillRandom(new Uint8Array(byteLength));
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

const NAME_ADJECTIVES = [
  'Amber',
  'Blaze',
  'Bright',
  'Crimson',
  'Ember',
  'Fiery',
  'Flare',
  'Golden',
  'Lunar',
  'Nova',
  'Prism',
  'Quick',
  'Radiant',
  'Scarlet',
  'Solar',
  'Spark',
  'Swift',
  'Vivid',
] as const;

const NAME_NOUNS = [
  'Badger',
  'Comet',
  'Falcon',
  'Finch',
  'Fox',
  'Hawk',
  'Heron',
  'Kestrel',
  'Lynx',
  'Orbit',
  'Otter',
  'Panda',
  'Phoenix',
  'Puma',
  'Raven',
  'Robin',
  'Tiger',
  'Wolf',
] as const;

export function generateRandomDeviceName(exclude?: string): string {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const bytes = fillRandom(new Uint8Array(2));
    const adj = NAME_ADJECTIVES[bytes[0]! % NAME_ADJECTIVES.length]!;
    const noun = NAME_NOUNS[bytes[1]! % NAME_NOUNS.length]!;
    const candidate = `${adj} ${noun}`;
    if (candidate !== exclude) return candidate;
  }
  return `Spark ${NAME_NOUNS[Math.floor(Math.random() * NAME_NOUNS.length)]!}`;
}
