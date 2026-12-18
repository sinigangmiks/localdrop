import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  darkColors,
  radius,
  space,
  type AccentPreset,
  type AppColors,
  type DensityMode,
  type IconStyle,
  type ThemeMode,
} from '../theme';

interface ThemeContextValue {
  mode: ThemeMode;
  accent: AccentPreset;
  icon: IconStyle;
  density: DensityMode;
  reducedMotion: boolean;
  colors: AppColors;
  toggle: () => void;
  setAccent: (accent: AccentPreset) => void;
  setIcon: (icon: IconStyle) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  accent: 'ember',
  icon: 'arrows',
  density: 'comfortable',
  reducedMotion: false,
  colors: darkColors,
  toggle: () => undefined,
  setAccent: () => undefined,
  setIcon: () => undefined,
});

export const ThemeProvider = ThemeContext.Provider;

export function useTheme() {
  return useContext(ThemeContext);
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'default' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = 'default',
  disabled = false,
  loading = false,
  style,
}: ButtonProps) {
  const { colors, reducedMotion } = useTheme();
  const isDisabled = disabled || loading;
  const scale = useRef(new Animated.Value(1)).current;
  const sheen = useRef(new Animated.Value(-1)).current;

  useEffect(() => {
    if (variant !== 'primary' || isDisabled || reducedMotion) {
      sheen.setValue(-1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(2400),
        Animated.timing(sheen, { toValue: 1, duration: 850, useNativeDriver: true }),
        Animated.timing(sheen, { toValue: -1, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isDisabled, reducedMotion, sheen, variant]);

  const pressIn = () => {
    if (isDisabled) return;
    Animated.spring(scale, {
      toValue: 0.955,
      friction: 6,
      tension: 280,
      useNativeDriver: true,
    }).start();
  };

  const pressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 240,
      useNativeDriver: true,
    }).start();
  };

  const sheenX = sheen.interpolate({
    inputRange: [-1, 1],
    outputRange: [-220, 320],
  });

  return (
    <Animated.View style={[{ transform: [{ scale }] }, isDisabled && styles.buttonDisabled, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isDisabled }}
        onPress={onPress}
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={isDisabled}
        style={[
          styles.button,
          {
            borderColor: variant === 'primary' ? 'transparent' : colors.borderStrong,
            backgroundColor:
              variant === 'primary'
                ? colors.orange
                : variant === 'ghost'
                  ? 'transparent'
                  : colors.panelStrong,
          },
        ]}
      >
        {variant === 'primary' ? (
          <LinearGradient
            colors={[colors.orange, colors.red]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        {variant === 'primary' && !isDisabled ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.sheen,
              { transform: [{ translateX: sheenX }, { skewX: '-20deg' }] },
            ]}
          />
        ) : null}

        {loading ? (
          <ActivityIndicator color={variant === 'primary' ? colors.onAccent : colors.text} />
        ) : (
          <Text
            style={[
              styles.buttonLabel,
              { color: variant === 'primary' ? colors.onAccent : colors.text },
            ]}
          >
            {label}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { borderColor: colors.border, backgroundColor: colors.panel },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.eyebrow, { color: colors.orange }]}>{children}</Text>;
}

export function StatusDot({ tone }: { tone: 'live' | 'wait' | 'bad' }) {
  const { colors, reducedMotion } = useTheme();
  const pulse = useRef(new Animated.Value(1)).current;
  const bg = tone === 'live' ? colors.live : tone === 'bad' ? colors.red : colors.amber;

  useEffect(() => {
    if (tone === 'bad' || reducedMotion) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 850, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 850, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reducedMotion, tone]);

  return <Animated.View style={[styles.dot, { backgroundColor: bg, opacity: pulse }]} />;
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: space.lg + 4,
    paddingVertical: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sheen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 64,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonLabel: {
    fontSize: 14.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  card: {
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: space.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
