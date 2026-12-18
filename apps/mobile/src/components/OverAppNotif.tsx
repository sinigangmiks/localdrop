import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space } from '../theme';
import { useCornerRadius, useScaledFont, useTheme } from './ui';

export interface MobileOverAppNotification {
  id: string;
  title: string;
  body: string;
  tone?: 'accent' | 'live' | 'warn';
  actionLabel?: string;
  onAction?: () => void;
}

interface OverAppNotifProps {
  notification: MobileOverAppNotification | null;
  onDismiss: () => void;
}

export function OverAppNotif({ notification, onDismiss }: OverAppNotifProps) {
  const { colors, reducedMotion } = useTheme();
  const cardRadius = useCornerRadius('card');
  const pillRadius = useCornerRadius('pill');
  const titleSize = useScaledFont(13.5);
  const bodySize = useScaledFont(12);
  const insets = useSafeAreaInsets();
  const [rendered, setRendered] = useState<MobileOverAppNotification | null>(notification);
  const translateY = useRef(new Animated.Value(-96)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!notification) {
      if (reducedMotion) {
        translateY.setValue(-96);
        opacity.setValue(0);
        setRendered(null);
        return;
      }
      Animated.parallel([
        Animated.timing(translateY, { toValue: -96, duration: 180, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished) setRendered(null);
      });
      return;
    }

    setRendered(notification);
    if (reducedMotion) {
      translateY.setValue(0);
      opacity.setValue(1);
      return;
    }
    translateY.setValue(-72);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, friction: 7, tension: 220, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
  }, [notification, opacity, reducedMotion, translateY]);

  if (!rendered) return null;

  const dotColor =
    rendered.tone === 'live'
      ? colors.live
      : rendered.tone === 'warn'
        ? colors.amber
        : colors.orange;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        {
          top: insets.top + 8,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <Pressable
        onPress={onDismiss}
        style={[
          styles.card,
          {
            borderRadius: Math.min(cardRadius, 20),
            backgroundColor: colors.sheetBg,
            borderColor: dotColor,
          },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        <View style={styles.copy}>
          <Text style={[styles.title, { fontSize: titleSize, color: colors.text }]} numberOfLines={1}>
            {rendered.title}
          </Text>
          <Text style={[styles.body, { fontSize: bodySize, color: colors.muted }]} numberOfLines={2}>
            {rendered.body}
          </Text>
        </View>
        {rendered.actionLabel && rendered.onAction ? (
          <Pressable
            onPress={() => {
              rendered.onAction?.();
              onDismiss();
            }}
            style={[styles.actionBtn, { borderRadius: pillRadius, backgroundColor: colors.orange }]}
          >
            <Text style={[styles.actionText, { color: colors.onAccent }]}>
              {rendered.actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    zIndex: 999,
    elevation: 24,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 4,
    borderRadius: 18,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.32,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  copy: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  body: {
    fontSize: 12,
    lineHeight: 16,
  },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
