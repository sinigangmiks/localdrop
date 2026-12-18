import { useCallback, useEffect, useState } from 'react';

export type ThemeMode = 'dark' | 'light';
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
  theme: ThemeMode;
  accent: AccentPreset;
  icon: IconStyle;
  autoCopyCode: boolean;
  autoAccept: boolean;
  autoUpdate: boolean;
  guideDismissed: boolean;
  customServer: string;
  avatarDataUrl: string;
}

const STORAGE_KEY = 'localdrop.prefs.v1';

function detectTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

function loadPreferences(): UserPreferences {
  const fallback: UserPreferences = {
    theme: detectTheme(),
    accent: 'ember',
    icon: 'arrows',
    autoCopyCode: false,
    autoAccept: false,
    autoUpdate: true,
    guideDismissed: false,
    customServer: '',
    avatarDataUrl: '',
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : fallback.theme,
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
  } catch {
    return fallback;
  }
}

export function usePreferences() {
  const [prefs, setPrefs] = useState<UserPreferences>(loadPreferences);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = prefs.theme;
    root.dataset.accent = prefs.accent;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage restrictions.
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', prefs.theme === 'light' ? '#fff7f2' : '#0f0a09');

    const [c1, c2] = ACCENT_FAVICON_COLORS[prefs.accent];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="64" height="64" rx="18" fill="url(#g)"/><path d="M18 25h20l-5-5 4-4 12 13-12 13-4-4 5-5H18z" fill="#fff"/><path d="M46 41H26l5 5-4 4-12-13 12-13 4 4-5 5h20z" fill="#fff" opacity=".58"/></svg>`;
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) {
      link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    }
  }, [prefs]);

  const update = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((current) => ({ ...current, ...patch }));
  }, []);

  const toggleTheme = useCallback(() => {
    setPrefs((current) => ({ ...current, theme: current.theme === 'dark' ? 'light' : 'dark' }));
  }, []);

  const reset = useCallback(() => {
    setPrefs({
      theme: detectTheme(),
      accent: 'ember',
      icon: 'arrows',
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
