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
  type IconStyle,
  type ThemeMode,
} from '../theme';

interface ThemeContextValue {
  mode: ThemeMode;
  accent: AccentPreset;
  icon: IconStyle;
  colors: AppColors;
  toggle: () => void;
  setAccent: (accent: AccentPreset) => void;
  setIcon: (icon: IconStyle) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  accent: 'ember',
  icon: 'arrows',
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
  const { colors } = useTheme();
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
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
        pressed && !isDisabled && styles.buttonPressed,
        isDisabled && styles.buttonDisabled,
        style,
      ]}
    >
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
  const { colors } = useTheme();
  const pulse = useRef(new Animated.Value(1)).current;
  const bg = tone === 'live' ? colors.live : tone === 'bad' ? colors.red : colors.amber;

  useEffect(() => {
    if (tone === 'bad') {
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
  }, [pulse, tone]);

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
  },
  buttonPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.985 }],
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
  },
  eyebrow: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: space.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
