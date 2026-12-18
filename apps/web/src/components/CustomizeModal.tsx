import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { playPingTone } from '../lib/notify';
import type {
  AccentPreset,
  DensityMode,
  IconStyle,
  RadiusStyle,
  TextScale,
  ThemePreference,
  UserPreferences,
} from '../lib/use-preferences';
import { DiceIcon } from './Icons';

interface CustomizeModalProps {
  open: boolean;
  prefs: UserPreferences;
  deviceName: string;
  onDeviceNameChange: (name: string) => void;
  onRandomizeName: () => void;
  visible: boolean;
  onVisibleChange: (visible: boolean) => void;
  canNotify: boolean;
  notifPermission: NotificationPermission | 'unsupported';
  onEnableAlerts: () => void;
  onUpdate: (patch: Partial<UserPreferences>) => void;
  onReset: () => void;
  onClose: () => void;
  canInstall?: boolean;
  onInstallApp?: () => void;
}

type SettingsTab = 'profile' | 'appearance' | 'discovery' | 'network';

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'network', label: 'Network' },
];

const ACCENTS: { id: AccentPreset; label: string; swatch: string }[] = [
  { id: 'ember', label: 'Default Ember', swatch: 'linear-gradient(135deg, #ff6b1a, #dc2626)' },
  { id: 'glass', label: 'Liquid Glass', swatch: 'linear-gradient(135deg, #38bdf8, #0284c7)' },
  { id: 'obsidian', label: 'Obsidian', swatch: 'linear-gradient(135deg, #e4e4e7, #3f3f46)' },
  { id: 'cobalt', label: 'Cobalt Glass', swatch: 'linear-gradient(135deg, #38bdf8, #2563eb)' },
  { id: 'rose', label: 'Midnight Rose', swatch: 'linear-gradient(135deg, #fb7185, #be123c)' },
  { id: 'emerald', label: 'Emerald Nord', swatch: 'linear-gradient(135deg, #10b981, #047857)' },
  { id: 'amethyst', label: 'Amethyst Dusk', swatch: 'linear-gradient(135deg, #9333ea, #6366f1)' },
  { id: 'amber', label: 'Amber Gold', swatch: 'linear-gradient(135deg, #f59e0b, #b45309)' },
  { id: 'ruby', label: 'Ruby Flame', swatch: 'linear-gradient(135deg, #e11d48, #9f1239)' },
];

const AVATAR_PRESETS: { id: string; label: string; glyph: string; c1: string; c2: string }[] = [
  { id: 'flame', label: 'Ember', glyph: '🔥', c1: '#ff6b1a', c2: '#dc2626' },
  { id: 'bolt', label: 'Bolt', glyph: '⚡', c1: '#fbbf24', c2: '#d97706' },
  { id: 'wave', label: 'Cobalt', glyph: '🌊', c1: '#38bdf8', c2: '#2563eb' },
  { id: 'leaf', label: 'Emerald', glyph: '🌿', c1: '#10b981', c2: '#047857' },
  { id: 'gem', label: 'Amethyst', glyph: '💎', c1: '#c084fc', c2: '#7c3aed' },
  { id: 'rose', label: 'Rose', glyph: '🌸', c1: '#fb7185', c2: '#be123c' },
  { id: 'star', label: 'Mono', glyph: '✦', c1: '#52525b', c2: '#18181b' },
  { id: 'initial', label: 'Initial', glyph: 'INITIAL', c1: '#ea580c', c2: '#9a3412' },
];

function renderPresetAvatarPng(glyph: string, c1: string, c2: string, deviceName: string): string {
  const size = 72;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const text = glyph === 'INITIAL' ? (deviceName.trim() || 'L').slice(0, 1).toUpperCase() : glyph;
  ctx.fillStyle = '#ffffff';
  ctx.font = glyph === 'INITIAL' ? 'bold 34px system-ui, sans-serif' : '32px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, size / 2, size / 2 + 2);
  return canvas.toDataURL('image/png');
}

const RADII: { id: RadiusStyle; label: string }[] = [
  { id: 'sharp', label: 'Sharp' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'pill', label: 'Pill' },
];

const TEXT_SCALES: { id: TextScale; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'large', label: 'Large' },
];

const THEMES: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
];

const DENSITIES: { id: DensityMode; label: string }[] = [
  { id: 'comfortable', label: 'Comfortable' },
  { id: 'compact', label: 'Compact' },
];

function resizeAvatarToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 72;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas unavailable'));
          return;
        }
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const sx = (img.naturalWidth - side) / 2;
        const sy = (img.naturalHeight - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not load image'));
    };
    img.src = url;
  });
}

export function BrandIcon({ style, size = 38 }: { style: IconStyle; size?: number }) {
  const gradId = useId();
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" width={size} height={size} aria-hidden>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--orange)" />
          <stop offset="1" stopColor="var(--red)" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${gradId})`} />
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
  onRandomizeName,
  visible,
  onVisibleChange,
  canNotify,
  notifPermission,
  onEnableAlerts,
  onUpdate,
  onReset,
  onClose,
  canInstall = false,
  onInstallApp,
}: CustomizeModalProps) {
  const [tab, setTab] = useState<SettingsTab>('profile');
  const [serverDraft, setServerDraft] = useState(prefs.customServer);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const serverTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setServerDraft(prefs.customServer);
  }, [prefs.customServer, open]);

  useEffect(() => {
    return () => {
      if (serverTimerRef.current) window.clearTimeout(serverTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (serverTimerRef.current) {
          window.clearTimeout(serverTimerRef.current);
          serverTimerRef.current = null;
          if (serverDraft !== prefs.customServer) {
            onUpdate({ customServer: serverDraft });
          }
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onUpdate, open, prefs.customServer, serverDraft]);

  if (!open) return null;

  const handleClose = () => {
    if (serverTimerRef.current) {
      window.clearTimeout(serverTimerRef.current);
      serverTimerRef.current = null;
      if (serverDraft !== prefs.customServer) {
        onUpdate({ customServer: serverDraft });
      }
    }
    onClose();
  };

  const handleAvatarPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAvatarError(null);
    try {
      const dataUrl = await resizeAvatarToDataUrl(file);
      onUpdate({ avatarDataUrl: dataUrl });
    } catch {
      setAvatarError('Could not read that image. Try a PNG or JPG.');
    }
  };

  return (
    <div
      className="overlay fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <div className="sheet sheet-lg">
        <div className="row-head">
          <div>
            <span className="eyebrow">Settings</span>
            <h2 id="customize-title">Preferences &amp; profile</h2>
          </div>
          <button type="button" className="btn ghost btn-sm" onClick={handleClose}>
            Done
          </button>
        </div>

        <div className="settings-tabs" role="tablist" aria-label="Settings categories">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`settings-tab ${tab === item.id ? 'is-active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="pref-sections">
          {tab === 'profile' && (
            <div className="pref-panel fade-in">
              <div className="avatar-editor">
                <div className="avatar-preview-wrap">
                  {prefs.avatarDataUrl ? (
                    <img
                      src={prefs.avatarDataUrl}
                      alt="Your profile"
                      className="avatar-preview-img"
                    />
                  ) : (
                    <span className="avatar-preview-fallback">
                      {(deviceName || 'Y').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="avatar-editor-meta">
                  <div className="pref-toggle-title">Profile picture</div>
                  <div className="pref-toggle-hint">
                    Stored only on this device. Shown on your header and radar beacon.
                  </div>
                  <div className="avatar-editor-actions">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => void handleAvatarPick(e)}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {prefs.avatarDataUrl ? 'Change photo' : 'Upload photo'}
                    </button>
                    {prefs.avatarDataUrl && (
                      <button
                        type="button"
                        className="btn ghost btn-sm"
                        onClick={() => onUpdate({ avatarDataUrl: '' })}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {avatarError && <div className="pref-error">{avatarError}</div>}
                </div>
              </div>

              <div className="pref-group">
                <span className="pref-label">Built-in avatar presets</span>
                <div className="avatar-preset-grid" role="group" aria-label="Built-in avatar presets">
                  {AVATAR_PRESETS.map((preset) => {
                    const labelText =
                      preset.glyph === 'INITIAL'
                        ? (deviceName.trim() || 'L').slice(0, 1).toUpperCase()
                        : preset.glyph;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className="avatar-preset-btn"
                        style={{ background: `linear-gradient(135deg, ${preset.c1}, ${preset.c2})` }}
                        onClick={() => {
                          const dataUrl = renderPresetAvatarPng(
                            preset.glyph,
                            preset.c1,
                            preset.c2,
                            deviceName,
                          );
                          if (dataUrl) onUpdate({ avatarDataUrl: dataUrl });
                        }}
                        aria-label={`Use ${preset.label} avatar`}
                        title={preset.label}
                      >
                        {labelText}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pref-group">
                <label className="inline-field">
                  <span>Device name</span>
                  <div className="name-input-row">
                    <input
                      type="text"
                      value={deviceName}
                      maxLength={32}
                      placeholder="e.g. Ember Fox"
                      onChange={(event) => onDeviceNameChange(event.target.value)}
                    />
                    <button
                      type="button"
                      className="dice-btn"
                      onClick={onRandomizeName}
                      aria-label="Randomize device name"
                      title="Randomize device name"
                    >
                      <DiceIcon size={18} />
                    </button>
                  </div>
                </label>
              </div>
            </div>
          )}

          {tab === 'appearance' && (
            <div className="pref-panel fade-in">
              <div className="pref-mini-app" aria-label="Live theme preview">
                <div className="pref-mini-header">
                  <div className="pref-mini-brand">
                    {prefs.avatarDataUrl ? (
                      <img src={prefs.avatarDataUrl} alt="" className="pref-mini-avatar" />
                    ) : (
                      <BrandIcon style={prefs.icon} size={26} />
                    )}
                    <div>
                      <div className="pref-mini-title">{deviceName || 'Your device'}</div>
                      <div className="pref-mini-sub">
                        {ACCENTS.find((a) => a.id === prefs.accent)?.label} ·{' '}
                        {prefs.themeMode === 'system'
                          ? `System (${prefs.theme})`
                          : prefs.theme === 'dark'
                            ? 'Dark'
                            : 'Light'}{' '}
                        · {prefs.density === 'compact' ? 'Compact' : 'Comfortable'}
                      </div>
                    </div>
                  </div>
                  <span className="pref-mini-pill">Preview</span>
                </div>

                <div className="pref-mini-body">
                  <div className="pref-mini-card">
                    <span className="pref-mini-card-label">Direct P2P ready</span>
                    <span className="pref-mini-btn">Send files</span>
                  </div>
                  <div className="pref-mini-bubble">
                    <span>Ready to drop!</span>
                  </div>
                </div>
              </div>

              <div className="pref-group">
                <span className="pref-label">Theme mode</span>
                <div className="theme-segment" role="group" aria-label="Theme mode">
                  {THEMES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`theme-seg-btn ${prefs.themeMode === item.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ themeMode: item.id })}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pref-group">
                <span className="pref-label">Layout density</span>
                <div className="theme-segment" role="group" aria-label="Layout density">
                  {DENSITIES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`theme-seg-btn ${prefs.density === item.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ density: item.id })}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pref-group">
                <span className="pref-label">Corner style</span>
                <div className="theme-segment" role="group" aria-label="Corner style">
                  {RADII.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`theme-seg-btn ${prefs.radiusStyle === item.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ radiusStyle: item.id })}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pref-group">
                <span className="pref-label">Text scale</span>
                <div className="theme-segment" role="group" aria-label="Text scale">
                  {TEXT_SCALES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`theme-seg-btn ${prefs.textScale === item.id ? 'is-active' : ''}`}
                      onClick={() => onUpdate({ textScale: item.id })}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">High contrast</div>
                  <div className="pref-toggle-hint">
                    Strengthen card borders and muted text contrast across all themes.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.highContrast}
                  aria-label="High contrast"
                  className={`switch ${prefs.highContrast ? 'is-on' : ''}`}
                  onClick={() => onUpdate({ highContrast: !prefs.highContrast })}
                >
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                </button>
              </div>

              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">Reduced motion</div>
                  <div className="pref-toggle-hint">
                    Minimize animations and transitions across the app.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.reducedMotion}
                  aria-label="Reduced motion"
                  className={`switch ${prefs.reducedMotion ? 'is-on' : ''}`}
                  onClick={() => onUpdate({ reducedMotion: !prefs.reducedMotion })}
                >
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                </button>
              </div>

              <div className="pref-group">
                <div className="pref-label-row">
                  <span className="pref-label">App theme &amp; icon</span>
                  <span className="pref-sub-note">Updates theme &amp; app icon</span>
                </div>
                <div className="theme-grid">
                  {ACCENTS.map((item) => {
                    const active = prefs.accent === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`theme-tile ${active ? 'is-active' : ''}`}
                        onClick={() => onUpdate({ accent: item.id })}
                      >
                        <span
                          className="theme-tile-orb"
                          style={{ background: item.swatch }}
                          aria-hidden
                        />
                        <span className="theme-tile-label">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'discovery' && (
            <div className="pref-panel fade-in">
              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">Visible on nearby radar</div>
                  <div className="pref-toggle-hint">
                    Allow nearby devices to discover you and request drops or join rooms.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={visible}
                  aria-label="Visible on nearby radar"
                  className={`switch ${visible ? 'is-on' : ''}`}
                  onClick={() => onVisibleChange(!visible)}
                >
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                </button>
              </div>

              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">Auto-accept from paired device</div>
                  <div className="pref-toggle-hint">
                    Automatically accept incoming file transfers while connected in a room.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.autoAccept}
                  aria-label="Auto-accept from paired device"
                  className={`switch ${prefs.autoAccept ? 'is-on' : ''}`}
                  onClick={() => onUpdate({ autoAccept: !prefs.autoAccept })}
                >
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                </button>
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
                  aria-label="Auto-copy room code"
                  className={`switch ${prefs.autoCopyCode ? 'is-on' : ''}`}
                  onClick={() => onUpdate({ autoCopyCode: !prefs.autoCopyCode })}
                >
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                </button>
              </div>

              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">Notification sound</div>
                  <div className="pref-toggle-hint">
                    Play a subtle chime for incoming drops, requests, and chat messages.
                  </div>
                </div>
                <div className="row-head-actions">
                  <button
                    type="button"
                    className="btn ghost btn-sm"
                    onClick={() => playPingTone()}
                  >
                    Test chime
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.soundEnabled}
                    aria-label="Notification sound"
                    className={`switch ${prefs.soundEnabled ? 'is-on' : ''}`}
                    onClick={() => onUpdate({ soundEnabled: !prefs.soundEnabled })}
                  >
                    <span className="switch-track">
                      <span className="switch-thumb" />
                    </span>
                  </button>
                </div>
              </div>

              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">Floating Quick-Drop widget</div>
                  <div className="pref-toggle-hint">
                    Keep a compact floating pill in the corner for 1-click drop, scan, and code copy.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.widgetEnabled}
                  aria-label="Floating Quick-Drop widget"
                  className={`switch ${prefs.widgetEnabled ? 'is-on' : ''}`}
                  onClick={() => onUpdate({ widgetEnabled: !prefs.widgetEnabled })}
                >
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                </button>
              </div>

              {canInstall && onInstallApp && (
                <div className="pref-toggle-row">
                  <div>
                    <div className="pref-toggle-title">Install / Pin as Widget</div>
                    <div className="pref-toggle-hint">
                      Install LocalDrop as a standalone app with Create &amp; Scan shortcuts.
                    </div>
                  </div>
                  <button type="button" className="btn primary btn-sm" onClick={onInstallApp}>
                    Install
                  </button>
                </div>
              )}

              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">Quick-start guide</div>
                  <div className="pref-toggle-hint">
                    Show the 3-step pairing walkthrough on the home screen.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!prefs.guideDismissed}
                  aria-label="Show quick-start guide"
                  className={`switch ${!prefs.guideDismissed ? 'is-on' : ''}`}
                  onClick={() => onUpdate({ guideDismissed: !prefs.guideDismissed })}
                >
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                </button>
              </div>
            </div>
          )}

          {tab === 'network' && (
            <div className="pref-panel fade-in">
              <div className="pref-group">
                <span className="pref-label">Built-in avatar presets</span>
                <div className="avatar-preset-grid" role="group" aria-label="Built-in avatar presets">
                  {AVATAR_PRESETS.map((preset) => {
                    const labelText =
                      preset.glyph === 'INITIAL'
                        ? (deviceName.trim() || 'L').slice(0, 1).toUpperCase()
                        : preset.glyph;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className="avatar-preset-btn"
                        style={{ background: `linear-gradient(135deg, ${preset.c1}, ${preset.c2})` }}
                        onClick={() => {
                          const dataUrl = renderPresetAvatarPng(
                            preset.glyph,
                            preset.c1,
                            preset.c2,
                            deviceName,
                          );
                          if (dataUrl) onUpdate({ avatarDataUrl: dataUrl });
                        }}
                        aria-label={`Use ${preset.label} avatar`}
                        title={preset.label}
                      >
                        {labelText}
                      </button>
                    );
                  })}
                </div>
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

              {canNotify && (
                <div className="pref-toggle-row">
                  <div>
                    <div className="pref-toggle-title">Desktop notifications</div>
                    <div className="pref-toggle-hint">
                      {notifPermission === 'granted'
                        ? 'Enabled for incoming drops and join requests.'
                        : notifPermission === 'denied'
                          ? 'Blocked in browser site settings.'
                          : 'Get alerted when someone requests a drop.'}
                    </div>
                  </div>
                  {notifPermission !== 'granted' && notifPermission !== 'denied' && (
                    <button type="button" className="btn btn-sm" onClick={onEnableAlerts}>
                      Enable
                    </button>
                  )}
                </div>
              )}

              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">Auto-update</div>
                  <div className="pref-toggle-hint">
                    Automatically check for and load the latest web app updates.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.autoUpdate}
                  aria-label="Auto-update"
                  className={`switch ${prefs.autoUpdate ? 'is-on' : ''}`}
                  onClick={() => onUpdate({ autoUpdate: !prefs.autoUpdate })}
                >
                  <span className="switch-track">
                    <span className="switch-thumb" />
                  </span>
                </button>
              </div>

              <div className="pref-toggle-row">
                <div>
                  <div className="pref-toggle-title">Reset preferences</div>
                  <div className="pref-toggle-hint">
                    Restore default theme, icon, server, and clear your stored profile photo.
                  </div>
                </div>
                <button type="button" className="btn ghost btn-sm" onClick={onReset}>
                  Reset all
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
