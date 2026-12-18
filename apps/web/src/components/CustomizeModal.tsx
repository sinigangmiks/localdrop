import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { resolveAvatarSrc } from '../lib/avatar-cache';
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
import type { WebUpdateStatus } from '../lib/use-web-update';
import { DiceIcon, NetworkIcon, PaletteIcon, RadarIcon, RefreshIcon, UserIcon } from './Icons';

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
  updateStatus?: WebUpdateStatus;
  updateAvailable?: boolean;
  lastChecked?: string | null;
  onCheckUpdates?: () => void;
  onRefreshApp?: () => void;
}

type SettingsTab = 'profile' | 'appearance' | 'sharing' | 'network';

const TABS: {
  id: SettingsTab;
  label: string;
  subtitle: string;
  renderIcon: () => ReactNode;
}[] = [
  {
    id: 'profile',
    label: 'Profile',
    subtitle: 'Avatar & name',
    renderIcon: () => <UserIcon size={17} />,
  },
  {
    id: 'appearance',
    label: 'Appearance',
    subtitle: 'Theme & layout',
    renderIcon: () => <PaletteIcon size={17} />,
  },
  {
    id: 'sharing',
    label: 'Sharing',
    subtitle: 'Radar & alerts',
    renderIcon: () => <RadarIcon size={17} />,
  },
  {
    id: 'network',
    label: 'Network',
    subtitle: 'Server & reset',
    renderIcon: () => <NetworkIcon size={17} />,
  },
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

const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024;

function exportCanvasAvatar(canvas: HTMLCanvasElement): string {
  const webp = canvas.toDataURL('image/webp', 0.85);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function resizeAvatarToDataUrl(file: File): Promise<string> {
  const size = 192;
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        resizeWidth: 384,
        resizeHeight: 384,
        resizeQuality: 'high',
      });
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        const side = Math.min(bitmap.width, bitmap.height);
        const sx = (bitmap.width - side) / 2;
        const sy = (bitmap.height - side) / 2;
        ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
        return exportCanvasAvatar(canvas);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to HTMLImageElement decoding.
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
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
        resolve(exportCanvasAvatar(canvas));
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

function SettingSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="setting-section">
      <div className="setting-section-head">
        <h3>{title}</h3>
        {description ? <p>{description}</p> : null}
      </div>
      <div className="setting-card">{children}</div>
    </section>
  );
}

function SettingSwitchRow({
  title,
  hint,
  checked,
  onToggle,
  extra,
}: {
  title: string;
  hint: string;
  checked: boolean;
  onToggle: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="setting-row">
      <div className="setting-row-copy">
        <div className="pref-toggle-title">{title}</div>
        <div className="pref-toggle-hint">{hint}</div>
      </div>
      <div className="row-head-actions">
        {extra}
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          className={`switch ${checked ? 'is-on' : ''}`}
          onClick={onToggle}
        >
          <span className="switch-track">
            <span className="switch-thumb" />
          </span>
        </button>
      </div>
    </div>
  );
}

function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="setting-control-block">
      <span className="pref-label">{label}</span>
      <div
        className="theme-segment"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        role="group"
        aria-label={label}
      >
        {options.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`theme-seg-btn ${value === item.id ? 'is-active' : ''}`}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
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
  updateStatus = 'idle',
  updateAvailable = false,
  lastChecked = null,
  onCheckUpdates,
  onRefreshApp,
}: CustomizeModalProps) {
  const [tab, setTab] = useState<SettingsTab>('profile');
  const [serverDraft, setServerDraft] = useState(prefs.customServer);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const serverTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setServerDraft(prefs.customServer);
    if (!open) setConfirmReset(false);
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
    if (file.size > MAX_AVATAR_FILE_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      setAvatarError(`Photo is ${mb} MB — please pick an image up to 5 MB.`);
      return;
    }
    setAvatarBusy(true);
    try {
      const dataUrl = await resizeAvatarToDataUrl(file);
      onUpdate({ avatarDataUrl: dataUrl });
    } catch {
      setAvatarError('Could not read that image. Try a PNG, JPG, or WebP.');
    } finally {
      setAvatarBusy(false);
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
      <div className="sheet sheet-lg settings-modal">
        <div className="settings-header row-head">
          <div>
            <span className="eyebrow">Settings</span>
            <h2 id="customize-title">Preferences &amp; profile</h2>
          </div>
          <button type="button" className="btn ghost btn-sm" onClick={handleClose}>
            Done
          </button>
        </div>

        <div className="settings-shell">
          <nav className="settings-nav" role="tablist" aria-label="Settings categories">
            {TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`settings-nav-btn ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    setTab(item.id);
                    setConfirmReset(false);
                  }}
                >
                  <span className="settings-nav-icon">{item.renderIcon()}</span>
                  <span className="settings-nav-text">
                    <span className="settings-nav-title">{item.label}</span>
                    <span className="settings-nav-sub">{item.subtitle}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="settings-content">
            {tab === 'profile' && (
              <div className="pref-panel fade-in">
                <SettingSection
                  title="Avatar &amp; beacon"
                  description="Stored only on this device. Shared with nearby peers on radar and room chat."
                >
                  <div className="setting-row-block">
                    <div className="avatar-editor-bare">
                      <div className="avatar-preview-wrap">
                        {prefs.avatarDataUrl ? (
                          <img
                            src={resolveAvatarSrc(prefs.avatarDataUrl)}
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
                        <div className="pref-toggle-hint">Up to 5 MB · Stored locally and shared via P2P cache.</div>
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
                            disabled={avatarBusy}
                            onClick={() => fileInputRef.current?.click()}
                          >
                            {avatarBusy ? 'Processing…' : prefs.avatarDataUrl ? 'Change photo' : 'Upload photo'}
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
                  </div>

                  <div className="setting-row-block">
                    <span className="pref-label">Built-in presets</span>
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
                </SettingSection>

                <SettingSection
                  title="Device identity"
                  description="Broadcast name visible on the nearby radar and participant list."
                >
                  <div className="setting-row-block">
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
                </SettingSection>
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
                    <span className="pref-mini-pill">Live preview</span>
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

                <SettingSection
                  title="Theme &amp; color"
                  description="Choose surface brightness and accent palette across the app."
                >
                  <div className="setting-row-block">
                    <SegmentedControl
                      label="Theme mode"
                      options={THEMES}
                      value={prefs.themeMode}
                      onChange={(themeMode) => onUpdate({ themeMode })}
                    />
                  </div>
                  <div className="setting-row-block">
                    <div className="pref-label-row">
                      <span className="pref-label">Color theme &amp; app icon</span>
                      <span className="pref-sub-note">Applies to theme &amp; icon</span>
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
                </SettingSection>

                <SettingSection title="Layout &amp; shape">
                  <div className="setting-row-block">
                    <SegmentedControl
                      label="Layout density"
                      options={DENSITIES}
                      value={prefs.density}
                      onChange={(density) => onUpdate({ density })}
                    />
                  </div>
                  <div className="setting-row-block">
                    <SegmentedControl
                      label="Corner style"
                      options={RADII}
                      value={prefs.radiusStyle}
                      onChange={(radiusStyle) => onUpdate({ radiusStyle })}
                    />
                  </div>
                </SettingSection>

                <SettingSection title="Accessibility &amp; readability">
                  <div className="setting-row-block">
                    <SegmentedControl
                      label="Text scale"
                      options={TEXT_SCALES}
                      value={prefs.textScale}
                      onChange={(textScale) => onUpdate({ textScale })}
                    />
                  </div>
                  <SettingSwitchRow
                    title="High contrast"
                    hint="Strengthen card borders and muted text contrast across all themes."
                    checked={prefs.highContrast}
                    onToggle={() => onUpdate({ highContrast: !prefs.highContrast })}
                  />
                  <SettingSwitchRow
                    title="Reduced motion"
                    hint="Minimize animations and transitions across the app."
                    checked={prefs.reducedMotion}
                    onToggle={() => onUpdate({ reducedMotion: !prefs.reducedMotion })}
                  />
                </SettingSection>
              </div>
            )}

            {tab === 'sharing' && (
              <div className="pref-panel fade-in">
                <SettingSection
                  title="Radar &amp; transfer automation"
                  description="Control how nearby peers find you and how incoming drops behave."
                >
                  <SettingSwitchRow
                    title="Visible on nearby radar"
                    hint="Allow nearby devices to discover you and request drops or join rooms."
                    checked={visible}
                    onToggle={() => onVisibleChange(!visible)}
                  />
                  <SettingSwitchRow
                    title="Auto-accept from paired device"
                    hint="Automatically accept incoming file transfers while connected in a room."
                    checked={prefs.autoAccept}
                    onToggle={() => onUpdate({ autoAccept: !prefs.autoAccept })}
                  />
                  <SettingSwitchRow
                    title="Auto-copy room code"
                    hint="Copy the 6-character pairing code to your clipboard when creating a drop."
                    checked={prefs.autoCopyCode}
                    onToggle={() => onUpdate({ autoCopyCode: !prefs.autoCopyCode })}
                  />
                </SettingSection>

                <SettingSection title="Alerts &amp; sound">
                  <SettingSwitchRow
                    title="Notification sound"
                    hint="Play a subtle chime for incoming drops, requests, and chat messages."
                    checked={prefs.soundEnabled}
                    onToggle={() => onUpdate({ soundEnabled: !prefs.soundEnabled })}
                    extra={
                      <button type="button" className="btn ghost btn-sm" onClick={() => playPingTone()}>
                        Test chime
                      </button>
                    }
                  />
                  {canNotify && (
                    <div className="setting-row">
                      <div className="setting-row-copy">
                        <div className="pref-toggle-title">Desktop notifications</div>
                        <div className="pref-toggle-hint">
                          {notifPermission === 'granted'
                            ? 'Enabled for incoming drops and join requests.'
                            : notifPermission === 'denied'
                              ? 'Blocked in your browser site settings.'
                              : 'Receive a system alert when someone requests a drop.'}
                        </div>
                      </div>
                      {notifPermission !== 'granted' && notifPermission !== 'denied' ? (
                        <button type="button" className="btn btn-sm" onClick={onEnableAlerts}>
                          Enable
                        </button>
                      ) : (
                        <span className="setting-status-pill">
                          {notifPermission === 'granted' ? 'Enabled' : 'Blocked'}
                        </span>
                      )}
                    </div>
                  )}
                </SettingSection>

                <SettingSection title="Workspace helpers">
                  <SettingSwitchRow
                    title="Floating Quick-Drop widget"
                    hint="Keep a compact floating pill in the corner for 1-click drop, scan, and code copy."
                    checked={prefs.widgetEnabled}
                    onToggle={() => onUpdate({ widgetEnabled: !prefs.widgetEnabled })}
                  />
                  <SettingSwitchRow
                    title="Quick-start guide"
                    hint="Show the 3-step pairing walkthrough on the home screen."
                    checked={!prefs.guideDismissed}
                    onToggle={() => onUpdate({ guideDismissed: !prefs.guideDismissed })}
                  />
                  {canInstall && onInstallApp && (
                    <div className="setting-row">
                      <div className="setting-row-copy">
                        <div className="pref-toggle-title">Install as standalone app</div>
                        <div className="pref-toggle-hint">
                          Pin LocalDrop with Create drop and Scan QR quick shortcuts.
                        </div>
                      </div>
                      <button type="button" className="btn primary btn-sm" onClick={onInstallApp}>
                        Install
                      </button>
                    </div>
                  )}
                </SettingSection>
              </div>
            )}

            {tab === 'network' && (
              <div className="pref-panel fade-in">
                <SettingSection
                  title="Offline &amp; LAN signaling"
                  description="Leave blank for the default cloud relay, or enter your local server address for offline Wi-Fi drops."
                >
                  <div className="setting-row-block">
                    <label className="inline-field">
                      <span>Signaling server host</span>
                      <input
                        type="text"
                        value={serverDraft}
                        maxLength={120}
                        placeholder="e.g. 192.168.1.20:9000 (blank = default)"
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
                </SettingSection>

                <SettingSection title="App &amp; updates">
                  <SettingSwitchRow
                    title="Auto-update"
                    hint="Automatically check for and load the latest web app updates."
                    checked={prefs.autoUpdate}
                    onToggle={() => onUpdate({ autoUpdate: !prefs.autoUpdate })}
                  />
                  <div className="setting-row">
                    <div className="setting-row-copy">
                      <div className="pref-toggle-title">Software version</div>
                      <div className="pref-toggle-hint">
                        {updateAvailable
                          ? 'A newer version is ready to load.'
                          : updateStatus === 'checking'
                            ? 'Checking for updates…'
                            : updateStatus === 'up-to-date'
                              ? `Up to date${lastChecked ? ` · Checked ${lastChecked}` : ''}`
                              : 'Check for the latest LocalDrop web release.'}
                      </div>
                    </div>
                    <div className="row-head-actions">
                      {onCheckUpdates && (
                        <button
                          type="button"
                          className="btn ghost btn-sm"
                          disabled={updateStatus === 'checking'}
                          onClick={onCheckUpdates}
                        >
                          <RefreshIcon size={14} /> Check for updates
                        </button>
                      )}
                      {onRefreshApp && (
                        <button
                          type="button"
                          className={`btn btn-sm ${updateAvailable ? 'primary' : 'ghost'}`}
                          onClick={onRefreshApp}
                        >
                          Refresh app
                        </button>
                      )}
                    </div>
                  </div>
                </SettingSection>

                <SettingSection
                  title="Reset settings"
                  description="Restoring defaults will clear your custom profile photo, server address, and appearance preferences."
                >
                  <div className="setting-row">
                    <div className="setting-row-copy">
                      <div className="pref-toggle-title">Restore default preferences</div>
                      <div className="pref-toggle-hint">
                        {confirmReset
                          ? 'Click Confirm reset to restore everything to factory defaults.'
                          : 'Resets theme, layout choices, alerts, and saved avatar.'}
                      </div>
                    </div>
                    <div className="row-head-actions">
                      {confirmReset ? (
                        <>
                          <button
                            type="button"
                            className="btn ghost btn-sm"
                            onClick={() => setConfirmReset(false)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="btn primary btn-sm"
                            onClick={() => {
                              setConfirmReset(false);
                              onReset();
                            }}
                          >
                            Confirm reset
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn ghost btn-sm"
                          onClick={() => setConfirmReset(true)}
                        >
                          Reset all
                        </button>
                      )}
                    </div>
                  </div>
                </SettingSection>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
