import type { GroupMember } from '@localdrop/core';
import { memo, useEffect, useRef, useState, type FormEvent } from 'react';
import { avatarCropStyle, resolveAvatarSrc } from '../lib/avatar-cache';
import { copyText } from '../lib/clipboard';
import type { SessionChatMessage } from '../lib/use-local-drop';
import { CheckIcon, ClipboardIcon, SendIcon, SparklesIcon } from './Icons';

const REACTION_EMOJIS = ['👍', '❤️', '🔥', '🎉', '⚡'] as const;

interface TempChatProps {
  messages: SessionChatMessage[];
  peerName: string | null;
  selfAvatar?: string;
  members?: GroupMember[];
  connected: boolean;
  onSend: (text: string) => void;
  reactions?: Record<string, Record<string, number>>;
  onReact?: (targetId: string, emoji: string) => void;
  typingPeers?: string[];
  onTyping?: (active: boolean) => void;
  pastedText?: { text: string; seq: number } | null;
}

export const TempChat = memo(function TempChat({
  messages,
  peerName,
  selfAvatar,
  members,
  connected,
  onSend,
  reactions,
  onReact,
  typingPeers = [],
  onTyping,
  pastedText,
}: TempChatProps) {
  const [draft, setDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openPickerId, setOpenPickerId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!pastedText?.text || !connected) return;
    setDraft((prev) => (prev ? `${prev} ${pastedText.text}` : pastedText.text).slice(0, 4000));
    inputRef.current?.focus();
  }, [connected, pastedText]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 1500);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!connected || !draft.trim()) return;
    onSend(draft);
    onTyping?.(false);
    setDraft('');
  };

  const handlePasteClipboard = async () => {
    if (!connected) return;
    try {
      const text = (await navigator.clipboard?.readText())?.trim();
      if (text) {
        setDraft((prev) => (prev ? `${prev} ${text}` : text).slice(0, 4000));
        onTyping?.(true);
      }
    } catch {
      // Clipboard read may be blocked; focus input so user can paste manually.
    }
    inputRef.current?.focus();
  };

  const handleCopy = async (id: string, text: string) => {
    if (await copyText(text)) setCopiedId(id);
  };

  return (
    <section className="card chat-card fade-in" aria-label="Temporary chat">
      <div className="card-head row-head">
        <div>
          <span className="eyebrow">Temporary chat</span>
          <h2>Quick text &amp; links</h2>
        </div>
        <span className="chat-ephemeral-badge">Clears on leave</span>
      </div>

      {messages.length === 0 ? (
        <div className="chat-empty-state">
          <p className="empty-state">
            {connected
              ? `Send a link, note, or snippet straight to ${peerName ?? 'your other device'}. Nothing is saved after you leave.`
              : 'Connect with a device to send temporary text snippets.'}
          </p>
        </div>
      ) : (
        <ul className="chat-list" ref={listRef}>
          {messages.map((msg, index) => {
            const prev = index > 0 ? messages[index - 1] : undefined;
            const isGrouped =
              Boolean(prev) &&
              prev!.sender === msg.sender &&
              prev!.senderId === msg.senderId &&
              prev!.senderName === msg.senderName;
            const label = msg.sender === 'me' ? 'You' : msg.senderName ?? peerName ?? 'Peer';
            const matchedMember =
              msg.sender === 'peer'
                ? members?.find(
                    (m) =>
                      (msg.senderId && m.id === msg.senderId) ||
                      (msg.senderName && m.name === msg.senderName),
                  )
                : undefined;
            const rawAvatar =
              msg.sender === 'me'
                ? msg.senderAvatar || selfAvatar
                : msg.senderAvatar || matchedMember?.avatar;
            const avatar = resolveAvatarSrc(rawAvatar);
            const avatarCrop =
              msg.sender === 'peer'
                ? msg.senderAvatarCrop || matchedMember?.avatarCrop
                : undefined;
            const msgReactions = reactions?.[msg.id] ?? {};
            const activeReactions = REACTION_EMOJIS.filter((emoji) => (msgReactions[emoji] ?? 0) > 0);
            const pickerOpen = openPickerId === msg.id;

            return (
              <li
                key={msg.id}
                className={`chat-bubble ${msg.sender === 'me' ? 'is-me' : 'is-peer'} ${
                  isGrouped ? 'is-grouped' : ''
                }`}
              >
                {!isGrouped && (
                  <div className="chat-meta">
                    <span className="chat-author">
                      {avatar ? (
                        <img
                          src={avatar}
                          alt=""
                          className="chat-avatar"
                          style={avatarCropStyle(avatarCrop)}
                        />
                      ) : (
                        <span className="chat-avatar-fallback" aria-hidden>
                          {label.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span>{label}</span>
                    </span>
                    <span>
                      {new Date(msg.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                )}
                <p className="chat-text">{msg.text}</p>
                <div className="chat-actions">
                  <div className="reaction-bar" role="group" aria-label="Message reactions">
                    {activeReactions.map((emoji) => {
                      const count = msgReactions[emoji] ?? 0;
                      return (
                        <button
                          key={emoji}
                          type="button"
                          className="reaction-pill has-count"
                          onClick={() => onReact?.(msg.id, emoji)}
                          disabled={!connected || !onReact}
                          aria-label={`React with ${emoji} (${count})`}
                        >
                          <span>{emoji}</span>
                          <span className="reaction-count">{count}</span>
                        </button>
                      );
                    })}
                    {connected && onReact && (
                      <button
                        type="button"
                        className={`reaction-pill reaction-add ${pickerOpen ? 'is-open' : ''}`}
                        onClick={() => setOpenPickerId(pickerOpen ? null : msg.id)}
                        aria-expanded={pickerOpen}
                        aria-label="Add reaction"
                        title="Add reaction"
                      >
                        <SparklesIcon size={13} />
                      </button>
                    )}
                    {pickerOpen && connected && onReact && (
                      <div className="reaction-tray fade-in" role="group" aria-label="Pick a reaction">
                        {REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            className="reaction-pill"
                            onClick={() => {
                              onReact(msg.id, emoji);
                              setOpenPickerId(null);
                            }}
                            aria-label={`React with ${emoji}`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="chat-action-right">
                    {isGrouped && (
                      <span className="chat-time-inline">
                        {new Date(msg.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                    <button
                      type="button"
                      className="link-button chat-copy-btn"
                      onClick={() => void handleCopy(msg.id, msg.text)}
                      aria-label="Copy message text"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <CheckIcon size={12} /> Copied
                        </>
                      ) : (
                        'Copy'
                      )}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {typingPeers.length > 0 && (
        <div className="typing-indicator" aria-live="polite">
          {typingPeers.length === 1
            ? `${typingPeers[0]} is typing…`
            : `${typingPeers.length} people are typing…`}
        </div>
      )}

      <form className="chat-form" onSubmit={submit}>
        <button
          type="button"
          className="btn ghost btn-sm chat-paste-btn"
          disabled={!connected}
          onClick={() => void handlePasteClipboard()}
          aria-label="Paste from clipboard"
          title="Paste from clipboard"
        >
          <ClipboardIcon size={16} />
        </button>
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(event) => {
            const val = event.target.value;
            setDraft(val);
            onTyping?.(val.trim().length > 0);
          }}
          onBlur={() => onTyping?.(false)}
          placeholder={connected ? 'Quick link or note…' : 'Waiting for peer…'}
          disabled={!connected}
          maxLength={4000}
          aria-label="Temporary chat message"
        />
        <button type="submit" className="btn primary btn-sm" disabled={!connected || !draft.trim()}>
          <SendIcon size={14} /> Send
        </button>
      </form>
    </section>
  );
});
