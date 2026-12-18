import { formatBytes, formatRoomCode, roomJoinUrl, type AvatarCrop, type GroupMember, type SessionStatus } from '@localdrop/core';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SessionChatMessage } from '../hooks/use-drop';
import { platform, webAppUrl } from '../lib/env';
import type { TransferView } from '../lib/types';
import { radius, space } from '../theme';
import { CheckIcon, ClipboardIcon, CloseIcon, CopyIcon, SendIcon } from './Icons';
import { QrMatrix } from './QrMatrix';
import { TransferRow } from './TransferRow';
import { Button, Card, Eyebrow, SafeAvatar, StatusDot, useCornerRadius, useScaledFont, useTheme } from './ui';

const REACTION_EMOJIS = ['👍', '❤️', '🔥', '🎉', '⚡'] as const;

interface RoomScreenProps {
  code: string;
  role: 'host' | 'guest';
  status: SessionStatus;
  peerName: string | null;
  peerCount: number;
  members: GroupMember[];
  deviceName?: string;
  avatarUri?: string | null;
  avatarCrop?: AvatarCrop | null;
  widgetEnabled?: boolean;
  keyboardOffset?: number;
  transfers: TransferView[];
  messages: SessionChatMessage[];
  reactions: Record<string, Record<string, number>>;
  typingPeers: string[];
  connected: boolean;
  error: string | null;
  notice: string | null;
  onDismissNotice: () => void;
  onChooseFiles: (targetPeerId?: string) => void;
  onSendChat: (text: string) => void;
  onReact: (targetId: string, emoji: string) => void;
  onTyping: (active: boolean) => void;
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
  avatarCrop,
  widgetEnabled = true,
  keyboardOffset = 140,
  transfers,
  messages,
  reactions,
  typingPeers,
  connected,
  error,
  notice,
  onDismissNotice,
  onChooseFiles,
  onSendChat,
  onReact,
  onTyping,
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
  const { width } = useWindowDimensions();
  const isNarrow = width <= 360;
  const insets = useSafeAreaInsets();
  const bottomPad = insets.bottom + (widgetEnabled ? 88 : 28);
  const controlRadius = useCornerRadius('control');
  const pillRadius = useCornerRadius('pill');
  const chatFontSize = useScaledFont(14.5);
  const sectionTitleSize = useScaledFont(16);
  const hintSize = useScaledFont(13.5);
  const [chatDraft, setChatDraft] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [openReactMsgId, setOpenReactMsgId] = useState<string | null>(null);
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
    onTyping(false);
    setChatDraft('');
  };

  const handlePaste = async () => {
    if (!connected) return;
    const text = (await Clipboard.getStringAsync()).trim();
    if (!text) return;
    setChatDraft((prev) => (prev ? `${prev} ${text}` : text).slice(0, 4000));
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
  const sessionFileCount = transfers.reduce(
    (sum, t) => (t.status === 'done' ? sum + t.files.length : sum),
    0,
  );
  const sessionBytesTransferred = transfers.reduce(
    (sum, t) => (t.status === 'done' || t.status === 'active' ? sum + t.bytes : sum),
    0,
  );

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
      keyboardVerticalOffset={Platform.OS === 'ios' ? keyboardOffset : 0}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          compact && styles.contentCompact,
          { paddingBottom: bottomPad },
        ]}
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
                  {done ? <CheckIcon color="#ffffff" size={12} /> : <Text style={[styles.stepNum, { color: active ? '#ffffff' : colors.dim }]}>{step.id}</Text>}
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
        <Text
          style={[
            styles.code,
            isNarrow && styles.codeNarrow,
            { color: colors.orange },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {formatRoomCode(code)}
        </Text>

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
                <SafeAvatar
                  uri={avatarUri}
                  crop={avatarCrop}
                  size={20}
                  borderRadius={10}
                  backgroundColor={colors.orange}
                  fallbackText={(deviceName || 'Y').slice(0, 1).toUpperCase()}
                  fallbackColor={colors.onAccent}
                  fallbackFontSize={10}
                />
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
                    <SafeAvatar
                      uri={m.avatar}
                      crop={m.avatarCrop}
                      size={20}
                      borderRadius={10}
                      backgroundColor={colors.panelStrong}
                      fallbackText={m.name.slice(0, 1).toUpperCase()}
                      fallbackColor={colors.text}
                      fallbackFontSize={10}
                    />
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
        <View
          style={[
            styles.noticeBar,
            { borderRadius: controlRadius, borderColor: colors.orange, backgroundColor: colors.panel },
          ]}
        >
          <Text style={[styles.noticeText, { color: colors.text }]}>{notice}</Text>
          <Pressable onPress={onDismissNotice} hitSlop={8}>
            <Text style={[styles.noticeDismiss, { color: colors.orange }]}>Dismiss</Text>
          </Pressable>
        </View>
      ) : null}

      <Card style={styles.section}>
        <View style={styles.sectionHeadRow}>
          <Text style={[styles.sectionTitle, { fontSize: sectionTitleSize, color: colors.text }]}>Send files</Text>
          {connected ? (
            <Pressable onPress={onRequestFiles} hitSlop={8}>
              <Text style={[styles.requestLink, { color: colors.orange }]}>Request files</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={[styles.sectionHint, { fontSize: hintSize, color: colors.muted }]}>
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
            {messages.map((msg, idx) => {
              const isMe = msg.sender === 'me';
              const prev = idx > 0 ? messages[idx - 1] : null;
              const isGrouped =
                Boolean(prev) &&
                prev!.sender === msg.sender &&
                (isMe || prev!.senderName === msg.senderName);
              const senderLabel = isMe ? 'You' : msg.senderName ?? peerName ?? 'Peer';
              const matchedMemberAvatar = !isMe
                ? members.find((m) => m.name === msg.senderName)?.avatar
                : undefined;
              const bubbleAvatar = isMe ? avatarUri : (msg.senderAvatar ?? matchedMemberAvatar);
              const msgReactions = reactions[msg.id] ?? {};
              const activeReactions = REACTION_EMOJIS.filter((e) => (msgReactions[e] ?? 0) > 0);
              const trayOpen = openReactMsgId === msg.id;
              const timeLabel = new Date(msg.ts).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <View
                  key={msg.id}
                  style={[
                    styles.chatBubble,
                    isGrouped && styles.chatBubbleGrouped,
                    {
                      borderRadius: controlRadius,
                      alignSelf: isMe ? 'flex-end' : 'flex-start',
                      borderColor: isMe ? colors.orange : colors.border,
                      backgroundColor: isMe ? colors.panelStrong : colors.inputBg,
                    },
                  ]}
                >
                  {!isGrouped ? (
                    <View style={styles.chatHeader}>
                      <SafeAvatar
                        uri={bubbleAvatar}
                        crop={isMe ? avatarCrop : members.find((m) => m.name === msg.senderName)?.avatarCrop}
                        size={20}
                        borderRadius={10}
                        backgroundColor={isMe ? colors.orange : colors.panel}
                        fallbackText={senderLabel.slice(0, 1).toUpperCase()}
                        fallbackColor={isMe ? colors.onAccent : colors.text}
                        fallbackFontSize={10}
                      />
                      <Text style={[styles.chatSender, { color: colors.muted }]}>{senderLabel}</Text>
                    </View>
                  ) : null}

                  <Text style={[styles.chatText, { fontSize: chatFontSize, color: colors.text }]}>{msg.text}</Text>

                  <View style={styles.chatFoot}>
                    <View style={styles.chatMetaActions}>
                      <Text style={[styles.chatTime, { color: colors.dim }]}>{timeLabel}</Text>
                      <Pressable onPress={() => void handleCopyMessage(msg.id, msg.text)} hitSlop={8} style={styles.copyBtn}>
                        {copiedMsgId === msg.id ? (
                          <CheckIcon color={colors.orange} size={12} />
                        ) : (
                          <CopyIcon color={colors.orange} size={12} />
                        )}
                        <Text style={[styles.chatCopy, { color: colors.orange }]}>
                          {copiedMsgId === msg.id ? 'Copied' : 'Copy'}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.reactRow}>
                      {activeReactions.map((emoji) => (
                        <Pressable
                          key={emoji}
                          onPress={() => onReact(msg.id, emoji)}
                          style={[
                            styles.reactPill,
                            {
                              borderColor: colors.orange,
                              backgroundColor: colors.panel,
                            },
                          ]}
                        >
                          <Text style={styles.reactEmoji}>{emoji}</Text>
                          <Text style={[styles.reactCount, { color: colors.text }]}>
                            {msgReactions[emoji]}
                          </Text>
                        </Pressable>
                      ))}
                      <Pressable
                        onPress={() => setOpenReactMsgId(trayOpen ? null : msg.id)}
                        accessibilityRole="button"
                        accessibilityLabel="Add reaction"
                        style={[
                          styles.reactAddBtn,
                          {
                            borderColor: trayOpen ? colors.orange : colors.border,
                            backgroundColor: trayOpen ? colors.panelStrong : colors.sheetBg,
                          },
                        ]}
                      >
                        {trayOpen ? (
                          <CloseIcon color={colors.muted} size={11} />
                        ) : (
                          <Text style={[styles.reactAddText, { color: colors.muted }]}>+</Text>
                        )}
                      </Pressable>
                    </View>

                    {trayOpen ? (
                      <View
                        style={[
                          styles.reactTray,
                          { borderColor: colors.borderStrong, backgroundColor: colors.sheetBg },
                        ]}
                      >
                        {REACTION_EMOJIS.map((emoji) => (
                          <Pressable
                            key={emoji}
                            onPress={() => {
                              onReact(msg.id, emoji);
                              setOpenReactMsgId(null);
                            }}
                            style={styles.reactTrayItem}
                          >
                            <Text style={styles.reactTrayEmoji}>{emoji}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {typingPeers.length > 0 ? (
          <Text style={[styles.typingLine, { color: colors.muted }]}>
            {typingPeers.join(', ')} {typingPeers.length === 1 ? 'is' : 'are'} typing…
          </Text>
        ) : null}

        <View style={styles.chatRow}>
          <Pressable
            onPress={() => void handlePaste()}
            disabled={!connected}
            accessibilityRole="button"
            accessibilityLabel="Paste from clipboard"
            style={[
              styles.pasteBtn,
              {
                borderRadius: pillRadius,
                borderColor: colors.borderStrong,
                backgroundColor: colors.inputBg,
                opacity: connected ? 1 : 0.45,
              },
            ]}
          >
            <ClipboardIcon color={colors.text} size={18} />
          </Pressable>
          <TextInput
            value={chatDraft}
            onChangeText={(next) => {
              setChatDraft(next);
              if (connected) onTyping(next.trim().length > 0);
            }}
            placeholder={connected ? 'Paste link or quick note…' : 'Waiting for connection…'}
            placeholderTextColor={colors.dim}
            editable={connected}
            maxLength={4000}
            returnKeyType="send"
            onFocus={scrollToChat}
            onBlur={() => onTyping(false)}
            onSubmitEditing={handleSendChat}
            style={[
              styles.chatInput,
              {
                borderRadius: pillRadius,
                fontSize: chatFontSize,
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
                borderRadius: pillRadius,
                backgroundColor: colors.orange,
                opacity: !connected || !chatDraft.trim() ? 0.45 : 1,
              },
            ]}
          >
            <SendIcon color={colors.onAccent} size={16} />
          </Pressable>
        </View>
      </Card>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeadRow}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Activity</Text>
          {transfers.length > 0 ? (
            <View style={[styles.statsPill, { borderColor: colors.border, backgroundColor: colors.panel }]}>
              <Text style={[styles.statsText, { color: colors.muted }]}>
                {sessionFileCount} {sessionFileCount === 1 ? 'file' : 'files'} · {formatBytes(sessionBytesTransferred)} transferred
              </Text>
            </View>
          ) : null}
        </View>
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
                reactions={reactions[transfer.id]}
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
                onReact={onReact}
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
  codeNarrow: {
    fontSize: 32,
    letterSpacing: 4,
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
    gap: space.sm,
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
  chatBubbleGrouped: {
    marginTop: -4,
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
  chatFoot: {
    gap: 6,
    marginTop: 2,
  },
  chatMetaActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  chatTime: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  reactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  reactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reactAddBtn: {
    minWidth: 26,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactAddText: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 15,
  },
  reactTray: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  reactTrayItem: {
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  reactTrayEmoji: {
    fontSize: 15,
  },
  reactEmoji: {
    fontSize: 12,
  },
  reactCount: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  typingLine: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  pasteBtn: {
    width: 46,
    height: 46,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteBtnText: {
    fontSize: 16,
  },
  statsPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statsText: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
