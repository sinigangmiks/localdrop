import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { UpdateState } from '../hooks/use-updates';
import {
  ACCENT_HEX,
  ICON_GLYPHS,
  radius,
  space,
  type AccentPreset,
  type IconStyle,
} from '../theme';
import { Button, Eyebrow, useTheme } from './ui';

interface SettingsModalProps {
  visible: boolean;
  deviceName: string;
  onDeviceNameChange: (name: string) => void;
  updateState: UpdateState;
  updateMessage: string | null;
  lastChecked: string | null;
  channel: string;
  runtimeVersion: string;
  onCheckUpdate: () => void;
  onApplyUpdate: () => void;
  onClose: () => void;
}

const ACCENTS: AccentPreset[] = ['ember', 'solar', 'crimson'];
const ICONS: IconStyle[] = ['arrows', 'bolt', 'orb', 'pulse'];

export function SettingsModal({
  visible,
  deviceName,
  onDeviceNameChange,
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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.sheet,
            { borderColor: colors.borderStrong, backgroundColor: colors.sheetBg },
          ]}
        >
          <View style={styles.headerRow}>
            <View>
              <Eyebrow>Customize &amp; Updates</Eyebrow>
              <Text style={[styles.title, { color: colors.text }]}>Preferences</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={[styles.doneText, { color: colors.orange }]}>Done</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.stack} showsVerticalScrollIndicator={false}>
            <View style={styles.group}>
              <Text style={[styles.label, { color: colors.muted }]}>Theme</Text>
              <View style={styles.segRow}>
                <Pressable
                  onPress={() => mode !== 'dark' && toggle()}
                  style={[
                    styles.segBtn,
                    {
                      borderColor: mode === 'dark' ? colors.orange : colors.borderStrong,
                      backgroundColor: mode === 'dark' ? 'rgba(255,107,26,0.16)' : colors.inputBg,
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
                      backgroundColor:
                        mode === 'light' ? 'rgba(234,88,12,0.16)' : colors.inputBg,
                    },
                  ]}
                >
                  <Text style={[styles.segText, { color: colors.text }]}>☀ Light</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.group}>
              <Text style={[styles.label, { color: colors.muted }]}>Orange &amp; red accent</Text>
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
                          backgroundColor: selected ? 'rgba(255,107,26,0.16)' : colors.inputBg,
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
              <Text style={[styles.label, { color: colors.muted }]}>App icon badge</Text>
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
                          backgroundColor: selected ? 'rgba(255,107,26,0.16)' : colors.inputBg,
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

            <View style={styles.group}>
              <Text style={[styles.label, { color: colors.muted }]}>Device name</Text>
              <TextInput
                value={deviceName}
                onChangeText={(text) => onDeviceNameChange(text.slice(0, 32))}
                placeholder="My phone"
                placeholderTextColor={colors.dim}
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

            <View
              style={[
                styles.updateBox,
                { borderColor: colors.border, backgroundColor: colors.panel },
              ]}
            >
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
          </ScrollView>
        </View>
      </View>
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
    maxHeight: '86%',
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
    fontSize: 12,
    fontWeight: '600',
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
});
