import { useEffect, useRef, useState } from 'react';
import type { AccentPreset, IconStyle, ThemeMode, UserPreferences } from '../lib/use-preferences';

interface CustomizeModalProps {
  open: boolean;
  prefs: UserPreferences;
  deviceName: string;
  onDeviceNameChange: (name: string) => void;
  onUpdate: (patch: Partial<UserPreferences>) => void;
  onClose: () => void;
}

const ACCENTS: { id: AccentPreset; label: string; swatch: string }[] = [
  { id: 'ember', label: 'Default', swatch: 'linear-gradient(135deg, #ff6b1a, #dc2626)' },
  { id: 'monochrome', label: 'Monochrome', swatch: 'linear-gradient(135deg, #fafafa, #d4d4d8)' },
  { id: 'glass', label: 'Liquid Glass', swatch: 'linear-gradient(135deg, #38bdf8, #4f46e5)' },
  { id: 'crimson', label: 'Crimson', swatch: 'linear-gradient(135deg, #ef4444, #7f1009)' },
  { id: 'solar', label: 'Solar Flare', swatch: 'linear-gradient(135deg, #fb923c, #c2410c)' },
];

const ICONS: { id: IconStyle; label: string; glyph: string }[] = [
  { id: 'arrows', label: 'Transfer', glyph: '⇄' },
  { id: 'bolt', label: 'Flash', glyph: '⚡' },
  { id: 'orb', label: 'Beacon', glyph: '◉' },
  { id: 'pulse', label: 'Wave', glyph: '◈' },
];

const THEMES: { id: ThemeMode; label: string }[] = [
  { id: 'dark', label: '🌙 Dark' },
  { id: 'light', label: '☀ Light' },
];

export function BrandIcon({ style, size = 38 }: { style: IconStyle; size?: number }) {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      <defs>
        <linearGradient id="brand-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--orange)" />
          <stop offset="1" stopColor="var(--red)" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#brand-gradient)" />
      {style === 'arrows' && (
        <>
          <path d="M18 25h20l-5-5 4-4 12 13-12 13-4-4 5-5H18z" fill="#ffffff" />
          <path d="M46 41H26l5 5-4 4-12-13 12-13 4 4-5 5h20z" fill="#ffffff" opacity="0.58" />
        </>
      )}
      {style === 'bolt' && (
        <path d="M35 12L17 35h13l-3 17 20-25H34z" fill="#ffffff" />
      )}
      {style === 'orb' && (
        <>
          <circle cx="32" cy="32" r="16" fill="none" stroke="#ffffff" strokeWidth="4" opacity="0.45" />
          <circle cx="32" cy="32" r="7" fill="#ffffff" />
        </>
      )}
      {style === 'pulse' && (
        <path
          d="M12 34h10l5-14 8 26 6-16 4 4h7"
          fill="none"
          stroke="#ffffff"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function CustomizeModal({
  open,
  prefs,
  deviceName,
  onDeviceNameChange,
  onUpdate,
  onClose,
}: CustomizeModalProps) {
  const [serverDraft, setServerDraft] = useState(prefs.customServer);
  const serverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setServerDraft(prefs.customServer);
  }, [prefs.customServer, open]);

  useEffect(() => {
    return () => {
      if (serverTimerRef.current) window.clearTimeout(serverTimerRef.current);
    };
  }, []);

  if (!open) return null;

  return (
    <div
      className="overlay fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet sheet-lg">
        <div className="row-head">
          <div>
            <span className="eyebrow">Personalize</span>
            <h2 id="customize-title">Appearance &amp; preferences</h2>
          </div>
          <button type="button" className="btn ghost btn-sm" onClick={onClose}>
            Done
          </button>
        </div>

        <div className="pref-stack">
          <div className="pref-group">
            <span className="pref-label">Theme mode</span>
            <div className="seg-row">
              {THEMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`seg-btn ${prefs.theme === item.id ? 'is-selected' : ''}`}
                  onClick={() => onUpdate({ theme: item.id })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pref-group">
            <span className="pref-label">Theme &amp; icon preview</span>
            <div className="icon-preview-strip">
              {ACCENTS.map((item) => {
                const selected = prefs.accent === item.id;
                const ink = item.id === 'monochrome' ? '#111111' : '#ffffff';
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`icon-preview-btn ${selected ? 'is-selected' : ''}`}
                    onClick={() => onUpdate({ accent: item.id })}
                  >
                    <span className="icon-preview-tile" style={{ background: item.swatch, color: ink }}>
                      {ICONS.find((i) => i.id === prefs.icon)?.glyph ?? '⇄'}
                    </span>
                    <span className="icon-preview-label">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pref-group">
            <span className="pref-label">App icon badge</span>
            <div className="seg-row">
              {ICONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`seg-btn ${prefs.icon === item.id ? 'is-selected' : ''}`}
                  onClick={() => onUpdate({ icon: item.id })}
                >
                  <span aria-hidden>{item.glyph}</span>
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pref-group">
            <label className="inline-field">
              <span>Device name</span>
              <input
                type="text"
                value={deviceName}
                maxLength={32}
                placeholder="e.g. Alex’s Laptop"
                onChange={(event) => onDeviceNameChange(event.target.value)}
              />
            </label>
          </div>

          <div className="pref-group">
            <label className="inline-field">
              <span>Offline / LAN signaling server (optional)</span>
              <input
                type="text"
                value={serverDraft}
                maxLength={120}
                placeholder="Leave blank for default, or enter 192.168.1.20:9000"
                onChange={(event) => {
                  const next = event.target.value;
                  setServerDraft(next);
                  if (serverTimerRef.current) window.clearTimeout(serverTimerRef.current);
                  serverTimerRef.current = window.setTimeout(() => {
                    onUpdate({ customServer: next });
                  }, 700);
                }}
                onBlur={() => {
                  if (serverTimerRef.current) {
                    window.clearTimeout(serverTimerRef.current);
                    serverTimerRef.current = null;
                  }
                  if (serverDraft !== prefs.customServer) {
                    onUpdate({ customServer: serverDraft });
                  }
                }}
              />
            </label>
          </div>

          <div className="pref-toggle-row">
            <div>
              <div className="pref-toggle-title">Auto-copy room code</div>
              <div className="pref-toggle-hint">
                Automatically copy the 6-character code when creating a drop.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.autoCopyCode}
              className={`switch ${prefs.autoCopyCode ? 'is-on' : ''}`}
              onClick={() => onUpdate({ autoCopyCode: !prefs.autoCopyCode })}
            >
              <span className="switch-thumb" />
            </button>
          </div>

          {prefs.guideDismissed && (
            <button
              type="button"
              className="btn ghost wide"
              onClick={() => {
                onUpdate({ guideDismissed: false });
                onClose();
              }}
            >
              Show quick-start guide again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
