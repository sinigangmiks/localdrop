export type ThemeMode = 'dark' | 'light';
export type AccentPreset = 'ember' | 'solar' | 'crimson';
export type IconStyle = 'arrows' | 'bolt' | 'orb' | 'pulse';

export const ACCENT_HEX: Record<AccentPreset, { primary: string; secondary: string; label: string }> = {
  ember: { primary: '#ff6b1a', secondary: '#dc2626', label: 'Ember' },
  solar: { primary: '#fb923c', secondary: '#ea580c', label: 'Solar' },
  crimson: { primary: '#ef4444', secondary: '#b91c1c', label: 'Crimson' },
};

export const ICON_GLYPHS: Record<IconStyle, { glyph: string; label: string }> = {
  arrows: { glyph: '⇄', label: 'Transfer' },
  bolt: { glyph: '⚡', label: 'Flash' },
  orb: { glyph: '◉', label: 'Beacon' },
  pulse: { glyph: '◈', label: 'Wave' },
};

export const darkColors = {
  bg: '#0f0a09',
  panel: 'rgba(255, 255, 255, 0.065)',
  panelStrong: 'rgba(255, 255, 255, 0.11)',
  inputBg: 'rgba(0, 0, 0, 0.3)',
  border: 'rgba(255, 255, 255, 0.12)',
  borderStrong: 'rgba(255, 255, 255, 0.22)',
  sheetBg: '#1c110f',
  text: '#fff7f3',
  muted: '#c2a9a2',
  dim: '#8c736d',
  orange: '#ff6b1a',
  red: '#ef4444',
  live: '#22c55e',
  amber: '#f59e0b',
  onAccent: '#ffffff',
  overlay: 'rgba(10, 5, 4, 0.68)',
};

export const lightColors = {
  bg: '#fff7f2',
  panel: 'rgba(255, 255, 255, 0.78)',
  panelStrong: 'rgba(255, 255, 255, 0.94)',
  inputBg: 'rgba(255, 255, 255, 0.88)',
  border: 'rgba(124, 45, 18, 0.12)',
  borderStrong: 'rgba(124, 45, 18, 0.22)',
  sheetBg: '#fffaf6',
  text: '#221310',
  muted: '#6e4e46',
  dim: '#927169',
  orange: '#ea580c',
  red: '#dc2626',
  live: '#16a34a',
  amber: '#d97706',
  onAccent: '#ffffff',
  overlay: 'rgba(34, 19, 16, 0.36)',
};

export type AppColors = typeof darkColors;

export function buildColors(mode: ThemeMode, accent: AccentPreset): AppColors {
  const base = mode === 'dark' ? darkColors : lightColors;
  const palette = ACCENT_HEX[accent];
  return {
    ...base,
    orange: palette.primary,
    red: palette.secondary,
  };
}

export const colors = darkColors;

export const radius = {
  lg: 22,
  md: 14,
  sm: 10,
  pill: 999,
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;
