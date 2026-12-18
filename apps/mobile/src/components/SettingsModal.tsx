import type { AvatarCrop } from '@localdrop/core';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { UpdateState } from '../hooks/use-updates';
import { AVATAR_PRESETS, createPresetAvatarDataUrl } from '../lib/files';
import {
  ACCENT_HEX,
  radius,
  space,
  type AccentPreset,
  type CornerStyle,
  type DensityMode,
  type TextScale,
  type ThemePreference,
} from '../theme';
import { Button, Eyebrow, SafeAvatar, useCornerRadius, useScaledFont, useTheme } from './ui';
import { DiceIcon, MoonIcon, SunIcon } from './Icons';

interface SettingsModalProps {
  visible: boolean;
  deviceName: string;
  onDeviceNameChange: (name: string) => void;
  onRandomizeName: () => void;
  avatarUri: string | null;
  avatarCrop?: AvatarCrop | null;
  avatarWarning?: string | null;
  avatarUploading?: boolean;
  presetAvatarId: string | null;
  onSelectPresetAvatar: (id: string) => void;
  onPickAvatar: () => void;
  onRemoveAvatar: () => void;
  radarVisible: boolean;
  onRadarVisibleChange: (value: boolean) => void;
  autoAccept: boolean;
  onAutoAcceptChange: (value: boolean) => void;
  autoUpdate: boolean;
  onAutoUpdateChange: (value: boolean) => void;
  modePref: ThemePreference;
  onModePrefChange: (value: ThemePreference) => void;
  density: DensityMode;
  onDensityChange: (value: DensityMode) => void;
  cornerStyle: CornerStyle;
  onCornerStyleChange: (value: CornerStyle) => void;
  textScale: TextScale;
  onTextScaleChange: (value: TextScale) => void;
  highContrast: boolean;
  onHighContrastChange: (value: boolean) => void;
  hapticsEnabled: boolean;
  onHapticsEnabledChange: (value: boolean) => void;
  reducedMotion: boolean;
  onReducedMotionChange: (value: boolean) => void;
  widgetEnabled: boolean;
  onWidgetEnabledChange: (value: boolean) => void;
  customServer: string;
  onCustomServerChange: (value: string) => void;
  onClearCache: () => void;
  cacheStatus: string | null;
  updateState: UpdateState;
  updateMessage: string | null;
  lastChecked: string | null;
  channel: string;
  runtimeVersion: string;
  onCheckUpdate: () => void;
  onApplyUpdate: () => void;
  onClose: () => void;
}

const ACCENTS: AccentPreset[] = [
  'ember',
  'glass',
  'obsidian',
  'cobalt',
  'rose',
  'emerald',
  'amethyst',
  'amber',
  'ruby',
];

export function SettingsModal({
  visible,
  deviceName,
  onDeviceNameChange,
  onRandomizeName,
  avatarUri,
  avatarCrop,
  avatarWarning,
  avatarUploading = false,
  presetAvatarId,
  onSelectPresetAvatar,
  onPickAvatar,
  onRemoveAvatar,
  radarVisible,
  onRadarVisibleChange,
  autoAccept,
  onAutoAcceptChange,
  autoUpdate,
  onAutoUpdateChange,
  modePref,
  onModePrefChange,
  density,
  onDensityChange,
  cornerStyle,
  onCornerStyleChange,
  textScale,
  onTextScaleChange,
  highContrast,
  onHighContrastChange,
  hapticsEnabled,
  onHapticsEnabledChange,
  reducedMotion,
  onReducedMotionChange,
  widgetEnabled,
  onWidgetEnabledChange,
  customServer,
  onCustomServerChange,
  onClearCache,
  cacheStatus,
  updateState,
  updateMessage,
  lastChecked,
  channel,
  runtimeVersion,
  onCheckUpdate,
  onApplyUpdate,
  onClose,
}: SettingsModalProps) {
  const { mode, accent, colors, toggle, setAccent } = useTheme();
  const compact = density === 'compact';
  const cardRadius = useCornerRadius('card');
  const controlRadius = useCornerRadius('control');
  const titleSize = useScaledFont(20);
  const [tab, setTab] = useState<'profile' | 'appearance' | 'discovery' | 'network'>('profile');
  const [serverDraft, setServerDraft] = useState(customServer);
  const serverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setServerDraft(customServer);
  }, [customServer, visible]);

  useEffect(() => {
    return () => {
      if (serverTimerRef.current) clearTimeout(serverTimerRef.current);
    };
  }, []);

  const handleClose = () => {
    if (serverTimerRef.current) {
      clearTimeout(serverTimerRef.current);
      serverTimerRef.current = null;
    }
    if (serverDraft !== customServer) {
      onCustomServerChange(serverDraft);
    }
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.sheet,
            compact && styles.sheetCompact,
            { borderRadius: cardRadius, borderColor: colors.borderStrong, backgroundColor: colors.sheetBg },
          ]}
        >
          <View style={styles.headerRow}>
            <View>
              <Eyebrow>Settings</Eyebrow>
              <Text style={[styles.title, { fontSize: titleSize, color: colors.text }]}>Preferences &amp; updates</Text>
            </View>
            <Pressable onPress={handleClose} hitSlop={8}>
              <Text style={[styles.doneText, { color: colors.orange }]}>Done</Text>
            </Pressable>
          </View>

          <View style={[styles.tabBar, { borderRadius: controlRadius, backgroundColor: colors.inputBg, borderColor: colors.border }]}>
            {(['profile', 'appearance', 'discovery', 'network'] as const).map((item) => {
              const active = tab === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => setTab(item)}
                  style={[
                    styles.tabBtn,
                    active && { backgroundColor: colors.orange },
                  ]}
                >
                  <Text style={[styles.tabText, { color: active ? colors.onAccent : colors.muted }]}>
                    {item === 'profile'
                      ? 'Profile'
                      : item === 'appearance'
                        ? 'Theme'
                        : item === 'discovery'
                          ? 'Sharing'
                          : 'Network'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            contentContainerStyle={[styles.stack, compact && styles.stackCompact]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {tab === 'profile' ? (
              <>
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>AVATAR &amp; BEACON</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <View style={styles.avatarRow}>
                      <SafeAvatar
                        uri={avatarUri}
                        crop={avatarCrop}
                        size={60}
                        borderRadius={30}
                        backgroundColor={colors.orange}
                        borderColor={colors.orange}
                        borderWidth={2}
                        fallbackText={(deviceName || 'Y').slice(0, 1).toUpperCase()}
                        fallbackColor="#ffffff"
                        fallbackFontSize={22}
                      />
                      <View style={styles.avatarMeta}>
                        <Text style={[styles.toggleTitle, { color: colors.text }]}>Profile picture</Text>
                        <Text style={[styles.toggleSub, { color: colors.muted }]}>
                          Up to 5 MB · Stored locally and shared via P2P cache.
                        </Text>
                        <View style={styles.avatarBtns}>
                          <Button
                            label={avatarUploading ? 'Processing…' : avatarUri ? 'Change photo' : 'Upload photo'}
                            variant="ghost"
                            loading={avatarUploading}
                            onPress={onPickAvatar}
                            style={styles.avatarBtn}
                          />
                          {avatarUri ? (
                            <Button
                              label="Remove"
                              variant="ghost"
                              onPress={onRemoveAvatar}
                              style={styles.avatarBtn}
                            />
                          ) : null}
                        </View>
                      </View>
                    </View>
                    {avatarWarning ? (
                      <Text style={[styles.avatarWarn, { color: colors.amber }]}>{avatarWarning}</Text>
                    ) : null}

                    <View style={[styles.divider, { backgroundColor: colors.border }]} />

                    <View style={styles.group}>
                      <Text style={[styles.label, { color: colors.muted }]}>Built-in presets</Text>
                      <View style={styles.presetRow}>
                        {AVATAR_PRESETS.map((preset) => {
                          const uri = createPresetAvatarDataUrl(preset.id);
                          const selected = presetAvatarId === preset.id;
                          return (
                            <Pressable
                              key={preset.id}
                              onPress={() => onSelectPresetAvatar(preset.id)}
                              accessibilityRole="button"
                              accessibilityLabel={`Select ${preset.label} avatar`}
                              style={[
                                styles.presetChip,
                                {
                                  borderColor: selected ? colors.orange : colors.borderStrong,
                                  backgroundColor: selected ? colors.panelStrong : colors.inputBg,
                                },
                              ]}
                            >
                              {uri ? <Image source={{ uri }} style={styles.presetImg} /> : null}
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>DEVICE IDENTITY</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <Text style={[styles.label, { color: colors.muted }]}>Device username</Text>
                    <View style={styles.nameRow}>
                      <TextInput
                        value={deviceName}
                        onChangeText={(text) => onDeviceNameChange(text.slice(0, 32))}
                        placeholder="Ember Fox"
                        placeholderTextColor={colors.dim}
                        style={[
                          styles.input,
                          styles.nameInput,
                          {
                            borderColor: colors.borderStrong,
                            backgroundColor: colors.inputBg,
                            color: colors.text,
                          },
                        ]}
                      />
                      <Pressable
                        onPress={onRandomizeName}
                        accessibilityRole="button"
                        accessibilityLabel="Randomize device name"
                        style={[
                          styles.diceBtn,
                          {
                            borderColor: colors.borderStrong,
                            backgroundColor: colors.inputBg,
                          },
                        ]}
                      >
                        <DiceIcon color={colors.text} size={18} />
                      </Pressable>
                    </View>
                  </View>
                </View>
              </>
            ) : null}

            {tab === 'appearance' ? (
              <>
                <View style={styles.group}>
                  <Text style={[styles.label, { color: colors.muted }]}>Live theme preview</Text>
                  <View
                    style={[
                      styles.previewFrame,
                      {
                        backgroundColor: colors.bg,
                        borderColor: colors.borderStrong,
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={[
                        colors.heroGradient[0],
                        colors.heroGradient[1],
                        colors.heroGradient[2],
                      ]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[
                        styles.previewHeader,
                        density === 'compact' && styles.previewHeaderCompact,
                      ]}
                    >
                      <View style={styles.previewBrandRow}>
                        <SafeAvatar
                          uri={avatarUri}
                          crop={avatarCrop}
                          size={34}
                          borderRadius={17}
                          backgroundColor="rgba(255,255,255,0.22)"
                          fallbackText={(deviceName || 'Y').slice(0, 1).toUpperCase()}
                          fallbackColor="#ffffff"
                          fallbackFontSize={14}
                        />
                        <View>
                          <Text style={styles.previewTitle} numberOfLines={1}>
                            {deviceName || 'LocalDrop'}
                          </Text>
                          <Text style={styles.previewSub}>Direct P2P · {mode === 'dark' ? 'Dark' : 'Light'}</Text>
                        </View>
                      </View>
                      <View style={[styles.previewCta, { backgroundColor: colors.orange }]}>
                        <Text style={[styles.previewCtaText, { color: colors.onAccent }]}>Drop</Text>
                      </View>
                    </LinearGradient>
                    <View
                      style={[
                        styles.previewBody,
                        density === 'compact' && styles.previewBodyCompact,
                      ]}
                    >
                      <View
                        style={[
                          styles.previewBubble,
                          {
                            backgroundColor: colors.panelStrong,
                            borderColor: colors.orange,
                          },
                        ]}
                      >
                        <Text style={[styles.previewBubbleText, { color: colors.text }]} numberOfLines={1}>
                          Ready to send files directly
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>THEME &amp; PALETTE</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <View style={styles.group}>
                      <Text style={[styles.label, { color: colors.muted }]}>Appearance mode</Text>
                      <View style={styles.segRow}>
                        {(
                          [
                            { key: 'system', label: 'System' },
                            { key: 'dark', label: 'Dark' },
                            { key: 'light', label: 'Light' },
                          ] as const
                        ).map((item) => {
                          const selected = modePref === item.key;
                          return (
                            <Pressable
                              key={item.key}
                              onPress={() => onModePrefChange(item.key)}
                              style={[
                                styles.segBtn,
                                {
                                  borderColor: selected ? colors.orange : colors.borderStrong,
                                  backgroundColor: selected ? colors.panelStrong : colors.inputBg,
                                },
                              ]}
                            >
                              {item.key === 'dark' ? <MoonIcon color={colors.text} size={14} /> : null}
                              {item.key === 'light' ? <SunIcon color={colors.text} size={14} /> : null}
                              <Text style={[styles.segText, { color: colors.text }]}>{item.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <View style={[styles.divider, { backgroundColor: colors.border }]} />

                    <View style={styles.group}>
                      <Text style={[styles.label, { color: colors.muted }]}>Color theme</Text>
                      <View style={styles.segRow}>
                        {ACCENTS.map((key) => {
                          const selected = accent === key;
                          const item = ACCENT_HEX[key];
                          return (
                            <Pressable
                              key={key}
                              onPress={() => setAccent(key)}
                              style={[
                                styles.segBtn,
                                {
                                  borderColor: selected ? item.primary : colors.borderStrong,
                                  backgroundColor: selected ? colors.panelStrong : colors.inputBg,
                                },
                              ]}
                            >
                              <View style={[styles.swatch, { backgroundColor: item.primary }]} />
                              <Text style={[styles.segText, { color: colors.text }]}>{item.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>LAYOUT &amp; SHAPE</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <View style={styles.group}>
                      <Text style={[styles.label, { color: colors.muted }]}>Layout density</Text>
                      <View style={styles.segRow}>
                        {(
                          [
                            { key: 'comfortable', label: 'Comfortable' },
                            { key: 'compact', label: 'Compact' },
                          ] as const
                        ).map((item) => {
                          const selected = density === item.key;
                          return (
                            <Pressable
                              key={item.key}
                              onPress={() => onDensityChange(item.key)}
                              style={[
                                styles.segBtn,
                                {
                                  borderColor: selected ? colors.orange : colors.borderStrong,
                                  backgroundColor: selected ? colors.panelStrong : colors.inputBg,
                                },
                              ]}
                            >
                              <Text style={[styles.segText, { color: colors.text }]}>{item.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <View style={[styles.divider, { backgroundColor: colors.border }]} />

                    <View style={styles.group}>
                      <Text style={[styles.label, { color: colors.muted }]}>Corner style</Text>
                      <View style={styles.segRow}>
                        {(
                          [
                            { key: 'sharp', label: 'Sharp' },
                            { key: 'rounded', label: 'Rounded' },
                            { key: 'pill', label: 'Pill' },
                          ] as const
                        ).map((item) => {
                          const selected = cornerStyle === item.key;
                          return (
                            <Pressable
                              key={item.key}
                              onPress={() => onCornerStyleChange(item.key)}
                              style={[
                                styles.segBtn,
                                {
                                  borderColor: selected ? colors.orange : colors.borderStrong,
                                  backgroundColor: selected ? colors.panelStrong : colors.inputBg,
                                },
                              ]}
                            >
                              <Text style={[styles.segText, { color: colors.text }]}>{item.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>ACCESSIBILITY &amp; READABILITY</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <View style={styles.group}>
                      <Text style={[styles.label, { color: colors.muted }]}>Text scale</Text>
                      <View style={styles.segRow}>
                        {(
                          [
                            { key: 'normal', label: 'Default' },
                            { key: 'large', label: 'Large' },
                          ] as const
                        ).map((item) => {
                          const selected = textScale === item.key;
                          return (
                            <Pressable
                              key={item.key}
                              onPress={() => onTextScaleChange(item.key)}
                              style={[
                                styles.segBtn,
                                {
                                  borderColor: selected ? colors.orange : colors.borderStrong,
                                  backgroundColor: selected ? colors.panelStrong : colors.inputBg,
                                },
                              ]}
                            >
                              <Text style={[styles.segText, { color: colors.text }]}>{item.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <View style={[styles.divider, { backgroundColor: colors.border }]} />

                    <View style={styles.toggleRow}>
                      <View style={styles.toggleTextWrap}>
                        <Text style={[styles.toggleTitle, { color: colors.text }]}>High contrast</Text>
                        <Text style={[styles.toggleSub, { color: colors.muted }]}>
                          Strengthen text and border contrast across all themes.
                        </Text>
                      </View>
                      <Switch
                        value={highContrast}
                        onValueChange={onHighContrastChange}
                        trackColor={{ false: colors.borderStrong, true: colors.orange }}
                        thumbColor="#ffffff"
                      />
                    </View>

                    <View style={[styles.divider, { backgroundColor: colors.border }]} />

                    <View style={styles.toggleRow}>
                      <View style={styles.toggleTextWrap}>
                        <Text style={[styles.toggleTitle, { color: colors.text }]}>Reduced motion</Text>
                        <Text style={[styles.toggleSub, { color: colors.muted }]}>
                          Minimize decorative animations and pulsing indicators.
                        </Text>
                      </View>
                      <Switch
                        value={reducedMotion}
                        onValueChange={onReducedMotionChange}
                        trackColor={{ false: colors.borderStrong, true: colors.orange }}
                        thumbColor="#ffffff"
                      />
                    </View>
                  </View>
                </View>
              </>
            ) : null}

            {tab === 'discovery' ? (
              <>
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>RADAR &amp; TRANSFERS</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <View style={styles.toggleRow}>
                      <View style={styles.toggleTextWrap}>
                        <Text style={[styles.toggleTitle, { color: colors.text }]}>Visible on nearby radar</Text>
                        <Text style={[styles.toggleSub, { color: colors.muted }]}>
                          Allow other LocalDrop users to find you and request drops.
                        </Text>
                      </View>
                      <Switch
                        value={radarVisible}
                        onValueChange={onRadarVisibleChange}
                        trackColor={{ false: colors.borderStrong, true: colors.orange }}
                        thumbColor="#ffffff"
                      />
                    </View>

                    <View style={[styles.divider, { backgroundColor: colors.border }]} />

                    <View style={styles.toggleRow}>
                      <View style={styles.toggleTextWrap}>
                        <Text style={[styles.toggleTitle, { color: colors.text }]}>Auto-accept from paired device</Text>
                        <Text style={[styles.toggleSub, { color: colors.muted }]}>
                          Start receiving files immediately once paired in a room.
                        </Text>
                      </View>
                      <Switch
                        value={autoAccept}
                        onValueChange={onAutoAcceptChange}
                        trackColor={{ false: colors.borderStrong, true: colors.orange }}
                        thumbColor="#ffffff"
                      />
                    </View>
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>ALERTS &amp; HAPTICS</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <View style={styles.toggleRow}>
                      <View style={styles.toggleTextWrap}>
                        <Text style={[styles.toggleTitle, { color: colors.text }]}>Haptic feedback</Text>
                        <Text style={[styles.toggleSub, { color: colors.muted }]}>
                          Vibrate on incoming drop offers, requests, and chat messages.
                        </Text>
                      </View>
                      <Switch
                        value={hapticsEnabled}
                        onValueChange={onHapticsEnabledChange}
                        trackColor={{ false: colors.borderStrong, true: colors.orange }}
                        thumbColor="#ffffff"
                      />
                    </View>
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>WIDGET &amp; SHORTCUTS</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <View style={styles.toggleRow}>
                      <View style={styles.toggleTextWrap}>
                        <Text style={[styles.toggleTitle, { color: colors.text }]}>Floating Quick-Drop widget</Text>
                        <Text style={[styles.toggleSub, { color: colors.muted }]}>
                          Keep a 1-tap floating pill for Create drop, Scan QR, and Choose files.
                        </Text>
                      </View>
                      <Switch
                        value={widgetEnabled}
                        onValueChange={onWidgetEnabledChange}
                        trackColor={{ false: colors.borderStrong, true: colors.orange }}
                        thumbColor="#ffffff"
                      />
                    </View>

                    <View style={[styles.divider, { backgroundColor: colors.border }]} />

                    <View style={styles.shortcutBox}>
                      <Text style={[styles.toggleTitle, { color: colors.text }]}>Deep link actions</Text>
                      <Text style={[styles.toggleSub, { color: colors.muted }]}>
                        Pin or trigger quick actions via: localdrop://host, localdrop://scan, or localdrop://join?code=XXXXXX
                      </Text>
                    </View>
                  </View>
                </View>
              </>
            ) : null}

            {tab === 'network' ? (
              <>
                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>OFFLINE &amp; LAN SIGNALING</Text>
                  <View style={[styles.toggleCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <Text style={[styles.label, { color: colors.muted }]}>
                      Signaling server host (optional)
                    </Text>
                    <TextInput
                      value={serverDraft}
                      onChangeText={(next) => {
                        setServerDraft(next);
                        if (serverTimerRef.current) clearTimeout(serverTimerRef.current);
                        serverTimerRef.current = setTimeout(() => {
                          onCustomServerChange(next);
                        }, 700);
                      }}
                      onBlur={() => {
                        if (serverTimerRef.current) {
                          clearTimeout(serverTimerRef.current);
                          serverTimerRef.current = null;
                        }
                        if (serverDraft !== customServer) {
                          onCustomServerChange(serverDraft);
                        }
                      }}
                      placeholder="Leave blank for default, or enter 192.168.1.20:9000"
                      placeholderTextColor={colors.dim}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[
                        styles.input,
                        {
                          borderColor: colors.borderStrong,
                          backgroundColor: colors.inputBg,
                          color: colors.text,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>STORAGE &amp; CACHE</Text>
                  <View style={[styles.updateBox, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <Text style={[styles.updateTitle, { color: colors.text }]}>Temporary received files</Text>
                    <Text style={[styles.updateMeta, { color: colors.muted }]}>
                      {cacheStatus ?? 'Temporary received files are cleaned automatically when a session ends.'}
                    </Text>
                    <Button label="Clear temp cache" variant="ghost" onPress={onClearCache} />
                  </View>
                </View>

                <View style={styles.sectionBlock}>
                  <Text style={[styles.sectionHeader, { color: colors.muted }]}>APP UPDATES</Text>
                  <View style={[styles.updateBox, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                    <View style={styles.toggleRow}>
                      <View style={styles.toggleTextWrap}>
                        <Text style={[styles.updateTitle, { color: colors.text }]}>Auto-update</Text>
                        <Text style={[styles.updateMeta, { color: colors.muted }]}>
                          Automatically check &amp; download OTA updates on launch.
                        </Text>
                      </View>
                      <Switch
                        value={autoUpdate}
                        onValueChange={onAutoUpdateChange}
                        trackColor={{ false: colors.borderStrong, true: colors.orange }}
                        thumbColor="#ffffff"
                      />
                    </View>
                    <Text style={[styles.updateMeta, { color: colors.muted }]}>
                      Channel: {channel} · Runtime: {runtimeVersion}
                      {lastChecked ? ` · Checked ${lastChecked}` : ''}
                    </Text>
                    {updateMessage ? (
                      <Text style={[styles.updateMsg, { color: colors.orange }]}>{updateMessage}</Text>
                    ) : null}

                    {updateState === 'ready' ? (
                      <Button label="Restart & apply update" variant="primary" onPress={onApplyUpdate} />
                    ) : (
                      <Button
                        label={
                          updateState === 'checking'
                            ? 'Checking…'
                            : updateState === 'downloading'
                              ? 'Downloading update…'
                              : 'Check for updates'
                        }
                        loading={updateState === 'checking' || updateState === 'downloading'}
                        onPress={onCheckUpdate}
                      />
                    )}
                  </View>
                </View>
              </>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: space.lg,
  },
  sheet: {
    maxWidth: 580,
    width: '100%',
    alignSelf: 'center',
    maxHeight: '88%',
    padding: space.xl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.md,
  },
  sheetCompact: {
    padding: space.lg,
    gap: space.sm + 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  doneText: {
    fontSize: 15,
    fontWeight: '700',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  stack: {
    gap: space.lg,
    paddingBottom: space.sm,
  },
  stackCompact: {
    gap: space.md,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeader: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    paddingHorizontal: 2,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  group: {
    gap: space.sm,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  iconStrip: {
    gap: space.md,
    paddingVertical: 4,
  },
  iconPreviewItem: {
    alignItems: 'center',
    gap: 6,
    width: 72,
  },
  iconPreviewRing: {
    padding: 3,
    borderRadius: 20,
    borderWidth: 2,
  },
  iconPreviewTile: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPreviewGlyph: {
    fontSize: 26,
    fontWeight: '700',
  },
  iconPreviewLabel: {
    fontSize: 11.5,
    textAlign: 'center',
  },
  segRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  segBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  segText: {
    fontSize: 13,
    fontWeight: '600',
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  input: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 3,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 14,
  },
  toggleCard: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.md,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
  },
  toggleTextWrap: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  toggleSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  updateBox: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  updateTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  updateMeta: {
    fontSize: 12,
    lineHeight: 17,
  },
  updateMsg: {
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  tabBar: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    borderRadius: radius.md - 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  avatarCardWrap: {
    gap: space.xs + 2,
  },
  avatarWarn: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  avatarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatarPreview: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarPreviewImg: {
    width: 60,
    height: 60,
  },
  avatarPreviewText: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '700',
  },
  avatarMeta: {
    flex: 1,
    gap: 4,
  },
  avatarBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  avatarBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nameInput: {
    flex: 1,
  },
  diceBtn: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewFrame: {
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 4,
    gap: space.sm,
  },
  previewHeaderCompact: {
    paddingVertical: space.sm,
  },
  previewBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    flex: 1,
  },
  previewAvatar: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  previewAvatarImg: {
    width: 28,
    height: 28,
  },
  previewAvatarText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  previewTitle: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  previewSub: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 10.5,
  },
  previewCta: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  previewCtaText: {
    fontSize: 11,
    fontWeight: '700',
  },
  previewBody: {
    padding: space.md,
  },
  previewBodyCompact: {
    padding: space.sm,
  },
  previewBubble: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 3,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewBubbleText: {
    fontSize: 12,
    fontWeight: '500',
  },
  shortcutBox: {
    gap: 2,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  presetChip: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  presetImg: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
});
