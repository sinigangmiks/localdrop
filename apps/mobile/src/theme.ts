export type ThemeMode = 'dark' | 'light';
export type ThemePreference = 'system' | 'dark' | 'light';
export type DensityMode = 'comfortable' | 'compact';
export type CornerStyle = 'sharp' | 'rounded' | 'pill';
export type TextScale = 'normal' | 'large';

export type AccentPreset =
  | 'ember'
  | 'glass'
  | 'obsidian'
  | 'cobalt'
  | 'rose'
  | 'emerald'
  | 'amethyst'
  | 'amber'
  | 'ruby';

export type IconStyle = 'arrows' | 'bolt' | 'orb' | 'pulse';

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
  glass: {
    primary: '#0284c7',
    secondary: '#38bdf8',
    onAccent: '#ffffff',
    heroGradient: ['#0c192c', '#0f294a', '#0284c7'],
    label: 'Liquid Glass',
  },
  obsidian: {
    primary: '#e4e4e7',
    secondary: '#3f3f46',
    onAccent: '#09090b',
    heroGradient: ['#09090b', '#18181b', '#27272a'],
    label: 'Obsidian',
  },
  cobalt: {
    primary: '#3b82f6',
    secondary: '#1d4ed8',
    onAccent: '#ffffff',
    heroGradient: ['#0f172a', '#1e3a8a', '#2563eb'],
    label: 'Cobalt Glass',
  },
  rose: {
    primary: '#f43f5e',
    secondary: '#be123c',
    onAccent: '#ffffff',
    heroGradient: ['#4c0519', '#9f1239', '#e11d48'],
    label: 'Midnight Rose',
  },
  emerald: {
    primary: '#10b981',
    secondary: '#047857',
    onAccent: '#022c22',
    heroGradient: ['#022c22', '#065f46', '#059669'],
    label: 'Emerald Nord',
  },
  amethyst: {
    primary: '#9333ea',
    secondary: '#6366f1',
    onAccent: '#ffffff',
    heroGradient: ['#2e1065', '#6b21a8', '#9333ea'],
    label: 'Amethyst Dusk',
  },
  amber: {
    primary: '#d97706',
    secondary: '#92400e',
    onAccent: '#ffffff',
    heroGradient: ['#451a03', '#92400e', '#d97706'],
    label: 'Amber Gold',
  },
  ruby: {
    primary: '#ef4444',
    secondary: '#991b1b',
    onAccent: '#ffffff',
    heroGradient: ['#450a0a', '#991b1b', '#dc2626'],
    label: 'Ruby Flame',
  },
};

export const ICON_GLYPHS: Record<IconStyle, { glyph: string; label: string }> = {
  arrows: { glyph: '⇄', label: 'Transfer' },
  bolt: { glyph: '⚡', label: 'Flash' },
  orb: { glyph: '◉', label: 'Beacon' },
  pulse: { glyph: '◈', label: 'Wave' },
};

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
  tintShadow: '#ff6b1a',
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
  tintShadow: '#ea580c',
  overlay: 'rgba(34, 19, 16, 0.4)',
  heroGradient: ['#7f1009', '#c82313', '#ff6b1a'] as readonly [string, string, string],
};

export type AppColors = typeof darkColors;

const THEME_SURFACES: Record<
  AccentPreset,
  {
    dark: { bg: string; panel: string; panelStrong: string; inputBg: string; sheetBg: string; muted: string };
    light: { bg: string; panel: string; panelStrong: string; inputBg: string; sheetBg: string; muted: string };
  }
> = {
  ember: {
    dark: { bg: '#0c0807', panel: '#161110', panelStrong: '#221a18', inputBg: '#120d0c', sheetBg: '#1a1311', muted: '#c7b0a9' },
    light: { bg: '#fbf6f3', panel: '#ffffff', panelStrong: '#f3e7e0', inputBg: '#f6ede8', sheetBg: '#ffffff', muted: '#5f433c' },
  },
  glass: {
    dark: { bg: '#060d18', panel: 'rgba(255, 255, 255, 0.08)', panelStrong: 'rgba(255, 255, 255, 0.15)', inputBg: 'rgba(15, 23, 42, 0.62)', sheetBg: '#0f1b2e', muted: '#b4c6e0' },
    light: { bg: '#eaf3ff', panel: 'rgba(255, 255, 255, 0.90)', panelStrong: 'rgba(255, 255, 255, 0.97)', inputBg: 'rgba(255, 255, 255, 0.94)', sheetBg: '#f4f8ff', muted: '#3b4e68' },
  },
  obsidian: {
    dark: { bg: '#09090b', panel: '#141417', panelStrong: '#202026', inputBg: '#0e0e11', sheetBg: '#16161a', muted: '#a1a1aa' },
    light: { bg: '#f4f4f5', panel: '#ffffff', panelStrong: '#e4e4e7', inputBg: '#fafafa', sheetBg: '#ffffff', muted: '#52525b' },
  },
  cobalt: {
    dark: { bg: '#090f1d', panel: '#111a2e', panelStrong: '#1b2742', inputBg: '#0d1425', sheetBg: '#131d33', muted: '#a5b4c8' },
    light: { bg: '#eef4ff', panel: '#ffffff', panelStrong: '#e2ecff', inputBg: '#f1f5f9', sheetBg: '#ffffff', muted: '#475569' },
  },
  rose: {
    dark: { bg: '#12070c', panel: '#1e0e16', panelStrong: '#2d1621', inputBg: '#160a10', sheetBg: '#221019', muted: '#d6a8bb' },
    light: { bg: '#fff5f7', panel: '#ffffff', panelStrong: '#ffe4ea', inputBg: '#fff0f3', sheetBg: '#ffffff', muted: '#6b3847' },
  },
  emerald: {
    dark: { bg: '#06110e', panel: '#0d1d18', panelStrong: '#152c24', inputBg: '#091612', sheetBg: '#0f211b', muted: '#9ec4b5' },
    light: { bg: '#f0fdf7', panel: '#ffffff', panelStrong: '#dcfce9', inputBg: '#ecfdf5', sheetBg: '#ffffff', muted: '#365e4d' },
  },
  amethyst: {
    dark: { bg: '#0e0817', panel: '#181026', panelStrong: '#241838', inputBg: '#120b1d', sheetBg: '#1c122b', muted: '#bfa9dc' },
    light: { bg: '#faf5ff', panel: '#ffffff', panelStrong: '#f3e8ff', inputBg: '#f6effd', sheetBg: '#ffffff', muted: '#584172' },
  },
  amber: {
    dark: { bg: '#110c05', panel: '#1c150a', panelStrong: '#2b2010', inputBg: '#151007', sheetBg: '#20180c', muted: '#cbb896' },
    light: { bg: '#fffbeb', panel: '#ffffff', panelStrong: '#fef3c7', inputBg: '#fef9e7', sheetBg: '#ffffff', muted: '#6b5328' },
  },
  ruby: {
    dark: { bg: '#120707', panel: '#1d0e0e', panelStrong: '#2c1616', inputBg: '#160a0a', sheetBg: '#211010', muted: '#d1a8a8' },
    light: { bg: '#fef2f2', panel: '#ffffff', panelStrong: '#fee2e2', inputBg: '#fff5f5', sheetBg: '#ffffff', muted: '#6b3b3b' },
  },
};

export function buildColors(mode: ThemeMode, accent: AccentPreset, highContrast = false): AppColors {
  const base = mode === 'dark' ? darkColors : lightColors;
  const palette = ACCENT_HEX[accent];
  const surfaces = THEME_SURFACES[accent][mode];

  const primary =
    accent === 'obsidian'
      ? mode === 'dark'
        ? '#fafafa'
        : '#18181b'
      : accent === 'cobalt' && mode === 'light'
        ? '#1d4ed8'
        : palette.primary;

  const onAccent =
    accent === 'obsidian'
      ? mode === 'dark'
        ? '#09090b'
        : '#ffffff'
      : accent === 'cobalt' && mode === 'light'
        ? '#ffffff'
        : palette.onAccent;

  const border = highContrast
    ? mode === 'dark'
      ? 'rgba(255, 255, 255, 0.28)'
      : 'rgba(15, 15, 15, 0.28)'
    : accent === 'glass'
      ? mode === 'dark'
        ? 'rgba(255, 255, 255, 0.22)'
        : 'rgba(15, 23, 42, 0.14)'
      : base.border;

  const borderStrong = highContrast
    ? mode === 'dark'
      ? 'rgba(255, 255, 255, 0.45)'
      : 'rgba(15, 15, 15, 0.45)'
    : accent === 'glass'
      ? mode === 'dark'
        ? 'rgba(255, 255, 255, 0.34)'
        : 'rgba(15, 23, 42, 0.24)'
      : base.borderStrong;

  const tintShadow =
    accent === 'obsidian'
      ? mode === 'dark'
        ? '#000000'
        : '#18181b'
      : primary;

  return {
    ...base,
    bg: surfaces.bg,
    panel: surfaces.panel,
    panelStrong: surfaces.panelStrong,
    inputBg: surfaces.inputBg,
    surfaceContainerLow: surfaces.inputBg,
    surfaceContainer: surfaces.panel,
    surfaceContainerHigh: surfaces.panelStrong,
    outlineVariant: border,
    border,
    borderStrong,
    sheetBg: surfaces.sheetBg,
    text: highContrast ? (mode === 'dark' ? '#ffffff' : '#000000') : base.text,
    muted: highContrast ? (mode === 'dark' ? '#e4e4e7' : '#27272a') : surfaces.muted,
    orange: primary,
    red: palette.secondary,
    onAccent,
    tintShadow,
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
