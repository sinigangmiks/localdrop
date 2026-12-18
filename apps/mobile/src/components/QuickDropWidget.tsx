import { formatRoomCode } from '@localdrop/core';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '../theme';
import { StatusDot, useTheme } from './ui';

interface QuickDropWidgetProps {
  visible: boolean;
  phase: 'home' | 'room';
  code: string;
  connected: boolean;
  radarVisible: boolean;
  radarPeerCount: number;
  onCreateDrop: () => void;
  onScanQr: () => void;
  onChooseFiles: () => void;
}

export function QuickDropWidget({
  visible,
  phase,
  code,
  connected,
  radarVisible,
  radarPeerCount,
  onCreateDrop,
  onScanQr,
  onChooseFiles,
}: QuickDropWidgetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!visible) return null;

  const tone: 'live' | 'wait' | 'bad' =
    phase === 'room'
      ? connected
        ? 'live'
        : 'wait'
      : radarVisible
        ? 'live'
        : 'bad';

  const pillLabel =
    phase === 'room'
      ? code.toUpperCase()
      : radarVisible
        ? `${radarPeerCount} nearby`
        : 'Quick Drop';

  const handleCopyCode = async () => {
    if (!code) return;
    await Clipboard.setStringAsync(formatRoomCode(code));
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1500);
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 12 }]}
    >
      {expanded ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.sheetBg,
              borderColor: colors.borderStrong,
              borderTopColor: 'rgba(255, 255, 255, 0.28)',
              shadowColor: colors.orange,
            },
          ]}
        >
          <View style={styles.cardHead}>
            <View style={styles.statusRow}>
              <StatusDot tone={tone} />
              <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                {phase === 'room'
                  ? `Room ${formatRoomCode(code)}`
                  : radarVisible
                    ? `${radarPeerCount} nearby`
                    : 'Quick Drop'}
              </Text>
            </View>
            <Pressable
              onPress={() => setExpanded(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Collapse quick drop widget"
              style={styles.closeBtn}
            >
              <Text style={[styles.closeText, { color: colors.muted }]}>Hide</Text>
            </Pressable>
          </View>

          {phase === 'home' ? (
            <View style={styles.actions}>
              <Pressable
                onPress={() => {
                  setExpanded(false);
                  onCreateDrop();
                }}
                style={[styles.primaryBtn, { backgroundColor: colors.orange }]}
              >
                <Text style={[styles.primaryText, { color: colors.onAccent }]}>Create drop</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setExpanded(false);
                  onScanQr();
                }}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.panelStrong, borderColor: colors.borderStrong },
                ]}
              >
                <Text style={[styles.secondaryText, { color: colors.text }]}>Scan QR</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.actions}>
              <Pressable
                onPress={() => {
                  setExpanded(false);
                  onChooseFiles();
                }}
                disabled={!connected}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: colors.orange, opacity: connected ? 1 : 0.45 },
                ]}
              >
                <Text style={[styles.primaryText, { color: colors.onAccent }]}>Choose files</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleCopyCode()}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.panelStrong, borderColor: colors.borderStrong },
                ]}
              >
                <Text style={[styles.secondaryText, { color: colors.text }]}>
                  {copied ? '✓ Copied' : 'Copy code'}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : (
        <Pressable
          onPress={() => setExpanded(true)}
          accessibilityRole="button"
          accessibilityLabel="Open quick drop widget"
          style={[
            styles.pill,
            {
              backgroundColor: colors.sheetBg,
              borderColor: colors.borderStrong,
              borderTopColor: 'rgba(255, 255, 255, 0.28)',
              shadowColor: colors.orange,
            },
          ]}
        >
          <StatusDot tone={tone} />
          <Text style={[styles.pillText, { color: colors.text }]}>{pillLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    right: space.lg,
    zIndex: 40,
    alignItems: 'flex-end',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  card: {
    width: 244,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: space.sm + 2,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  cardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  closeBtn: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  closeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  primaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  primaryText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  secondaryText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
