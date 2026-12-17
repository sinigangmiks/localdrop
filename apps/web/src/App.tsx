import type { SessionStatus } from '@localdrop/core';
import { useEffect, useState } from 'react';
import { Home } from './components/Home';
import { IncomingOffer } from './components/IncomingOffer';
import { Room } from './components/Room';
import { useLocalDrop } from './lib/use-local-drop';
import { useNearby, type NearbyPeer } from './lib/use-nearby';

type Theme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'localdrop.theme';

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage restrictions.
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

const STATUS_LABEL: Record<SessionStatus, string> = {
  idle: 'Ready',
  signaling: 'Connecting',
  waiting: 'Waiting',
  connecting: 'Pairing',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  closed: 'Disconnected',
  error: 'Error',
};

function StatusPill({ status, visible }: { status: SessionStatus; visible: boolean }) {
  if (!visible) return null;
  const tone = status === 'connected' ? 'live' : status === 'error' || status === 'closed' ? 'bad' : 'wait';
  return (
    <span className={`pill pill-${tone}`} aria-live="polite">
      <span className={`dot dot-${tone === 'live' ? 'live' : tone === 'bad' ? 'bad' : 'wait'}`} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const nearby = useNearby();
  const drop = useLocalDrop(nearby.deviceName);
  const connected = drop.status === 'connected';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage restrictions.
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#fff7f2' : '#0d0a0b');
  }, [theme]);

  const handleRequestDrop = (peer: NearbyPeer) => {
    const code = nearby.requestDrop(peer);
    drop.startHostingWithCode(code);
  };

  const handleAcceptRequest = () => {
    if (!nearby.incomingRequest) return;
    const code = nearby.incomingRequest.code;
    nearby.dismissRequest();
    drop.join(code);
  };

  const activeNotice = drop.notice ?? nearby.sentNotice;

  return (
    <div className="app">
      <header className="site-header">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 64 64" width="38" height="38" aria-hidden>
            <defs>
              <linearGradient id="brand-gradient" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FF6B1A" />
                <stop offset="1" stopColor="#DC2626" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="18" fill="url(#brand-gradient)" />
            <path d="M18 25h20l-5-5 4-4 12 13-12 13-4-4 5-5H18z" fill="#ffffff" />
            <path d="M46 41H26l5 5-4 4-12-13 12-13 4 4-5 5h20z" fill="#ffffff" opacity="0.55" />
          </svg>
          <div className="brand-text">
            <span className="brand-name">LocalDrop</span>
            <span className="brand-tag">Direct file sharing</span>
          </div>
        </div>

        <div className="header-actions">
          <StatusPill status={drop.status} visible={drop.phase === 'room'} />
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            <span aria-hidden>{theme === 'dark' ? '☀' : '☾'}</span>
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      <main>
        {drop.phase === 'home' ? (
          <Home
            error={drop.error}
            onDismissError={drop.dismissError}
            onHost={drop.startHosting}
            onJoin={drop.join}
            deviceName={nearby.deviceName}
            onDeviceNameChange={nearby.setDeviceName}
            visible={nearby.visible}
            onVisibleChange={nearby.setVisible}
            peers={nearby.peers}
            onRequestDrop={handleRequestDrop}
            nearbySupported={nearby.supported}
          />
        ) : (
          <Room
            code={drop.code}
            role={drop.role}
            status={drop.status}
            peerName={drop.peerName}
            transfers={drop.transfers}
            connected={connected}
            onSendFiles={drop.sendFiles}
            onRequestFiles={drop.requestFiles}
            onCancel={drop.cancelTransfer}
            onLeave={drop.leave}
          />
        )}
      </main>

      {drop.phase === 'room' && drop.error && (
        <div className="banner floating fade-in" role="alert">
          <span>{drop.error}</span>
          <button type="button" className="link-button" onClick={drop.dismissError}>
            Dismiss
          </button>
        </div>
      )}

      {activeNotice && (
        <div className="toast fade-in" role="status" aria-live="polite">
          <span className="dot dot-live" aria-hidden />
          <span>{activeNotice}</span>
          {drop.notice && (
            <button type="button" className="link-button" onClick={drop.dismissNotice}>
              Dismiss
            </button>
          )}
        </div>
      )}

      <footer className="site-footer">
        <span>Peer-to-peer · DTLS encrypted</span>
        <span>No accounts · No uploads</span>
      </footer>

      {drop.incomingOffer && (
        <IncomingOffer
          offer={drop.incomingOffer}
          onAccept={drop.acceptOffer}
          onDecline={drop.declineOffer}
        />
      )}

      {nearby.incomingRequest && (
        <div className="overlay fade-in" role="dialog" aria-modal="true" aria-labelledby="drop-request-title">
          <div className="sheet">
            <span className="eyebrow">Drop request</span>
            <h2 id="drop-request-title">{nearby.incomingRequest.fromName} wants to connect</h2>
            <p className="sheet-note" style={{ marginTop: 10 }}>
              Accept to join room <strong>{nearby.incomingRequest.code.toUpperCase()}</strong> and
              share files directly.
            </p>
            <div className="sheet-actions">
              <button type="button" className="btn primary" onClick={handleAcceptRequest}>
                Accept &amp; join
              </button>
              <button type="button" className="btn ghost" onClick={nearby.dismissRequest}>
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
