import type { SessionStatus } from '@localdrop/core';
import { Home } from './components/Home';
import { IncomingOffer } from './components/IncomingOffer';
import { Room } from './components/Room';
import { useLocalDrop } from './lib/use-local-drop';

const STATUS_LABEL: Record<SessionStatus, string> = {
  idle: 'Ready',
  signaling: 'Connecting',
  waiting: 'Waiting',
  connecting: 'Connecting',
  connected: 'Connected',
  reconnecting: 'Reconnecting',
  closed: 'Disconnected',
  error: 'Error',
};

function StatusPill({ status, visible }: { status: SessionStatus; visible: boolean }) {
  if (!visible) return null;
  const tone = status === 'connected' ? 'live' : status === 'error' || status === 'closed' ? 'bad' : 'wait';
  return (
    <span className={`pill pill-${tone}`}>
      <span className={`dot dot-${tone === 'live' ? 'live' : tone === 'bad' ? 'bad' : 'wait'}`} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

export default function App() {
  const drop = useLocalDrop();
  const connected = drop.status === 'connected';

  return (
    <div className="app">
      <header className="site-header">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 64 64" width="34" height="34" aria-hidden>
            <rect width="64" height="64" rx="4" fill="#E10600" />
            <path d="M12 25h24l-5-6 6-4 15 16-15 16-6-4 5-6H12l4-6z" fill="#FFFFFF" />
            <path d="M10 47h44v5H10z" fill="#F7C600" />
          </svg>
          <div className="brand-text">
            <span className="brand-name">LocalDrop</span>
            <span className="brand-tag">device to device</span>
          </div>
        </div>
        <StatusPill status={drop.status} visible={drop.phase === 'room'} />
      </header>

      <main>
        {drop.phase === 'home' ? (
          <Home
            error={drop.error}
            onDismissError={drop.dismissError}
            onHost={drop.startHosting}
            onJoin={drop.join}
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
            onCancel={drop.cancelTransfer}
            onLeave={drop.leave}
          />
        )}
      </main>

      {drop.phase === 'room' && drop.error && (
        <div className="banner floating" role="alert">
          <span>{drop.error}</span>
          <button type="button" className="link-button" onClick={drop.dismissError}>
            Dismiss
          </button>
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
    </div>
  );
}
