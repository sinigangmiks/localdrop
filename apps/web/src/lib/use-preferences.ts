import { useCallback, useEffect, useState } from 'react';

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

const ACCENT_FAVICON_COLORS: Record<AccentPreset, [string, string]> = {
  ember: ['#ff6b1a', '#dc2626'],
  solar: ['#fb923c', '#c2410c'],
  crimson: ['#ef4444', '#7f1009'],
  glass: ['#38bdf8', '#4f46e5'],
  monochrome: ['#fafafa', '#27272a'],
  aurora: ['#10b981', '#0284c7'],
  cyber: ['#ec4899', '#7c3aed'],
  sunset: ['#fb7185', '#e11d48'],
};

export interface UserPreferences {
  version: number;
  themeMode: ThemePreference;
  theme: ThemeMode;
  accent: AccentPreset;
  icon: IconStyle;
  density: DensityMode;
  soundEnabled: boolean;
  reducedMotion: boolean;
  widgetEnabled: boolean;
  autoCopyCode: boolean;
  autoAccept: boolean;
  autoUpdate: boolean;
  guideDismissed: boolean;
  customServer: string;
  avatarDataUrl: string;
}

const STORAGE_KEY = 'localdrop.prefs.v2';
const LEGACY_STORAGE_KEY = 'localdrop.prefs.v1';

function detectSystemTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

function resolveTheme(mode: ThemePreference): ThemeMode {
  return mode === 'system' ? detectSystemTheme() : mode;
}

function sanitizePrefs(parsed: Partial<UserPreferences>, fallback: UserPreferences): UserPreferences {
  const themeMode: ThemePreference =
    parsed.themeMode === 'system' || parsed.themeMode === 'dark' || parsed.themeMode === 'light'
      ? parsed.themeMode
      : parsed.theme === 'light' || parsed.theme === 'dark'
        ? parsed.theme
        : fallback.themeMode;

  return {
    version: 2,
    themeMode,
    theme: resolveTheme(themeMode),
    accent:
      parsed.accent === 'ember' ||
      parsed.accent === 'solar' ||
      parsed.accent === 'crimson' ||
      parsed.accent === 'glass' ||
      parsed.accent === 'monochrome' ||
      parsed.accent === 'aurora' ||
      parsed.accent === 'cyber' ||
      parsed.accent === 'sunset'
        ? parsed.accent
        : fallback.accent,
    icon:
      parsed.icon === 'arrows' ||
      parsed.icon === 'bolt' ||
      parsed.icon === 'orb' ||
      parsed.icon === 'pulse'
        ? parsed.icon
        : fallback.icon,
    density: parsed.density === 'compact' || parsed.density === 'comfortable' ? parsed.density : fallback.density,
    soundEnabled: parsed.soundEnabled !== undefined ? Boolean(parsed.soundEnabled) : fallback.soundEnabled,
    reducedMotion: Boolean(parsed.reducedMotion),
    widgetEnabled: parsed.widgetEnabled !== undefined ? Boolean(parsed.widgetEnabled) : fallback.widgetEnabled,
    autoCopyCode: Boolean(parsed.autoCopyCode),
    autoAccept: Boolean(parsed.autoAccept),
    autoUpdate: parsed.autoUpdate !== undefined ? Boolean(parsed.autoUpdate) : true,
    guideDismissed: Boolean(parsed.guideDismissed),
    customServer: typeof parsed.customServer === 'string' ? parsed.customServer.slice(0, 120) : '',
    avatarDataUrl:
      typeof parsed.avatarDataUrl === 'string' && parsed.avatarDataUrl.startsWith('data:image/')
        ? parsed.avatarDataUrl.slice(0, 150_000)
        : '',
  };
}

function loadPreferences(): UserPreferences {
  const fallback: UserPreferences = {
    version: 2,
    themeMode: 'system',
    theme: detectSystemTheme(),
    accent: 'ember',
    icon: 'arrows',
    density: 'comfortable',
    soundEnabled: true,
    reducedMotion: false,
    widgetEnabled: true,
    autoCopyCode: false,
    autoAccept: false,
    autoUpdate: true,
    guideDismissed: false,
    customServer: '',
    avatarDataUrl: '',
  };
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      return sanitizePrefs(JSON.parse(rawV2) as Partial<UserPreferences>, fallback);
    }
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const migrated = sanitizePrefs(JSON.parse(rawV1) as Partial<UserPreferences>, fallback);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function usePreferences() {
  const [prefs, setPrefs] = useState<UserPreferences>(loadPreferences);

  useEffect(() => {
    if (prefs.themeMode !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => {
      const nextTheme = mq.matches ? 'light' : 'dark';
      setPrefs((current) =>
        current.themeMode === 'system' && current.theme !== nextTheme
          ? { ...current, theme: nextTheme }
          : current,
      );
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [prefs.themeMode]);

  useEffect(() => {
    const resolved = resolveTheme(prefs.themeMode);
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.accent = prefs.accent;
    root.dataset.density = prefs.density;
    root.dataset.motion = prefs.reducedMotion ? 'reduced' : 'full';
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...prefs, theme: resolved }));
    } catch {
      // Ignore storage restrictions.
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'light' ? '#fff8f4' : '#0c0807');

    const [c1, c2] = ACCENT_FAVICON_COLORS[prefs.accent];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="64" height="64" rx="18" fill="url(#g)"/><path d="M18 25h20l-5-5 4-4 12 13-12 13-4-4 5-5H18z" fill="#fff"/><path d="M46 41H26l5 5-4 4-12-13 12-13 4 4-5 5h20z" fill="#fff" opacity=".58"/></svg>`;
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) {
      link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    }
  }, [prefs]);

  const update = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((current) => {
      const nextMode = patch.themeMode ?? (patch.theme ? patch.theme : current.themeMode);
      return {
        ...current,
        ...patch,
        themeMode: nextMode,
        theme: resolveTheme(nextMode),
      };
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setPrefs((current) => {
      const nextTheme: ThemeMode = current.theme === 'dark' ? 'light' : 'dark';
      return { ...current, themeMode: nextTheme, theme: nextTheme };
    });
  }, []);

  const reset = useCallback(() => {
    setPrefs({
      version: 2,
      themeMode: 'system',
      theme: detectSystemTheme(),
      accent: 'ember',
      icon: 'arrows',
      density: 'comfortable',
      soundEnabled: true,
      reducedMotion: false,
      widgetEnabled: true,
      autoCopyCode: false,
      autoAccept: false,
      autoUpdate: true,
      guideDismissed: false,
      customServer: '',
      avatarDataUrl: '',
    });
  }, []);

  return { prefs, update, toggleTheme, reset };
}
