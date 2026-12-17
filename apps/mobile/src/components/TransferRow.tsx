import { formatBytes, formatPercent } from '@localdrop/core';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TransferStatus, TransferView } from '../lib/types';
import { radius, space } from '../theme';
import { useTheme } from './ui';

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
  onCancel: (id: string) => void;
  onSave?: () => void;
}

export function TransferRow({ transfer, onCancel, onSave }: TransferRowProps) {
  const { colors } = useTheme();
  const percent = transfer.totalBytes > 0 ? (transfer.bytes / transfer.totalBytes) * 100 : 0;
  const title =
    transfer.files.length === 1 ? transfer.files[0]?.name ?? 'File' : `${transfer.files.length} files`;
  const active = transfer.status === 'offered' || transfer.status === 'active';
  const idleFill =
    transfer.status === 'failed' ||
    transfer.status === 'cancelled' ||
    transfer.status === 'declined';

  const shimmer = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (transfer.status !== 'active') {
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
  }, [shimmer, transfer.status]);

  return (
    <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.panel }]}>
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
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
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
          <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={2}>
            {STATUS_TEXT[transfer.status]}
            {transfer.status === 'active'
              ? ` · ${formatBytes(transfer.bytes)} of ${formatBytes(transfer.totalBytes)} (${formatPercent(percent)})`
              : ''}
            {transfer.error ? ` · ${transfer.error}` : ''}
          </Text>
          {active ? (
            <Pressable onPress={() => onCancel(transfer.id)} hitSlop={8}>
              <Text style={[styles.actionText, { color: colors.orange }]}>Cancel</Text>
            </Pressable>
          ) : onSave ? (
            <Pressable
              onPress={onSave}
              hitSlop={8}
              style={[styles.saveBtn, { backgroundColor: colors.orange }]}
            >
              <Text style={styles.saveBtnText}>Save file</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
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
    height: 7,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
  },
  meta: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
  actionText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  saveBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
