import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space } from '../theme';
import { useTheme } from './ui';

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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(-96)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!notification) {
      Animated.parallel([
        Animated.timing(translateY, { toValue: -96, duration: 180, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]).start();
      return;
    }

    translateY.setValue(-72);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, friction: 7, tension: 220, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
  }, [notification, opacity, translateY]);

  if (!notification) return null;

  const dotColor =
    notification.tone === 'live'
      ? colors.live
      : notification.tone === 'warn'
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
            backgroundColor: colors.sheetBg,
            borderColor: dotColor,
          },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {notification.title}
          </Text>
          <Text style={[styles.body, { color: colors.muted }]} numberOfLines={2}>
            {notification.body}
          </Text>
        </View>
        {notification.actionLabel && notification.onAction ? (
          <Pressable
            onPress={() => {
              notification.onAction?.();
              onDismiss();
            }}
            style={[styles.actionBtn, { backgroundColor: colors.orange }]}
          >
            <Text style={[styles.actionText, { color: colors.onAccent }]}>
              {notification.actionLabel}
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
    borderRadius: radius.pill,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
