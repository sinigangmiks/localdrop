import type { GroupMember } from '@localdrop/core';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { copyText } from '../lib/clipboard';
import type { SessionChatMessage } from '../lib/use-local-drop';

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

export function TempChat({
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

  const handlePasteAndSend = async () => {
    if (!connected) return;
    try {
      const text = (await navigator.clipboard?.readText())?.trim();
      if (text) {
        onSend(text);
        return;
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
        <p className="empty-state">
          {connected
            ? `Send a link, note, or snippet straight to ${peerName ?? 'your other device'}. Nothing is saved after you leave.`
            : 'Connect with a device to send temporary text snippets.'}
        </p>
      ) : (
        <ul className="chat-list" ref={listRef}>
          {messages.map((msg) => {
            const label = msg.sender === 'me' ? 'You' : msg.senderName ?? peerName ?? 'Peer';
            const avatar =
              msg.sender === 'me'
                ? msg.senderAvatar || selfAvatar
                : msg.senderAvatar ||
                  members?.find(
                    (m) =>
                      (msg.senderId && m.id === msg.senderId) ||
                      (msg.senderName && m.name === msg.senderName),
                  )?.avatar;
            const msgReactions = reactions?.[msg.id] ?? {};
            return (
              <li key={msg.id} className={`chat-bubble ${msg.sender === 'me' ? 'is-me' : 'is-peer'}`}>
                <div className="chat-meta">
                  <span className="chat-author">
                    {avatar ? (
                      <img src={avatar} alt="" className="chat-avatar" />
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
                <p className="chat-text">{msg.text}</p>
                <div className="chat-actions">
                  {connected && onReact && (
                    <div className="reaction-bar" role="group" aria-label="React to message">
                      {REACTION_EMOJIS.map((emoji) => {
                        const count = msgReactions[emoji] ?? 0;
                        return (
                          <button
                            key={emoji}
                            type="button"
                            className={`reaction-pill ${count > 0 ? 'has-count' : ''}`}
                            onClick={() => onReact(msg.id, emoji)}
                            aria-label={`React with ${emoji}${count > 0 ? ` (${count})` : ''}`}
                          >
                            <span>{emoji}</span>
                            {count > 0 && <span className="reaction-count">{count}</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <button
                    type="button"
                    className="link-button chat-copy-btn"
                    onClick={() => void handleCopy(msg.id, msg.text)}
                  >
                    {copiedId === msg.id ? '✓ Copied' : 'Copy text'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {connected && (
        <div className="chat-snippets" aria-label="Quick snippets">
          <button type="button" className="snippet-chip" onClick={() => onSend('👋')}>
            👋 Wave
          </button>
          <button type="button" className="snippet-chip" onClick={() => onSend('⚡ Ready for drop')}>
            ⚡ Ready for drop
          </button>
          <button type="button" className="snippet-chip" onClick={() => void handlePasteAndSend()}>
            📋 Paste &amp; send
          </button>
        </div>
      )}

      {typingPeers.length > 0 && (
        <div className="typing-indicator" aria-live="polite">
          {typingPeers.length === 1
            ? `${typingPeers[0]} is typing…`
            : `${typingPeers.length} people are typing…`}
        </div>
      )}

      <form className="chat-form" onSubmit={submit}>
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
          placeholder={connected ? 'Paste a link or type a quick note…' : 'Waiting for connection…'}
          disabled={!connected}
          maxLength={4000}
          aria-label="Temporary chat message"
        />
        <button type="submit" className="btn primary btn-sm" disabled={!connected || !draft.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}
