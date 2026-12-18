export type ThemeMode = 'dark' | 'light';
export type ThemePreference = 'system' | 'dark' | 'light';
export type DensityMode = 'comfortable' | 'compact';
export type AccentPreset =
  | 'ember'
  | 'solar'
  | 'crimson'
  | 'glass'
  | 'monochrome'
  | 'aurora'
  | 'cyber'
  | 'sunset';
export type IconStyle = 'arrows' | 'bolt' | 'orb' | 'pulse';
export type LauncherIconKey = 'match' | 'default' | 'Crimson' | 'Solar' | 'Glass' | 'Monochrome';

export interface ThemePalette {
  primary: string;
  secondary: string;
  onAccent: string;
  heroGradient: readonly [string, string, string];
  label: string;
}

export const ACCENT_HEX: Record<AccentPreset, ThemePalette> = {
  ember: {
    primary: '#ff6b1a',
    secondary: '#dc2626',
    onAccent: '#ffffff',
    heroGradient: ['#7f1009', '#c82313', '#ff6b1a'],
    label: 'Ember',
  },
  solar: {
    primary: '#fb923c',
    secondary: '#ea580c',
    onAccent: '#1c0a00',
    heroGradient: ['#9a2a0a', '#d9460c', '#fb923c'],
    label: 'Solar',
  },
  crimson: {
    primary: '#ef4444',
    secondary: '#991b1b',
    onAccent: '#ffffff',
    heroGradient: ['#5c0909', '#b91c1c', '#ef4444'],
    label: 'Crimson',
  },
  glass: {
    primary: '#38bdf8',
    secondary: '#6366f1',
    onAccent: '#082032',
    heroGradient: ['#0f172a', '#1e293b', '#334155'],
    label: 'Liquid Glass',
  },
  monochrome: {
    primary: '#e4e4e7',
    secondary: '#27272a',
    onAccent: '#09090b',
    heroGradient: ['#09090b', '#18181b', '#27272a'],
    label: 'Monochrome',
  },
  aurora: {
    primary: '#10b981',
    secondary: '#0284c7',
    onAccent: '#022c22',
    heroGradient: ['#064e3b', '#0d9488', '#0284c7'],
    label: 'Aurora',
  },
  cyber: {
    primary: '#ec4899',
    secondary: '#7c3aed',
    onAccent: '#ffffff',
    heroGradient: ['#4c1d95', '#9333ea', '#ec4899'],
    label: 'Cyber Neon',
  },
  sunset: {
    primary: '#fb7185',
    secondary: '#e11d48',
    onAccent: '#2b050d',
    heroGradient: ['#881337', '#e11d48', '#fb7185'],
    label: 'Dusk Rose',
  },
};

export const ICON_GLYPHS: Record<IconStyle, { glyph: string; label: string }> = {
  arrows: { glyph: '⇄', label: 'Transfer' },
  bolt: { glyph: '⚡', label: 'Flash' },
  orb: { glyph: '◉', label: 'Beacon' },
  pulse: { glyph: '◈', label: 'Wave' },
};

export function launcherIconForAccent(accent: AccentPreset): string | null {
  if (accent === 'ember') return null;
  if (accent === 'crimson' || accent === 'cyber') return 'Crimson';
  if (accent === 'solar' || accent === 'sunset') return 'Solar';
  if (accent === 'glass' || accent === 'aurora') return 'Glass';
  return 'Monochrome';
}

export const darkColors = {
  bg: '#0c0807',
  panel: '#161110',
  panelStrong: '#221a18',
  inputBg: '#120d0c',
  surfaceContainerLow: '#120d0c',
  surfaceContainer: '#161110',
  surfaceContainerHigh: '#221a18',
  outlineVariant: 'rgba(255, 255, 255, 0.08)',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',
  sheetBg: '#1a1311',
  text: '#fff7f3',
  muted: '#c7b0a9',
  dim: '#9a8079',
  orange: '#ff6b1a',
  red: '#ef4444',
  live: '#22c55e',
  amber: '#f59e0b',
  onAccent: '#ffffff',
  overlay: 'rgba(10, 5, 4, 0.72)',
  heroGradient: ['#7f1009', '#c82313', '#ff6b1a'] as readonly [string, string, string],
};

export const lightColors = {
  bg: '#fbf6f3',
  panel: '#ffffff',
  panelStrong: '#f3e7e0',
  inputBg: '#f6ede8',
  surfaceContainerLow: '#f6ede8',
  surfaceContainer: '#ffffff',
  surfaceContainerHigh: '#f3e7e0',
  outlineVariant: 'rgba(34, 19, 16, 0.08)',
  border: 'rgba(34, 19, 16, 0.08)',
  borderStrong: 'rgba(34, 19, 16, 0.16)',
  sheetBg: '#ffffff',
  text: '#221310',
  muted: '#5f433c',
  dim: '#7a5c54',
  orange: '#ea580c',
  red: '#dc2626',
  live: '#16a34a',
  amber: '#d97706',
  onAccent: '#ffffff',
  overlay: 'rgba(34, 19, 16, 0.4)',
  heroGradient: ['#7f1009', '#c82313', '#ff6b1a'] as readonly [string, string, string],
};

export type AppColors = typeof darkColors;

export function buildColors(mode: ThemeMode, accent: AccentPreset): AppColors {
  const base = mode === 'dark' ? darkColors : lightColors;
  const palette = ACCENT_HEX[accent];

  if (accent === 'glass') {
    return {
      ...base,
      bg: mode === 'dark' ? '#090f1d' : '#eef4ff',
      panel: mode === 'dark' ? '#111a2e' : '#ffffff',
      panelStrong: mode === 'dark' ? '#1b2742' : '#e2ecff',
      inputBg: mode === 'dark' ? '#0d1425' : '#f1f5f9',
      surfaceContainerLow: mode === 'dark' ? '#0d1425' : '#f1f5f9',
      surfaceContainer: mode === 'dark' ? '#111a2e' : '#ffffff',
      surfaceContainerHigh: mode === 'dark' ? '#1b2742' : '#e2ecff',
      outlineVariant: mode === 'dark' ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.08)',
      border: mode === 'dark' ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.08)',
      borderStrong: mode === 'dark' ? 'rgba(255, 255, 255, 0.20)' : 'rgba(15, 23, 42, 0.18)',
      sheetBg: mode === 'dark' ? '#131d33' : '#ffffff',
      text: mode === 'dark' ? '#f8fafc' : '#0f172a',
      muted: mode === 'dark' ? '#a5b4c8' : '#475569',
      dim: mode === 'dark' ? '#7b8da6' : '#64748b',
      orange: mode === 'dark' ? '#38bdf8' : '#0284c7',
      red: '#6366f1',
      onAccent: mode === 'dark' ? '#082032' : '#ffffff',
      heroGradient: palette.heroGradient,
    };
  }

  if (accent === 'monochrome') {
    return {
      ...base,
      bg: mode === 'dark' ? '#09090b' : '#f4f4f5',
      panel: mode === 'dark' ? '#141417' : '#ffffff',
      panelStrong: mode === 'dark' ? '#1f1f24' : '#e4e4e7',
      inputBg: mode === 'dark' ? '#0d0d10' : '#fafafa',
      surfaceContainerLow: mode === 'dark' ? '#0d0d10' : '#fafafa',
      surfaceContainer: mode === 'dark' ? '#141417' : '#ffffff',
      surfaceContainerHigh: mode === 'dark' ? '#1f1f24' : '#e4e4e7',
      outlineVariant: mode === 'dark' ? 'rgba(255, 255, 255, 0.10)' : 'rgba(9, 9, 11, 0.10)',
      border: mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(9, 9, 11, 0.12)',
      borderStrong: mode === 'dark' ? 'rgba(255, 255, 255, 0.24)' : 'rgba(9, 9, 11, 0.24)',
      sheetBg: mode === 'dark' ? '#141417' : '#ffffff',
      text: mode === 'dark' ? '#fafafa' : '#09090b',
      muted: mode === 'dark' ? '#a1a1aa' : '#52525b',
      dim: mode === 'dark' ? '#71717a' : '#71717a',
      orange: mode === 'dark' ? '#fafafa' : '#18181b',
      red: mode === 'dark' ? '#71717a' : '#52525b',
      onAccent: mode === 'dark' ? '#09090b' : '#ffffff',
      heroGradient: palette.heroGradient,
    };
  }

  return {
    ...base,
    orange: palette.primary,
    red: palette.secondary,
    onAccent: palette.onAccent,
    heroGradient: palette.heroGradient,
  };
}

export const colors = darkColors;

export const typeScale = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: '800' as const, letterSpacing: -0.8 },
  headline: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const, letterSpacing: -0.3 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const, letterSpacing: -0.1 },
  body: { fontSize: 14.5, lineHeight: 21, fontWeight: '400' as const },
  label: { fontSize: 12.5, lineHeight: 16, fontWeight: '600' as const },
};

export const radius = {
  lg: 24,
  md: 16,
  sm: 12,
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
