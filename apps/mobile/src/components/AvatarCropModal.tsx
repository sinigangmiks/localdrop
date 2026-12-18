import type { AvatarCrop } from '@localdrop/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { space } from '../theme';
import { Button, Eyebrow, useCornerRadius, useScaledFont, useTheme } from './ui';

const CROP_SIZE = 240;
const MIN_SCALE = 1;
const MAX_SCALE = 3.5;

interface AvatarCropModalProps {
  visible: boolean;
  imageUri: string | null;
  imageWidth?: number;
  imageHeight?: number;
  initialCrop?: AvatarCrop | null;
  onCancel: () => void;
  onSave: (crop: AvatarCrop) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function AvatarCropModal({
  visible,
  imageUri,
  imageWidth = 1,
  imageHeight = 1,
  initialCrop,
  onCancel,
  onSave,
}: AvatarCropModalProps) {
  const { colors } = useTheme();
  const cardRadius = useCornerRadius('card');
  const controlRadius = useCornerRadius('control');
  const titleSize = useScaledFont(18);

  const ar = useMemo(() => {
    if (imageWidth > 0 && imageHeight > 0) {
      return clamp(imageWidth / imageHeight, 0.1, 10);
    }
    return initialCrop?.ar && initialCrop.ar > 0 ? clamp(initialCrop.ar, 0.1, 10) : 1;
  }, [imageHeight, imageWidth, initialCrop?.ar]);

  const baseW = ar >= 1 ? CROP_SIZE * ar : CROP_SIZE;
  const baseH = ar >= 1 ? CROP_SIZE : CROP_SIZE / ar;

  const [scale, setScale] = useState(initialCrop?.scale ?? 1);
  const [x, setX] = useState(initialCrop?.x ?? 0);
  const [y, setY] = useState(initialCrop?.y ?? 0);

  const stateRef = useRef({ x, y, scale, baseW, baseH });
  stateRef.current = { x, y, scale, baseW, baseH };
  const panStartRef = useRef({ x: 0, y: 0 });

  const clampOffset = (nx: number, ny: number, s: number, bw = baseW, bh = baseH) => {
    const maxDx = Math.max(0, (bw * s - CROP_SIZE) / 2);
    const maxDy = Math.max(0, (bh * s - CROP_SIZE) / 2);
    const maxNormX = Math.min(0.5, maxDx / CROP_SIZE);
    const maxNormY = Math.min(0.5, maxDy / CROP_SIZE);
    return {
      x: clamp(nx, -maxNormX, maxNormX),
      y: clamp(ny, -maxNormY, maxNormY),
    };
  };

  useEffect(() => {
    if (!visible) return;
    const nextScale = clamp(initialCrop?.scale ?? 1, MIN_SCALE, MAX_SCALE);
    const clamped = clampOffset(initialCrop?.x ?? 0, initialCrop?.y ?? 0, nextScale, baseW, baseH);
    setScale(nextScale);
    setX(clamped.x);
    setY(clamped.y);
  }, [visible, imageUri, initialCrop, baseW, baseH]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          panStartRef.current = { x: stateRef.current.x, y: stateRef.current.y };
        },
        onPanResponderMove: (_evt, gestureState) => {
          const { scale: s, baseW: bw, baseH: bh } = stateRef.current;
          const nextX = panStartRef.current.x + gestureState.dx / CROP_SIZE;
          const nextY = panStartRef.current.y + gestureState.dy / CROP_SIZE;
          const clamped = clampOffset(nextX, nextY, s, bw, bh);
          setX(clamped.x);
          setY(clamped.y);
        },
      }),
    [],
  );

  const updateZoom = (next: number) => {
    const s = clamp(Math.round(next * 20) / 20, MIN_SCALE, MAX_SCALE);
    const clamped = clampOffset(x, y, s);
    setScale(s);
    setX(clamped.x);
    setY(clamped.y);
  };

  const handleReset = () => {
    setScale(1);
    setX(0);
    setY(0);
  };

  const zoomFraction = (scale - MIN_SCALE) / (MAX_SCALE - MIN_SCALE);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.sheet,
            {
              borderRadius: cardRadius,
              borderColor: colors.borderStrong,
              backgroundColor: colors.sheetBg,
            },
          ]}
        >
          <Eyebrow>Profile framing</Eyebrow>
          <Text style={[styles.title, { fontSize: titleSize, color: colors.text }]}>
            Adjust your circle crop
          </Text>

          <View style={styles.stageWrap}>
            <View style={styles.stage} {...panResponder.panHandlers}>
              {imageUri ? (
                <Image
                  source={{ uri: imageUri }}
                  style={{
                    width: baseW,
                    height: baseH,
                    transform: [
                      { translateX: x * CROP_SIZE },
                      { translateY: y * CROP_SIZE },
                      { scale },
                    ],
                  }}
                  resizeMode="cover"
                />
              ) : null}
              <View
                pointerEvents="none"
                style={[styles.ringMask, { borderColor: 'rgba(0, 0, 0, 0.58)' }]}
              />
              <View
                pointerEvents="none"
                style={[styles.accentRing, { borderColor: colors.orange }]}
              />
            </View>
          </View>

          <View style={styles.zoomRow}>
            <Pressable
              onPress={() => updateZoom(scale - 0.25)}
              accessibilityRole="button"
              accessibilityLabel="Zoom out"
              style={[
                styles.zoomBtn,
                {
                  borderRadius: controlRadius,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.inputBg,
                },
              ]}
            >
              <Text style={[styles.zoomBtnText, { color: colors.text }]}>−</Text>
            </Pressable>

            <View
              style={[styles.zoomTrack, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
              onTouchEnd={(e) => {
                const locX = e.nativeEvent.locationX;
                const trackW = 160;
                const ratio = clamp(locX / trackW, 0, 1);
                updateZoom(MIN_SCALE + ratio * (MAX_SCALE - MIN_SCALE));
              }}
            >
              <View
                style={[
                  styles.zoomFill,
                  {
                    width: `${Math.round(zoomFraction * 100)}%`,
                    backgroundColor: colors.orange,
                  },
                ]}
              />
            </View>

            <Pressable
              onPress={() => updateZoom(scale + 0.25)}
              accessibilityRole="button"
              accessibilityLabel="Zoom in"
              style={[
                styles.zoomBtn,
                {
                  borderRadius: controlRadius,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.inputBg,
                },
              ]}
            >
              <Text style={[styles.zoomBtnText, { color: colors.text }]}>+</Text>
            </Pressable>

            <Text style={[styles.zoomLabel, { color: colors.muted }]}>{scale.toFixed(1)}×</Text>
          </View>

          <View style={styles.actions}>
            <Button label="Reset" variant="ghost" onPress={handleReset} style={styles.actionSm} />
            <Button label="Cancel" variant="ghost" onPress={onCancel} style={styles.actionSm} />
            <Button
              label="Crop & save"
              variant="primary"
              onPress={() =>
                onSave({
                  x: Math.round(x * 1000) / 1000,
                  y: Math.round(y * 1000) / 1000,
                  scale: Math.round(scale * 100) / 100,
                  ar: Math.round(ar * 1000) / 1000,
                })
              }
              style={styles.actionLg}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const MASK_BORDER = 200;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: space.lg,
  },
  sheet: {
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    padding: space.xl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.md,
  },
  title: {
    fontWeight: '700',
  },
  stageWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.sm,
  },
  stage: {
    width: CROP_SIZE,
    height: CROP_SIZE,
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000',
  },
  ringMask: {
    position: 'absolute',
    width: CROP_SIZE + MASK_BORDER * 2,
    height: CROP_SIZE + MASK_BORDER * 2,
    borderRadius: (CROP_SIZE + MASK_BORDER * 2) / 2,
    borderWidth: MASK_BORDER,
  },
  accentRing: {
    position: 'absolute',
    width: CROP_SIZE,
    height: CROP_SIZE,
    borderRadius: CROP_SIZE / 2,
    borderWidth: 2,
  },
  zoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  zoomBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomBtnText: {
    fontSize: 18,
    fontWeight: '700',
  },
  zoomTrack: {
    flex: 1,
    height: 10,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  zoomFill: {
    height: '100%',
    borderRadius: 5,
  },
  zoomLabel: {
    width: 38,
    textAlign: 'right',
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.xs,
  },
  actionSm: {
    flex: 1,
  },
  actionLg: {
    flex: 1.4,
  },
});
