import type { RadarPeer, RadarStatus } from '@localdrop/core';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../theme';
import { RadarCard } from './RadarCard';
import { Button, Card, Eyebrow, useTheme } from './ui';

interface HomeScreenProps {
  error: string | null;
  radarVisible: boolean;
  radarStatus: RadarStatus;
  radarPeers: RadarPeer[];
  onToggleRadar: () => void;
  onRequestDrop: (peer: RadarPeer) => void;
  onHost: () => void;
  onScan: () => void;
  onJoinCode: () => void;
}

const STEPS = [
  { num: '1', text: 'Tap Create a drop to generate a 6-character code & QR.' },
  { num: '2', text: 'Scan or enter the code on the second device.' },
  { num: '3', text: 'Send photos, videos, or any file directly over P2P.' },
];

export function HomeScreen({
  error,
  radarVisible,
  radarStatus,
  radarPeers,
  onToggleRadar,
  onRequestDrop,
  onHost,
  onScan,
  onJoinCode,
}: HomeScreenProps) {
  const { colors } = useTheme();
  const [showGuide, setShowGuide] = useState(true);

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {error ? (
        <View
          style={[
            styles.banner,
            {
              borderColor: 'rgba(239, 68, 68, 0.45)',
              backgroundColor: 'rgba(220, 38, 38, 0.14)',
            },
          ]}
        >
          <Text style={[styles.bannerText, { color: colors.text }]}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.pillRow}>
        <Pressable
          onPress={onHost}
          style={({ pressed }) => [
            styles.pillAction,
            { backgroundColor: colors.orange, opacity: pressed ? 0.88 : 1 },
          ]}
        >
          <Text style={[styles.pillActionPrimaryText, { color: colors.onAccent }]}>
            ↗ Create drop code
          </Text>
        </Pressable>
        <Pressable
          onPress={onScan}
          style={({ pressed }) => [
            styles.pillSwap,
            {
              borderColor: colors.borderStrong,
              backgroundColor: colors.panel,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
          accessibilityLabel="Scan QR code"
        >
          <Text style={[styles.pillSwapText, { color: colors.text }]}>⌖</Text>
        </Pressable>
        <Pressable
          onPress={onJoinCode}
          style={({ pressed }) => [
            styles.pillAction,
            {
              borderColor: colors.borderStrong,
              backgroundColor: colors.panel,
              borderWidth: 1,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
        >
          <Text style={[styles.pillActionText, { color: colors.text }]}>↘ Join with code</Text>
        </Pressable>
      </View>

      <RadarCard
        visible={radarVisible}
        status={radarStatus}
        peers={radarPeers}
        onToggleVisible={onToggleRadar}
        onRequestDrop={onRequestDrop}
      />

      {showGuide ? (
        <Card style={styles.guideCard}>
          <View style={styles.guideHead}>
            <Eyebrow>How it works</Eyebrow>
            <Pressable onPress={() => setShowGuide(false)} hitSlop={8}>
              <Text style={[styles.hideText, { color: colors.muted }]}>Hide</Text>
            </Pressable>
          </View>
          <View style={styles.steps}>
            {STEPS.map((step) => (
              <View key={step.num} style={styles.stepRow}>
                <View style={[styles.stepBadge, { backgroundColor: colors.orange }]}>
                  <Text style={styles.stepNum}>{step.num}</Text>
                </View>
                <Text style={[styles.stepText, { color: colors.muted }]}>{step.text}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : (
        <Pressable onPress={() => setShowGuide(true)} style={styles.showGuideBtn}>
          <Text style={[styles.showGuideText, { color: colors.orange }]}>Show quick-start guide</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: space.lg,
    paddingBottom: space.xxl,
  },
  hero: {
    gap: space.sm,
  },
  title: {
    fontSize: 31,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  lede: {
    fontSize: 15,
    lineHeight: 22,
  },
  banner: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bannerText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  pillAction: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  pillActionPrimaryText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  pillActionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  pillSwap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillSwapText: {
    fontSize: 18,
    fontWeight: '700',
  },
  guideCard: {
    gap: space.sm,
  },
  guideHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hideText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  steps: {
    gap: space.sm + 2,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  showGuideBtn: {
    alignItems: 'center',
    paddingVertical: space.xs,
  },
  showGuideText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
