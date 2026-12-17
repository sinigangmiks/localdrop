import { formatRoomCode, roomJoinUrl, type GroupMember, type SessionStatus } from '@localdrop/core';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Image,
  Keyboard,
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
import { webAppUrl } from '../lib/env';
import type { TransferView } from '../lib/types';
import { radius, space } from '../theme';
import { QrMatrix } from './QrMatrix';
import { RoomIcon } from './Icons';
import { TransferRow } from './TransferRow';
import { Button, Card, Eyebrow, StatusDot, useTheme } from './ui';

interface RoomScreenProps {
  code: string;
  role: 'host' | 'guest';
  status: SessionStatus;
  peerName: string | null;
  peerCount: number;
  members: GroupMember[];
  myAvatar?: string | null;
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
  onLeave: (destroyRoom?: boolean) => void;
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
  myAvatar,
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
  onLeave,
}: RoomScreenProps) {
  const { colors } = useTheme();
  const [chatDraft, setChatDraft] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [targetPeerId, setTargetPeerId] = useState<string>('all');
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const tone = connected ? 'live' : status === 'error' || status === 'closed' ? 'bad' : 'wait';

  useEffect(() => {
    if (targetPeerId !== 'all' && !members.some((m) => m.id === targetPeerId)) {
      setTargetPeerId('all');
    }
  }, [members, targetPeerId]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates.height);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleSendChat = () => {
    if (!connected || !chatDraft.trim()) return;
    onSendChat(chatDraft);
    setChatDraft('');
  };

  const handleCopyMessage = async (id: string, text: string) => {
    await Clipboard.setStringAsync(text);
    setCopiedMsgId(id);
    setTimeout(() => setCopiedMsgId((curr) => (curr === id ? null : curr)), 1500);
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
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 140 : 96}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          keyboardHeight > 0 && { paddingBottom: space.xxl + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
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
        <View style={styles.roomEyebrowRow}>
          <RoomIcon color={colors.orange} size={14} />
          <Eyebrow>{role === 'host' ? 'Your room code' : 'Joined room'}</Eyebrow>
        </View>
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
          <Button label="Share code" onPress={() => void onShareCode()} style={styles.action} />
          <Button
            label={role === 'host' && peerCount > 1 ? 'Leave' : 'Leave'}
            variant="ghost"
            onPress={() => onLeave(false)}
            style={styles.action}
          />
          {role === 'host' && peerCount > 0 ? (
            <Button
              label="End room"
              variant="ghost"
              onPress={() => onLeave(true)}
              style={styles.action}
            />
          ) : null}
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
              const author = isMe ? 'You' : msg.senderName ?? peerName ?? 'Peer';
              const avatar = isMe ? msg.senderAvatar ?? myAvatar : msg.senderAvatar;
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
                  <View style={styles.chatAuthorRow}>
                    {avatar ? (
                      <Image source={{ uri: avatar }} style={styles.chatAvatar} />
                    ) : (
                      <View style={[styles.chatAvatarFallback, { backgroundColor: colors.orange }]}>
                        <Text style={styles.chatAvatarFallbackText}>
                          {author.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <Text style={[styles.chatSender, { color: colors.muted }]}>{author}</Text>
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
            onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120)}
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
    minHeight: 44,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    fontSize: 14.5,
  },
  chatSendBtn: {
    minHeight: 44,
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
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipientPillText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  roomEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chatAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chatAvatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  chatAvatarFallback: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatAvatarFallbackText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
});
