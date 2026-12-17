import { formatRoomCode, roomJoinUrl, type SessionStatus } from '@localdrop/core';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { webAppUrl } from '../lib/env';
import type { TransferView } from '../lib/types';
import { radius, space } from '../theme';
import { QrMatrix } from './QrMatrix';
import { TransferRow } from './TransferRow';
import { Button, Card, Eyebrow, StatusDot, useTheme } from './ui';

interface RoomScreenProps {
  code: string;
  role: 'host' | 'guest';
  status: SessionStatus;
  peerName: string | null;
  transfers: TransferView[];
  connected: boolean;
  error: string | null;
  notice: string | null;
  onDismissNotice: () => void;
  onChooseFiles: () => void;
  onRequestFiles: () => void;
  onCancelTransfer: (id: string) => void;
  onSaveTransfer: (id: string) => void;
  onShareTransfer: (id: string) => void;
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
  notice,
  onDismissNotice,
  onChooseFiles,
  onRequestFiles,
  onCancelTransfer,
  onSaveTransfer,
  onShareTransfer,
  onShareCode,
  onLeave,
}: RoomScreenProps) {
  const { colors } = useTheme();
  const tone = connected ? 'live' : status === 'error' || status === 'closed' ? 'bad' : 'wait';

  const hasActive = transfers.some((t) => t.status === 'active' || t.status === 'offered');
  const hasDone = transfers.some((t) => t.status === 'done');
  const currentStep = hasDone && !hasActive ? 4 : hasActive ? 3 : connected ? 2 : 1;

  const steps = [
    { id: 1, label: 'Pairing' },
    { id: 2, label: 'Connected' },
    { id: 3, label: 'Sending' },
    { id: 4, label: 'Done' },
  ];

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={[styles.stepper, { borderColor: colors.border, backgroundColor: colors.panel }]}>
        {steps.map((step) => {
          const done = step.id < currentStep || (step.id === 4 && currentStep === 4);
          const active = !done && step.id === currentStep;
          return (
            <View key={step.id} style={styles.step}>
              <View
                style={[
                  styles.stepDot,
                  {
                    borderColor: done
                      ? colors.live
                      : active
                        ? colors.orange
                        : colors.borderStrong,
                    backgroundColor: done
                      ? colors.live
                      : active
                        ? colors.orange
                        : colors.inputBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.stepNum,
                    { color: done || active ? '#ffffff' : colors.dim },
                  ]}
                >
                  {done ? '✓' : step.id}
                </Text>
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  { color: done || active ? colors.text : colors.dim },
                ]}
              >
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>

      <Card>
        <Eyebrow>{role === 'host' ? 'Your code' : 'Joined with'}</Eyebrow>
        <Text style={[styles.code, { color: colors.orange }]}>{formatRoomCode(code)}</Text>

        {!connected ? (
          <QrMatrix value={webAppUrl ? roomJoinUrl(webAppUrl, code) : code} />
        ) : null}

        <View style={styles.statusRow}>
          <StatusDot tone={tone} />
          <Text style={[styles.status, { color: colors.muted }]}>
            {connected ? `Connected to ${peerName ?? 'the other device'}` : statusLabel(status)}
          </Text>
        </View>

        <View style={styles.actions}>
          <Button label="Share code" onPress={() => void onShareCode()} style={styles.action} />
          <Button label="Leave" variant="ghost" onPress={onLeave} style={styles.action} />
        </View>

        {error ? <Text style={[styles.error, { color: colors.red }]}>{error}</Text> : null}
      </Card>

      {notice ? (
        <View style={[styles.noticeBar, { borderColor: colors.orange, backgroundColor: colors.panel }]}>
          <Text style={[styles.noticeText, { color: colors.text }]}>{notice}</Text>
          <Pressable onPress={onDismissNotice} hitSlop={8}>
            <Text style={[styles.noticeDismiss, { color: colors.orange }]}>Dismiss</Text>
          </Pressable>
        </View>
      ) : null}

      <Card style={styles.section}>
        <View style={styles.sectionHeadRow}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Send files</Text>
          {connected ? (
            <Pressable onPress={onRequestFiles} hitSlop={8}>
              <Text style={[styles.requestLink, { color: colors.orange }]}>Request files</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={[styles.sectionHint, { color: colors.muted }]}>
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
      </Card>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Activity</Text>
        {transfers.length === 0 ? (
          <Text style={[styles.sectionHint, { color: colors.muted }]}>
            Nothing yet. Transfers appear here in both directions.
          </Text>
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
                onShare={
                  transfer.direction === 'receive' && transfer.status === 'done'
                    ? () => onShareTransfer(transfer.id)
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
    gap: space.lg,
    paddingBottom: space.xxl,
  },
  stepper: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: space.md,
    borderRadius: radius.md + 2,
    borderWidth: StyleSheet.hairlineWidth,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    fontSize: 11,
    fontWeight: '700',
  },
  stepLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  code: {
    fontSize: 40,
    fontWeight: '700',
    letterSpacing: 6,
    textAlign: 'center',
    marginTop: space.xs,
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
    fontSize: 12.5,
    lineHeight: 18,
  },
  section: {
    gap: space.md,
  },
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  requestLink: {
    fontSize: 13,
    fontWeight: '700',
  },
  noticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
  },
  noticeDismiss: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionHint: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  list: {
    gap: space.sm + 2,
  },
});
