import { formatBytes, formatPercent } from '@localdrop/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TransferStatus, TransferView } from '../lib/types';
import { colors, radius, space } from '../theme';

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
  const percent = transfer.totalBytes > 0 ? (transfer.bytes / transfer.totalBytes) * 100 : 0;
  const title =
    transfer.files.length === 1 ? transfer.files[0]?.name ?? 'File' : `${transfer.files.length} files`;
  const active = transfer.status === 'offered' || transfer.status === 'active';

  return (
    <View style={styles.row}>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{transfer.direction === 'send' ? '↑' : '↓'}</Text>
      </View>

      <View style={styles.body}>
        <View style={styles.top}>
          <Text style={styles.name} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.size}>{formatBytes(transfer.totalBytes)}</Text>
        </View>

        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              { width: `${transfer.status === 'done' ? 100 : percent}%` },
              (transfer.status === 'failed' ||
                transfer.status === 'cancelled' ||
                transfer.status === 'declined') && styles.fillIdle,
            ]}
          />
        </View>

        <View style={styles.metaRow}>
          <Text style={styles.meta} numberOfLines={2}>
            {STATUS_TEXT[transfer.status]}
            {transfer.status === 'active'
              ? ` · ${formatBytes(transfer.bytes)} of ${formatBytes(transfer.totalBytes)} (${formatPercent(percent)})`
              : ''}
            {transfer.error ? ` · ${transfer.error}` : ''}
          </Text>
          {active ? (
            <Pressable onPress={() => onCancel(transfer.id)} hitSlop={8}>
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
          ) : onSave ? (
            <Pressable onPress={onSave} hitSlop={8}>
              <Text style={styles.cancel}>Save</Text>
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
    borderColor: colors.border,
    backgroundColor: 'rgba(255, 255, 255, 0.025)',
  },
  badge: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(225, 6, 0, 0.2)',
  },
  badgeText: {
    color: colors.text,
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
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  size: {
    color: colors.muted,
    fontSize: 12.5,
  },
  track: {
    height: 4,
    borderRadius: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 0,
    backgroundColor: colors.yellow,
  },
  fillIdle: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
  },
  meta: {
    flex: 1,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    fontVariant: ['tabular-nums'],
  },
  cancel: {
    color: colors.yellow,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
});
