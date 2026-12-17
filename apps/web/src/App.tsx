import type { SessionStatus } from '@localdrop/core';
import { useEffect, useState } from 'react';
import { BrandIcon, CustomizeModal } from './components/CustomizeModal';
import { Home } from './components/Home';
import { IncomingOffer } from './components/IncomingOffer';
import { Room } from './components/Room';
import {
  canNotify,
  notificationPermission,
  requestNotificationPermission,
  sendBrowserNotification,
} from './lib/notify';
import { useLocalDrop } from './lib/use-local-drop';
import { useNearby, type NearbyPeer } from './lib/use-nearby';
import { usePreferences } from './lib/use-preferences';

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
  const { prefs, update, toggleTheme } = usePreferences();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [notifPerm, setNotifPerm] = useState(notificationPermission);
  const nearby = useNearby();
  const drop = useLocalDrop(nearby.deviceName);
  const connected = drop.status === 'connected';

  useEffect(() => {
    if (nearby.incomingRequest) {
      sendBrowserNotification(
        'LocalDrop · Drop request',
        `${nearby.incomingRequest.fromName} wants to connect and share files.`,
      );
    }
  }, [nearby.incomingRequest]);

  useEffect(() => {
    if (drop.incomingOffer) {
      sendBrowserNotification(
        'LocalDrop · Incoming files',
        `${drop.incomingOffer.files.length} file(s) ready to accept.`,
      );
    }
  }, [drop.incomingOffer]);

  useEffect(() => {
    if (drop.notice) {
      sendBrowserNotification('LocalDrop', drop.notice);
    }
  }, [drop.notice]);

  const enableAlerts = async () => {
    const next = await requestNotificationPermission();
    setNotifPerm(next);
  };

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
          <BrandIcon style={prefs.icon} size={38} />
          <div className="brand-text">
            <span className="brand-name">LocalDrop</span>
            <span className="brand-tag">{nearby.deviceName || 'Direct file sharing'}</span>
          </div>
        </div>

        <div className="header-actions">
          <StatusPill status={drop.status} visible={drop.phase === 'room'} />
          {canNotify() && notifPerm !== 'granted' && (
            <button
              type="button"
              className="theme-toggle"
              onClick={() => void enableAlerts()}
              title="Enable desktop/mobile browser notifications for incoming drops"
            >
              <span aria-hidden>🔔</span>
              <span>Alerts</span>
            </button>
          )}
          <button
            type="button"
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={`Switch to ${prefs.theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${prefs.theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            <span aria-hidden>{prefs.theme === 'dark' ? '☀' : '☾'}</span>
            <span>{prefs.theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setCustomizeOpen(true)}
            aria-label="Customize appearance and preferences"
            title="Customize appearance and preferences"
          >
            <span aria-hidden>⚙</span>
            <span>Customize</span>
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
            guideDismissed={prefs.guideDismissed}
            onDismissGuide={() => update({ guideDismissed: true })}
          />
        ) : (
          <Room
            code={drop.code}
            role={drop.role}
            status={drop.status}
            peerName={drop.peerName}
            transfers={drop.transfers}
            connected={connected}
            autoCopyCode={prefs.autoCopyCode}
            onSendFiles={drop.sendFiles}
            onRequestFiles={drop.requestFiles}
            onCancel={drop.cancelTransfer}
            onSave={drop.saveTransfer}
            onShare={drop.shareTransfer}
            canSave={drop.hasSavedFiles}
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

      <CustomizeModal
        open={customizeOpen}
        prefs={prefs}
        deviceName={nearby.deviceName}
        onDeviceNameChange={nearby.setDeviceName}
        onUpdate={update}
        onClose={() => setCustomizeOpen(false)}
      />
    </div>
  );
}
