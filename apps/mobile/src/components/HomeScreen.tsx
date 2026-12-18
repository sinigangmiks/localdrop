import type { AvatarCrop, RadarPeer, RadarStatus } from '@localdrop/core';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space } from '../theme';
import { ArrowDownLeftIcon, ArrowUpRightIcon, QrScanIcon } from './Icons';
import { RadarCard } from './RadarCard';
import { Card, Eyebrow, useCornerRadius, useScaledFont, useTheme } from './ui';

interface HomeScreenProps {
  error: string | null;
  radarVisible: boolean;
  radarStatus: RadarStatus;
  radarPeers: RadarPeer[];
  avatarUri?: string | null;
  avatarCrop?: AvatarCrop | null;
  widgetEnabled?: boolean;
  onToggleRadar: () => void;
  onRefreshRadar: () => void;
  onRequestDrop: (peer: RadarPeer) => void;
  onHost: () => void;
  onScan: () => void;
  onJoinCode: () => void;
}

const STEPS = [
  { num: '1', text: 'Tap Create drop to generate a 6-character code & QR.' },
  { num: '2', text: 'Scan or enter the code on the second device.' },
  { num: '3', text: 'Send photos, videos, or any file directly over P2P.' },
];

export function HomeScreen({
  error,
  radarVisible,
  radarStatus,
  radarPeers,
  avatarUri,
  avatarCrop,
  widgetEnabled = true,
  onToggleRadar,
  onRefreshRadar,
  onRequestDrop,
  onHost,
  onScan,
  onJoinCode,
}: HomeScreenProps) {
  const { colors, density, reducedMotion } = useTheme();
  const compact = density === 'compact';
  const { width } = useWindowDimensions();
  const isNarrow = width <= 360;
  const insets = useSafeAreaInsets();
  const bottomPad = insets.bottom + (widgetEnabled ? 88 : 28);
  const pillRadius = useCornerRadius('pill');
  const cardRadius = useCornerRadius('card');
  const actionFontSize = useScaledFont(14.5);
  const stepFontSize = useScaledFont(13);
  const [showGuide, setShowGuide] = useState(true);
  const hostScale = useRef(new Animated.Value(1)).current;
  const scanScale = useRef(new Animated.Value(1)).current;
  const joinScale = useRef(new Animated.Value(1)).current;

  const bounce = (val: Animated.Value, to: number) => {
    if (reducedMotion) return;
    Animated.spring(val, { toValue: to, friction: 6, tension: 260, useNativeDriver: true }).start();
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        compact && styles.containerCompact,
        { paddingBottom: bottomPad },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {error ? (
        <View
          style={[
            styles.banner,
            {
              borderRadius: Math.min(cardRadius, 18),
              borderColor: 'rgba(239, 68, 68, 0.45)',
              backgroundColor: 'rgba(220, 38, 38, 0.14)',
            },
          ]}
        >
          <Text style={[styles.bannerText, { color: colors.text }]}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.pillRow}>
        <Animated.View style={[styles.pillFlex, { transform: [{ scale: hostScale }] }]}>
          <Pressable
            onPress={onHost}
            onPressIn={() => bounce(hostScale, 0.955)}
            onPressOut={() => bounce(hostScale, 1)}
            style={[
              styles.pillAction,
              { borderRadius: pillRadius, shadowColor: colors.orange },
              isNarrow && styles.pillActionNarrow,
            ]}
          >
            <LinearGradient
              colors={[colors.orange, colors.red]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.pillInner}>
              <ArrowUpRightIcon color={colors.onAccent} size={16} />
              <Text
                style={[styles.pillActionPrimaryText, { fontSize: actionFontSize, color: colors.onAccent }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                Create drop
              </Text>
            </View>
          </Pressable>
        </Animated.View>

        <Animated.View style={{ transform: [{ scale: scanScale }] }}>
          <Pressable
            onPress={onScan}
            onPressIn={() => bounce(scanScale, 0.92)}
            onPressOut={() => bounce(scanScale, 1)}
            style={[
              styles.pillSwap,
              {
                borderRadius: pillRadius === 10 ? 10 : 24,
                borderColor: colors.borderStrong,
                backgroundColor: colors.panel,
              },
            ]}
            accessibilityLabel="Scan QR code"
          >
            <QrScanIcon color={colors.text} size={20} />
          </Pressable>
        </Animated.View>

        <Animated.View style={[styles.pillFlex, { transform: [{ scale: joinScale }] }]}>
          <Pressable
            onPress={onJoinCode}
            onPressIn={() => bounce(joinScale, 0.955)}
            onPressOut={() => bounce(joinScale, 1)}
            style={[
              styles.pillAction,
              {
                borderRadius: pillRadius,
                borderColor: colors.borderStrong,
                backgroundColor: colors.panel,
                borderWidth: 1,
              },
              isNarrow && styles.pillActionNarrow,
            ]}
          >
            <View style={styles.pillInner}>
              <ArrowDownLeftIcon color={colors.text} size={16} />
              <Text
                style={[styles.pillActionText, { fontSize: actionFontSize, color: colors.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                Join drop
              </Text>
            </View>
          </Pressable>
        </Animated.View>
      </View>

      <RadarCard
        visible={radarVisible}
        status={radarStatus}
        peers={radarPeers}
        avatarUri={avatarUri}
        avatarCrop={avatarCrop}
        onToggleVisible={onToggleRadar}
        onRefresh={onRefreshRadar}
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
                <Text style={[styles.stepText, { fontSize: stepFontSize, color: colors.muted }]}>{step.text}</Text>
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
  },
  containerCompact: {
    gap: space.md,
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
  pillFlex: {
    flex: 1,
  },
  pillAction: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  pillActionNarrow: {
    paddingHorizontal: 10,
  },
  pillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pillActionPrimaryText: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '700',
  },
  pillActionText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  pillSwap: {
    width: 48,
    height: 48,
    borderRadius: 24,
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
