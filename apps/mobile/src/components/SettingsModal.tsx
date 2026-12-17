import { supportsAlternateIcons } from 'expo-alternate-app-icons';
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
import {
  ACCENT_HEX,
  ICON_GLYPHS,
  radius,
  space,
  type AccentPreset,
  type IconStyle,
  type LauncherIconKey,
} from '../theme';
import { Button, Eyebrow, useTheme } from './ui';
import { DiceIcon } from './Icons';

interface SettingsModalProps {
  visible: boolean;
  deviceName: string;
  onDeviceNameChange: (name: string) => void;
  onRandomizeName: () => void;
  avatarUri: string | null;
  onPickAvatar: () => void;
  onRemoveAvatar: () => void;
  radarVisible: boolean;
  onRadarVisibleChange: (value: boolean) => void;
  autoAccept: boolean;
  onAutoAcceptChange: (value: boolean) => void;
  customServer: string;
  onCustomServerChange: (value: string) => void;
  launcherIcon: LauncherIconKey;
  onLauncherIconChange: (key: LauncherIconKey) => void;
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

const ACCENTS: AccentPreset[] = ['ember', 'solar', 'crimson', 'glass', 'monochrome'];
const ICONS: IconStyle[] = ['arrows', 'bolt', 'orb', 'pulse'];

const ICON_PREVIEWS: {
  key: LauncherIconKey;
  label: string;
  gradient: readonly [string, string];
  ink: string;
}[] = [
  { key: 'match', label: 'Auto (theme)', gradient: ['#ff6b1a', '#dc2626'], ink: '#ffffff' },
  { key: 'default', label: 'Ember', gradient: ['#ff6b1a', '#dc2626'], ink: '#ffffff' },
  { key: 'Monochrome', label: 'Mono', gradient: ['#fafafa', '#e4e4e7'], ink: '#111111' },
  { key: 'Glass', label: 'Glass', gradient: ['#38bdf8', '#4f46e5'], ink: '#ffffff' },
  { key: 'Crimson', label: 'Crimson', gradient: ['#ef4444', '#7f1009'], ink: '#ffffff' },
  { key: 'Solar', label: 'Solar', gradient: ['#fb923c', '#c2410c'], ink: '#ffffff' },
];

export function SettingsModal({
  visible,
  deviceName,
  onDeviceNameChange,
  onRandomizeName,
  avatarUri,
  onPickAvatar,
  onRemoveAvatar,
  radarVisible,
  onRadarVisibleChange,
  autoAccept,
  onAutoAcceptChange,
  customServer,
  onCustomServerChange,
  launcherIcon,
  onLauncherIconChange,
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
  const { mode, accent, icon, colors, toggle, setAccent, setIcon } = useTheme();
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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View
          style={[
            styles.sheet,
            { borderColor: colors.borderStrong, backgroundColor: colors.sheetBg },
          ]}
        >
          <View style={styles.headerRow}>
            <View>
              <Eyebrow>Settings</Eyebrow>
              <Text style={[styles.title, { color: colors.text }]}>Preferences &amp; updates</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={[styles.doneText, { color: colors.orange }]}>Done</Text>
            </Pressable>
          </View>

          <View style={[styles.tabBar, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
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
                          ? 'Radar'
                          : 'Network'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            contentContainerStyle={styles.stack}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {tab === 'profile' ? (
              <>
                <View style={[styles.avatarCard, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                  <View style={[styles.avatarPreview, { borderColor: colors.orange, backgroundColor: colors.orange }]}>
                    {avatarUri ? (
                      <Image source={{ uri: avatarUri }} style={styles.avatarPreviewImg} />
                    ) : (
                      <Text style={styles.avatarPreviewText}>
                        {(deviceName || 'Y').slice(0, 1).toUpperCase()}
                      </Text>
                    )}
                  </View>
                  <View style={styles.avatarMeta}>
                    <Text style={[styles.toggleTitle, { color: colors.text }]}>Profile picture</Text>
                    <Text style={[styles.toggleSub, { color: colors.muted }]}>
                      Stored on this device and shown on your radar dot.
                    </Text>
                    <View style={styles.avatarBtns}>
                      <Button
                        label={avatarUri ? 'Change photo' : 'Upload photo'}
                        variant="ghost"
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

                <View style={styles.group}>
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
              </>
            ) : null}

            {tab === 'appearance' ? (
              <>
                {/* Visual App Icon Strip inspired by Apple / iOS icon picker */}
                <View style={styles.group}>
                  <Text style={[styles.label, { color: colors.muted }]}>
                    App icon {supportsAlternateIcons ? '' : '(APK build)'}
                  </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.iconStrip}
              >
                {ICON_PREVIEWS.map((item) => {
                  const selected = launcherIcon === item.key;
                  const grad: readonly [string, string] =
                    item.key === 'match'
                      ? [ACCENT_HEX[accent].primary, ACCENT_HEX[accent].secondary]
                      : item.gradient;
                  const ink = item.key === 'match' ? ACCENT_HEX[accent].onAccent : item.ink;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => onLauncherIconChange(item.key)}
                      style={styles.iconPreviewItem}
                    >
                      <View
                        style={[
                          styles.iconPreviewRing,
                          {
                            borderColor: selected ? colors.orange : 'transparent',
                          },
                        ]}
                      >
                        <LinearGradient
                          colors={[grad[0], grad[1]]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.iconPreviewTile}
                        >
                          <Text style={[styles.iconPreviewGlyph, { color: ink }]}>
                            {ICON_GLYPHS[icon].glyph}
                          </Text>
                        </LinearGradient>
                      </View>
                      <Text
                        style={[
                          styles.iconPreviewLabel,
                          {
                            color: selected ? colors.text : colors.muted,
                            fontWeight: selected ? '700' : '500',
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.group}>
              <Text style={[styles.label, { color: colors.muted }]}>Appearance mode</Text>
              <View style={styles.segRow}>
                <Pressable
                  onPress={() => mode !== 'dark' && toggle()}
                  style={[
                    styles.segBtn,
                    {
                      borderColor: mode === 'dark' ? colors.orange : colors.borderStrong,
                      backgroundColor: mode === 'dark' ? colors.panelStrong : colors.inputBg,
                    },
                  ]}
                >
                  <Text style={[styles.segText, { color: colors.text }]}>🌙 Dark</Text>
                </Pressable>
                <Pressable
                  onPress={() => mode !== 'light' && toggle()}
                  style={[
                    styles.segBtn,
                    {
                      borderColor: mode === 'light' ? colors.orange : colors.borderStrong,
                      backgroundColor: mode === 'light' ? colors.panelStrong : colors.inputBg,
                    },
                  ]}
                >
                  <Text style={[styles.segText, { color: colors.text }]}>☀ Light</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.group}>
              <Text style={[styles.label, { color: colors.muted }]}>App theme</Text>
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

            <View style={styles.group}>
              <Text style={[styles.label, { color: colors.muted }]}>In-app badge glyph</Text>
              <View style={styles.segRow}>
                {ICONS.map((key) => {
                  const selected = icon === key;
                  const item = ICON_GLYPHS[key];
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setIcon(key)}
                      style={[
                        styles.segBtn,
                        {
                          borderColor: selected ? colors.orange : colors.borderStrong,
                          backgroundColor: selected ? colors.panelStrong : colors.inputBg,
                        },
                      ]}
                    >
                      <Text style={[styles.segText, { color: colors.text }]}>
                        {item.glyph} {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
              </>
            ) : null}

            {tab === 'discovery' ? (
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
            ) : null}

            {tab === 'network' ? (
              <>
                <View style={styles.group}>
                  <Text style={[styles.label, { color: colors.muted }]}>
                    Offline / LAN signaling server (optional)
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

                <View style={[styles.updateBox, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                  <Text style={[styles.updateTitle, { color: colors.text }]}>Storage &amp; cache</Text>
                  <Text style={[styles.updateMeta, { color: colors.muted }]}>
                    {cacheStatus ?? 'Temporary received files are cleaned automatically when a session ends.'}
                  </Text>
                  <Button label="Clear temp cache" variant="ghost" onPress={onClearCache} />
                </View>

                <View style={[styles.updateBox, { borderColor: colors.border, backgroundColor: colors.panel }]}>
                  <Text style={[styles.updateTitle, { color: colors.text }]}>App updates</Text>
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
    maxHeight: '88%',
    padding: space.xl,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.md,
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
  },
  stack: {
    gap: space.lg,
    paddingBottom: space.sm,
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
    paddingHorizontal: 12,
    paddingVertical: 9,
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
    paddingVertical: 8,
    borderRadius: radius.md - 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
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
    paddingVertical: 6,
    paddingHorizontal: 12,
    minHeight: 34,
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
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
