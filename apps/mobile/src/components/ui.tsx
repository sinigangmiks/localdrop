import type { AvatarCrop } from '@localdrop/core';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, memo, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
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
  type CornerStyle,
  type DensityMode,
  type IconStyle,
  type TextScale,
  type ThemeMode,
} from '../theme';

interface ThemeContextValue {
  mode: ThemeMode;
  accent: AccentPreset;
  icon: IconStyle;
  density: DensityMode;
  cornerStyle: CornerStyle;
  textScale: TextScale;
  highContrast: boolean;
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
  cornerStyle: 'rounded',
  textScale: 'normal',
  highContrast: false,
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

export function useScaledFont(size: number): number {
  const { textScale } = useTheme();
  return textScale === 'large' ? Math.round(size * 1.12 * 10) / 10 : size;
}

export function useCornerRadius(kind: 'card' | 'control' | 'pill'): number {
  const { cornerStyle } = useTheme();
  if (cornerStyle === 'sharp') {
    return kind === 'card' ? 10 : kind === 'control' ? 6 : 10;
  }
  if (cornerStyle === 'pill') {
    return kind === 'card' ? 28 : kind === 'control' ? 20 : radius.pill;
  }
  return kind === 'card' ? radius.lg : kind === 'control' ? 14 : radius.pill;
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
  const { colors, cornerStyle, reducedMotion } = useTheme();
  const isDisabled = disabled || loading;
  const buttonRadius = useCornerRadius(cornerStyle === 'pill' ? 'pill' : 'control');
  const labelSize = useScaledFont(14.5);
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
    if (isDisabled || reducedMotion) return;
    Animated.spring(scale, {
      toValue: 0.955,
      friction: 6,
      tension: 280,
      useNativeDriver: true,
    }).start();
  };

  const pressOut = () => {
    if (reducedMotion) {
      scale.setValue(1);
      return;
    }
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
            borderRadius: buttonRadius,
            borderColor: variant === 'primary' ? 'transparent' : colors.borderStrong,
            shadowColor: variant === 'primary' ? colors.orange : '#000',
            backgroundColor:
              variant === 'primary'
                ? colors.orange
                : variant === 'ghost'
                  ? 'transparent'
                  : colors.panelStrong,
          },
          variant === 'primary' && styles.buttonPrimaryShadow,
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
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            style={[
              styles.buttonLabel,
              { fontSize: labelSize, color: variant === 'primary' ? colors.onAccent : colors.text },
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
  const cardRadius = useCornerRadius('card');
  return (
    <View
      style={[
        styles.card,
        {
          borderRadius: cardRadius,
          borderColor: colors.border,
          backgroundColor: colors.panel,
          shadowColor: colors.tintShadow,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const fontSize = useScaledFont(12);
  return <Text style={[styles.eyebrow, { fontSize, color: colors.orange }]}>{children}</Text>;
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

interface SafeAvatarProps {
  uri?: string | null;
  crop?: AvatarCrop | null;
  size: number;
  borderRadius?: number;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  fallbackText: string;
  fallbackColor?: string;
  fallbackFontSize?: number;
}

export const SafeAvatar = memo(function SafeAvatar({
  uri,
  crop,
  size,
  borderRadius,
  backgroundColor,
  borderColor,
  borderWidth = 2,
  fallbackText,
  fallbackColor,
  fallbackFontSize,
}: SafeAvatarProps) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const resolvedRadius = borderRadius ?? Math.round(size / 2);
  const bg = backgroundColor ?? colors.orange;
  const fg = fallbackColor ?? colors.onAccent;
  const fontSize = fallbackFontSize ?? Math.max(11, Math.round(size * 0.42));
  const ar = crop?.ar && crop.ar > 0 ? crop.ar : 1;
  const imgW = crop ? (ar >= 1 ? size * ar : size) : size;
  const imgH = crop ? (ar >= 1 ? size : size / ar) : size;
  const cropTransform = crop
    ? [
        { translateX: crop.x * size },
        { translateY: crop.y * size },
        { scale: crop.scale },
      ]
    : undefined;

  return (
    <View
      style={[
        styles.avatarFrame,
        {
          width: size,
          height: size,
          borderRadius: resolvedRadius,
          backgroundColor: bg,
        },
        borderColor ? { borderColor, borderWidth } : null,
      ]}
    >
      {uri && !failed ? (
        <Image
          key={uri}
          source={{ uri }}
          style={{
            width: imgW,
            height: imgH,
            ...(cropTransform ? { transform: cropTransform } : null),
          }}
          resizeMode="cover"
          resizeMethod="resize"
          fadeDuration={0}
          onError={() => setFailed(true)}
        />
      ) : (
        <Text style={[styles.avatarFallbackText, { color: fg, fontSize }]}>{fallbackText}</Text>
      )}
    </View>
  );
});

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
  buttonPrimaryShadow: {
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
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
  avatarFrame: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackText: {
    fontWeight: '800',
  },
});
