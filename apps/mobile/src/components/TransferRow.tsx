import { formatBytes, formatPercent } from '@localdrop/core';
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TransferStatus, TransferView } from '../lib/types';
import { radius, space } from '../theme';
import { useCornerRadius, useScaledFont, useTheme } from './ui';

const LARGE_TRANSFER_BYTES = 500 * 1024 * 1024;
const REACTION_EMOJIS = ['👍', '❤️', '🔥', '🎉', '⚡'] as const;

function formatEta(remainingBytes: number, speedBps: number): string {
  if (speedBps <= 0 || remainingBytes <= 0) return '';
  const secs = Math.ceil(remainingBytes / speedBps);
  if (secs < 60) return `${secs}s left`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s left`;
  return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m left`;
}

const STATUS_TEXT: Record<TransferStatus, string> = {
  offered: 'Waiting for the other device',
  active: 'Transferring',
  done: 'Complete',
  declined: 'Declined',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

interface TransferRowProps {
  transfer: TransferView;
  reactions?: Record<string, number>;
  onCancel: (id: string) => void;
  onSave?: (id: string) => void;
  onShare?: (id: string) => void;
  onReact?: (id: string, emoji: string) => void;
}

export const TransferRow = memo(function TransferRow({
  transfer,
  reactions,
  onCancel,
  onSave,
  onShare,
  onReact,
}: TransferRowProps) {
  const { colors, density, reducedMotion } = useTheme();
  const compact = density === 'compact';
  const rowRadius = useCornerRadius('card');
  const btnRadius = useCornerRadius('control');
  const nameSize = useScaledFont(14);
  const metaSize = useScaledFont(12);
  const rawPercent = transfer.totalBytes > 0 ? (transfer.bytes / transfer.totalBytes) * 100 : 0;
  const percent = Math.min(100, Math.max(0, rawPercent));
  const title =
    transfer.files.length === 1 ? transfer.files[0]?.name ?? 'File' : `${transfer.files.length} files`;
  const active = transfer.status === 'offered' || transfer.status === 'active';
  const idleFill =
    transfer.status === 'failed' ||
    transfer.status === 'cancelled' ||
    transfer.status === 'declined';

  const startedAtRef = useRef<number | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (transfer.status !== 'active') return;
    if (!startedAtRef.current) startedAtRef.current = Date.now();
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [transfer.status]);

  const elapsedSec = startedAtRef.current
    ? Math.max(0.4, (Date.now() - startedAtRef.current) / 1000)
    : 0;
  const speedBps =
    transfer.status === 'active' && elapsedSec > 0 && transfer.bytes > 0
      ? transfer.bytes / elapsedSec
      : 0;
  const remainingBytes = Math.max(0, transfer.totalBytes - transfer.bytes);
  const eta = transfer.status === 'active' ? formatEta(remainingBytes, speedBps) : '';
  const isLarge = transfer.totalBytes > LARGE_TRANSFER_BYTES;

  const shimmer = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (transfer.status !== 'active' || reducedMotion) {
      shimmer.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 0.55, duration: 600, useNativeDriver: true }),
        Animated.timing(shimmer, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, shimmer, transfer.status]);

  return (
    <View
      style={[
        styles.row,
        compact && styles.rowCompact,
        { borderRadius: Math.min(rowRadius, 18), borderColor: colors.border, backgroundColor: colors.panel },
      ]}
    >
      <View
        style={[
          styles.badge,
          {
            backgroundColor:
              transfer.direction === 'send'
                ? 'rgba(234, 88, 12, 0.18)'
                : 'rgba(220, 38, 38, 0.18)',
          },
        ]}
      >
        <Text
          style={[
            styles.badgeText,
            { color: transfer.direction === 'send' ? colors.orange : colors.red },
          ]}
        >
          {transfer.direction === 'send' ? '↑' : '↓'}
        </Text>
      </View>

      <View style={styles.body}>
        <View style={styles.top}>
          <Text style={[styles.name, { fontSize: nameSize, color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.size, { color: colors.muted }]}>
            {formatBytes(transfer.totalBytes)}
          </Text>
        </View>

        <View style={[styles.track, { backgroundColor: colors.border }]}>
          <Animated.View
            style={[
              styles.fill,
              {
                width: `${transfer.status === 'done' ? 100 : percent}%`,
                opacity: shimmer,
                backgroundColor:
                  transfer.status === 'done'
                    ? colors.live
                    : idleFill
                      ? colors.dim
                      : colors.orange,
              },
            ]}
          />
        </View>

        <View style={styles.metaRow}>
          <Text style={[styles.meta, { fontSize: metaSize, color: colors.muted }]} numberOfLines={2}>
            {STATUS_TEXT[transfer.status]}
            {transfer.status === 'active'
              ? ` · ${formatBytes(transfer.bytes)} / ${formatBytes(transfer.totalBytes)} (${formatPercent(percent)})${
                  speedBps > 0 ? ` · ${formatBytes(speedBps)}/s${eta ? ` · ${eta}` : ''}` : ''
                }`
              : ''}
            {isLarge && active ? ' · Large (>500 MB): keep app open' : ''}
            {transfer.error ? ` · ${transfer.error}` : ''}
          </Text>
          <View style={styles.rowActions}>
            {active ? (
              <Pressable onPress={() => onCancel(transfer.id)} hitSlop={8}>
                <Text style={[styles.actionText, { color: colors.orange }]}>Cancel</Text>
              </Pressable>
            ) : (
              <>
                {onShare ? (
                  <Pressable
                    onPress={() => onShare(transfer.id)}
                    hitSlop={8}
                    style={[styles.shareBtn, { borderRadius: btnRadius, borderColor: colors.borderStrong }]}
                  >
                    <Text style={[styles.actionText, { color: colors.text }]}>Share</Text>
                  </Pressable>
                ) : null}
                {onSave ? (
                  <Pressable
                    onPress={() => onSave(transfer.id)}
                    hitSlop={8}
                    style={[styles.saveBtn, { borderRadius: btnRadius, backgroundColor: colors.orange }]}
                  >
                    <Text style={[styles.saveBtnText, { color: colors.onAccent }]}>Save to device</Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        </View>

        {transfer.status === 'done' && onReact ? (
          <View style={styles.reactRow}>
            {REACTION_EMOJIS.map((emoji) => {
              const count = reactions?.[emoji] ?? 0;
              return (
                <Pressable
                  key={emoji}
                  onPress={() => onReact(transfer.id, emoji)}
                  style={[
                    styles.reactPill,
                    {
                      borderColor: count > 0 ? colors.orange : colors.border,
                      backgroundColor: count > 0 ? colors.panelStrong : colors.inputBg,
                    },
                  ]}
                >
                  <Text style={styles.reactEmoji}>{emoji}</Text>
                  {count > 0 ? (
                    <Text style={[styles.reactCount, { color: colors.text }]}>{count}</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowCompact: {
    gap: space.sm + 2,
    padding: space.sm + 2,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 16,
    fontWeight: '700',
  },
  body: {
    flex: 1,
    gap: space.sm,
  },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space.md,
  },
  name: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  size: {
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  meta: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  shareBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  saveBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '700',
  },
  reactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  reactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reactEmoji: {
    fontSize: 12.5,
  },
  reactCount: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
