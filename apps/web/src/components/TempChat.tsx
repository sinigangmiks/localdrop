import { useEffect, useRef, useState, type FormEvent } from 'react';
import { copyText } from '../lib/clipboard';
import type { SessionChatMessage } from '../lib/use-local-drop';

interface TempChatProps {
  messages: SessionChatMessage[];
  peerName: string | null;
  selfAvatar?: string;
  connected: boolean;
  onSend: (text: string) => void;
  pastedText?: { text: string; seq: number } | null;
}

export function TempChat({
  messages,
  peerName,
  selfAvatar,
  connected,
  onSend,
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
    setDraft('');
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
            const avatar = msg.sender === 'me' ? msg.senderAvatar || selfAvatar : msg.senderAvatar;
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

      <form className="chat-form" onSubmit={submit}>
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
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
