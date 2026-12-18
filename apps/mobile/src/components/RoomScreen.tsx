import { formatRoomCode, roomJoinUrl, type GroupMember, type SessionStatus } from '@localdrop/core';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { SessionChatMessage } from '../hooks/use-drop';
import { platform, webAppUrl } from '../lib/env';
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
  peerCount: number;
  members: GroupMember[];
  deviceName?: string;
  avatarUri?: string | null;
  transfers: TransferView[];
  messages: SessionChatMessage[];
  connected: boolean;
  error: string | null;
  notice: string | null;
  onDismissNotice: () => void;
  onChooseFiles: (targetPeerId?: string) => void;
  onSendChat: (text: string) => void;
  onRequestFiles: () => void;
  onCancelTransfer: (id: string) => void;
  onSaveTransfer: (id: string) => void;
  onShareTransfer: (id: string) => void;
  onShareCode: () => Promise<void> | void;
  onReconnect: () => void;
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
  peerCount,
  members,
  deviceName,
  avatarUri,
  transfers,
  messages,
  connected,
  error,
  notice,
  onDismissNotice,
  onChooseFiles,
  onSendChat,
  onRequestFiles,
  onCancelTransfer,
  onSaveTransfer,
  onShareTransfer,
  onShareCode,
  onReconnect,
  onLeave,
}: RoomScreenProps) {
  const { colors, density } = useTheme();
  const compact = density === 'compact';
  const [chatDraft, setChatDraft] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [targetPeerId, setTargetPeerId] = useState<string>('all');
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const chatCardYRef = useRef(0);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tone = connected ? 'live' : status === 'error' || status === 'closed' ? 'bad' : 'wait';

  useEffect(() => {
    if (targetPeerId !== 'all' && !members.some((m) => m.id === targetPeerId)) {
      setTargetPeerId('all');
    }
  }, [members, targetPeerId]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const scrollToChat = useCallback(() => {
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, chatCardYRef.current - 12), animated: true });
      scrollTimerRef.current = null;
    }, 120);
  }, []);

  const handleSendChat = () => {
    if (!connected || !chatDraft.trim()) return;
    onSendChat(chatDraft);
    setChatDraft('');
  };

  const handleCopyMessage = async (id: string, text: string) => {
    await Clipboard.setStringAsync(text);
    setCopiedMsgId(id);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedMsgId((curr) => (curr === id ? null : curr));
      copyTimerRef.current = null;
    }, 1500);
  };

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
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 140 : 0}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.content, compact && styles.contentCompact]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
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
            {connected
              ? peerCount > 1
                ? `Group link · ${peerCount} devices connected`
                : `Connected to ${peerName ?? 'the other device'}`
              : statusLabel(status)}
          </Text>
        </View>

        <View style={styles.actions}>
          {status === 'closed' || status === 'error' ? (
            <Button label="Reconnect" variant="primary" onPress={onReconnect} style={styles.action} />
          ) : null}
          <Button label="Share code" onPress={() => void onShareCode()} style={styles.action} />
          <Button label="Leave" variant="ghost" onPress={onLeave} style={styles.action} />
        </View>

        {error ? <Text style={[styles.error, { color: colors.red }]}>{error}</Text> : null}

        {connected ? (
          <View style={[styles.participantsWrap, { borderTopColor: colors.border }]}>
            <Text style={[styles.participantsLabel, { color: colors.muted }]}>
              In this room ({members.length + 1})
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.participantsStrip}
            >
              <View
                style={[
                  styles.participantPill,
                  { borderColor: colors.orange, backgroundColor: colors.panelStrong },
                ]}
              >
                <View style={[styles.participantAvatar, { backgroundColor: colors.orange }]}>
                  {avatarUri ? (
                    <Image source={{ uri: avatarUri }} style={styles.participantAvatarImg} />
                  ) : (
                    <Text style={[styles.participantInitial, { color: colors.onAccent }]}>
                      {(deviceName || 'Y').slice(0, 1).toUpperCase()}
                    </Text>
                  )}
                </View>
                <Text style={[styles.participantName, { color: colors.text }]} numberOfLines={1}>
                  {deviceName ? `${deviceName} (You)` : 'You'}
                </Text>
                <Text style={[styles.participantBadge, { color: colors.muted }]}>
                  {platform === 'ios' ? 'iOS' : platform === 'android' ? 'Android' : 'Mobile'}
                </Text>
                {role === 'host' ? (
                  <View style={[styles.hostTag, { backgroundColor: colors.orange }]}>
                    <Text style={[styles.hostTagText, { color: colors.onAccent }]}>Host</Text>
                  </View>
                ) : null}
              </View>

              {members.map((m, idx) => {
                const isMemberHost = role === 'guest' && idx === 0;
                const pLabel =
                  m.platform === 'ios'
                    ? 'iOS'
                    : m.platform === 'android'
                      ? 'Android'
                      : m.platform === 'web'
                        ? 'Web'
                        : 'Peer';
                return (
                  <View
                    key={m.id}
                    style={[
                      styles.participantPill,
                      { borderColor: colors.borderStrong, backgroundColor: colors.inputBg },
                    ]}
                  >
                    <View style={[styles.participantAvatar, { backgroundColor: colors.panelStrong }]}>
                      {m.avatar ? (
                        <Image source={{ uri: m.avatar }} style={styles.participantAvatarImg} />
                      ) : (
                        <Text style={[styles.participantInitial, { color: colors.text }]}>
                          {m.name.slice(0, 1).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <Text style={[styles.participantName, { color: colors.text }]} numberOfLines={1}>
                      {m.name}
                    </Text>
                    <Text style={[styles.participantBadge, { color: colors.muted }]}>{pLabel}</Text>
                    {isMemberHost ? (
                      <View style={[styles.hostTag, { backgroundColor: colors.orange }]}>
                        <Text style={[styles.hostTagText, { color: colors.onAccent }]}>Host</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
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
        {connected && members.length > 1 ? (
          <View style={styles.recipientRow}>
            <Text style={[styles.recipientLabel, { color: colors.muted }]}>Send to</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recipientPills}>
              <Pressable
                onPress={() => setTargetPeerId('all')}
                style={[
                  styles.recipientPill,
                  {
                    borderColor: targetPeerId === 'all' ? colors.orange : colors.borderStrong,
                    backgroundColor: targetPeerId === 'all' ? colors.orange : colors.inputBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.recipientPillText,
                    { color: targetPeerId === 'all' ? colors.onAccent : colors.text },
                  ]}
                >
                  Everyone ({members.length})
                </Text>
              </Pressable>
              {members.map((m) => {
                const selected = targetPeerId === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setTargetPeerId(m.id)}
                    style={[
                      styles.recipientPill,
                      {
                        borderColor: selected ? colors.orange : colors.borderStrong,
                        backgroundColor: selected ? colors.orange : colors.inputBg,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.recipientPillText,
                        { color: selected ? colors.onAccent : colors.text },
                      ]}
                    >
                      {m.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
        <Button
          label={connected ? 'Choose files' : 'Waiting to connect…'}
          variant="primary"
          disabled={!connected}
          onPress={() => onChooseFiles(targetPeerId === 'all' ? undefined : targetPeerId)}
        />
      </Card>

      <View
        onLayout={(e) => {
          chatCardYRef.current = e.nativeEvent.layout.y;
        }}
      >
        <Card style={styles.section}>
        <View style={styles.sectionHeadRow}>
          <View>
            <Eyebrow>Temporary chat</Eyebrow>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Quick text &amp; links</Text>
          </View>
          <Text style={[styles.ephemeralTag, { color: colors.muted }]}>Clears on leave</Text>
        </View>

        {messages.length === 0 ? (
          <Text style={[styles.sectionHint, { color: colors.muted }]}>
            {connected
              ? `Send a link, note, or snippet straight to ${peerName ?? 'your other device'}.`
              : 'Connect with a device to send temporary text snippets.'}
          </Text>
        ) : (
          <View style={styles.chatList}>
            {messages.map((msg) => {
              const isMe = msg.sender === 'me';
              const senderLabel = isMe ? 'You' : msg.senderName ?? peerName ?? 'Peer';
              const bubbleAvatar = isMe ? avatarUri : msg.senderAvatar;
              return (
                <View
                  key={msg.id}
                  style={[
                    styles.chatBubble,
                    {
                      alignSelf: isMe ? 'flex-end' : 'flex-start',
                      borderColor: isMe ? colors.orange : colors.border,
                      backgroundColor: isMe ? colors.panelStrong : colors.inputBg,
                    },
                  ]}
                >
                  <View style={styles.chatHeader}>
                    <View style={[styles.chatAvatar, { backgroundColor: isMe ? colors.orange : colors.panel }]}>
                      {bubbleAvatar ? (
                        <Image source={{ uri: bubbleAvatar }} style={styles.chatAvatarImg} />
                      ) : (
                        <Text style={[styles.chatAvatarText, { color: isMe ? colors.onAccent : colors.text }]}>
                          {senderLabel.slice(0, 1).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <Text style={[styles.chatSender, { color: colors.muted }]}>{senderLabel}</Text>
                  </View>
                  <Text style={[styles.chatText, { color: colors.text }]}>{msg.text}</Text>
                  <Pressable onPress={() => void handleCopyMessage(msg.id, msg.text)} hitSlop={8}>
                    <Text style={[styles.chatCopy, { color: colors.orange }]}>
                      {copiedMsgId === msg.id ? '✓ Copied' : 'Copy text'}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

        <View style={styles.chatRow}>
          <TextInput
            value={chatDraft}
            onChangeText={setChatDraft}
            placeholder={connected ? 'Paste link or quick note…' : 'Waiting for connection…'}
            placeholderTextColor={colors.dim}
            editable={connected}
            maxLength={4000}
            returnKeyType="send"
            onFocus={scrollToChat}
            onSubmitEditing={handleSendChat}
            style={[
              styles.chatInput,
              {
                borderColor: colors.borderStrong,
                backgroundColor: colors.inputBg,
                color: colors.text,
              },
            ]}
          />
          <Pressable
            onPress={handleSendChat}
            disabled={!connected || !chatDraft.trim()}
            style={[
              styles.chatSendBtn,
              {
                backgroundColor: colors.orange,
                opacity: !connected || !chatDraft.trim() ? 0.45 : 1,
              },
            ]}
          >
            <Text style={[styles.chatSendText, { color: colors.onAccent }]}>Send</Text>
          </Pressable>
        </View>
      </Card>
      </View>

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
                    ? onSaveTransfer
                    : undefined
                }
                onShare={
                  transfer.direction === 'receive' && transfer.status === 'done'
                    ? onShareTransfer
                    : undefined
                }
              />
            ))}
          </View>
        )}
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    gap: space.lg,
    paddingBottom: space.xxl,
  },
  contentCompact: {
    gap: space.md,
  },
  participantsWrap: {
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: space.xs + 2,
  },
  participantsLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  participantsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  participantPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    maxWidth: 220,
  },
  participantAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  participantAvatarImg: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  participantInitial: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  participantName: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  participantBadge: {
    fontSize: 11,
    fontWeight: '500',
  },
  hostTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  hostTagText: {
    fontSize: 10,
    fontWeight: '700',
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
    fontVariant: ['tabular-nums'],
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
    flexWrap: 'wrap',
    gap: space.sm + 2,
    marginTop: space.lg,
  },
  action: {
    flex: 1,
    minWidth: 100,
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
  ephemeralTag: {
    fontSize: 12,
    fontWeight: '600',
  },
  chatList: {
    gap: space.sm,
  },
  chatBubble: {
    maxWidth: '86%',
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chatAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  chatAvatarImg: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  chatAvatarText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  chatSender: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  chatText: {
    fontSize: 14.5,
    lineHeight: 20,
  },
  chatCopy: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 2,
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  chatInput: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    fontSize: 14.5,
  },
  chatSendBtn: {
    minHeight: 46,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatSendText: {
    fontSize: 14,
    fontWeight: '700',
  },
  recipientRow: {
    gap: 6,
  },
  recipientLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  recipientPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recipientPill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipientPillText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
