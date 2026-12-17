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

export interface UserPreferences {
  theme: ThemeMode;
  accent: AccentPreset;
  icon: IconStyle;
  autoCopyCode: boolean;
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
      autoUpdate: true,
      guideDismissed: false,
      customServer: '',
      avatarDataUrl: '',
    });
  }, []);

  return { prefs, update, toggleTheme, reset };
}
