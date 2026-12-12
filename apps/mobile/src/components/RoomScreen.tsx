import { formatRoomCode, type SessionStatus } from '@localdrop/core';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { TransferView } from '../lib/types';
import { colors, space } from '../theme';
import { Button, Card, Eyebrow, StatusDot } from './ui';
import { TransferRow } from './TransferRow';

interface RoomScreenProps {
  code: string;
  role: 'host' | 'guest';
  status: SessionStatus;
  peerName: string | null;
  transfers: TransferView[];
  connected: boolean;
  error: string | null;
  onChooseFiles: () => void;
  onCancelTransfer: (id: string) => void;
  onSaveTransfer: (id: string) => void;
  onShareCode: () => Promise<void> | void;
  onLeave: () => void;
}

function statusLabel(status: SessionStatus): string {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'waiting':
    case 'signaling':
    case 'connecting':
      return 'Waiting for the other device';
    case 'reconnecting':
      return 'Reconnecting';
    case 'closed':
      return 'Disconnected';
    case 'error':
      return 'Connection error';
    default:
      return 'Ready';
  }
}

export function RoomScreen({
  code,
  role,
  status,
  peerName,
  transfers,
  connected,
  error,
  onChooseFiles,
  onCancelTransfer,
  onSaveTransfer,
  onShareCode,
  onLeave,
}: RoomScreenProps) {
  const tone = connected ? 'live' : status === 'error' || status === 'closed' ? 'bad' : 'wait';

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Card>
        <Eyebrow>{role === 'host' ? 'Your code' : 'Joined with'}</Eyebrow>
        <Text style={styles.code}>{formatRoomCode(code)}</Text>

        <View style={styles.statusRow}>
          <StatusDot tone={tone} />
          <Text style={styles.status}>
            {connected ? `Connected to ${peerName ?? 'the other device'}` : statusLabel(status)}
          </Text>
        </View>

        <View style={styles.actions}>
          <Button label="Share code" onPress={() => void onShareCode()} style={styles.action} />
          <Button label="Leave" variant="ghost" onPress={onLeave} style={styles.action} />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Card>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Send files</Text>
        <Text style={styles.sectionHint}>
          {connected
            ? 'Pick anything from this device — photos, video, documents.'
            : 'You can pick files as soon as the other device joins.'}
        </Text>
        <Button
          label={connected ? 'Choose files' : 'Waiting to connect…'}
          variant="primary"
          disabled={!connected}
          onPress={onChooseFiles}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>This session</Text>
        {transfers.length === 0 ? (
          <Text style={styles.sectionHint}>Nothing yet. Transfers appear here in both directions.</Text>
        ) : (
          <View style={styles.list}>
            {transfers.map((transfer) => (
              <TransferRow
                key={transfer.id}
                transfer={transfer}
                onCancel={onCancelTransfer}
                onSave={
                  transfer.direction === 'receive' && transfer.status === 'done'
                    ? () => onSaveTransfer(transfer.id)
                    : undefined
                }
              />
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: space.xl,
    paddingBottom: space.xxl,
  },
  code: {
    color: colors.yellow,
    fontSize: 44,
    fontWeight: '700',
    letterSpacing: 6,
    textAlign: 'center',
    marginTop: space.sm,
    fontVariant: ['tabular-nums'],
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.md,
  },
  status: {
    color: colors.muted,
    fontSize: 13.5,
  },
  actions: {
    flexDirection: 'row',
    gap: space.md,
    marginTop: space.lg,
  },
  action: {
    flex: 1,
  },
  error: {
    marginTop: space.md,
    color: '#ffb4b4',
    fontSize: 12.5,
    lineHeight: 18,
  },
  section: {
    gap: space.md,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  sectionHint: {
    color: colors.muted,
    fontSize: 13.5,
    lineHeight: 20,
  },
  list: {
    gap: space.sm + 2,
  },
});
