import type { SessionStatus } from '@localdrop/core';
import { parseRoomFromUrl } from '@localdrop/core';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CommandPalette, type CommandItem } from './components/CommandPalette';
import { BrandIcon, CustomizeModal } from './components/CustomizeModal';
import { Home } from './components/Home';
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  BellIcon,
  GearIcon,
  MoonIcon,
  QrScanIcon,
  SunIcon,
} from './components/Icons';
import { IncomingOffer } from './components/IncomingOffer';
import { OverAppNotif, type OverAppNotification } from './components/OverAppNotif';
import { QuickDropWidget } from './components/QuickDropWidget';
import { Room } from './components/Room';
import { avatarCropStyle, resolveAvatarSrc } from './lib/avatar-cache';
import { copyText } from './lib/clipboard';

const ScannerModal = lazy(() =>
  import('./components/ScannerModal').then((m) => ({ default: m.ScannerModal })),
);
import {
  canNotify,
  notificationPermission,
  requestNotificationPermission,
  sendBrowserNotification,
} from './lib/notify';
import { useLocalDrop } from './lib/use-local-drop';
import { useNearby, type NearbyPeer } from './lib/use-nearby';
import { usePreferences } from './lib/use-preferences';
import { useWebUpdate } from './lib/use-web-update';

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
  const { prefs, update, toggleTheme, reset } = usePreferences();
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const installPromptRef = useRef<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);
  const autoActionRef = useRef(false);
  const [notifPerm, setNotifPerm] = useState(notificationPermission);
  const [overNotif, setOverNotif] = useState<OverAppNotification | null>(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false,
  );
  const overNotifTimerRef = useRef<number | null>(null);
  const lastMsgCountRef = useRef(0);
  const lastDoneCountRef = useRef(0);
  const lastNoticeRef = useRef<string | null>(null);
  const nearby = useNearby(prefs.customServer, prefs.avatarDataUrl);
  const drop = useLocalDrop(
    nearby.deviceName,
    prefs.customServer,
    prefs.autoAccept,
    prefs.avatarDataUrl,
  );
  const connected = drop.status === 'connected';
  const hasPendingTransfer = drop.transfers.some(
    (t) => t.status === 'active' || t.status === 'offered',
  );
  const canAutoReload =
    drop.phase === 'home' && !hasPendingTransfer && !customizeOpen && !scannerOpen;
  const webUpdate = useWebUpdate(prefs.autoUpdate, canAutoReload);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
  return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (drop.phase !== 'room' || !hasPendingTransfer) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
  return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [drop.phase, hasPendingTransfer]);

  useEffect(() => {
  return () => {
      if (overNotifTimerRef.current) window.clearTimeout(overNotifTimerRef.current);
    };
  }, []);

  const pushOverNotif = useCallback((next: Omit<OverAppNotification, 'id'>) => {
    if (overNotifTimerRef.current) window.clearTimeout(overNotifTimerRef.current);
    setOverNotif({ ...next, id: String(Date.now()) });
    overNotifTimerRef.current = window.setTimeout(() => {
      setOverNotif(null);
      overNotifTimerRef.current = null;
    }, 4200);
  }, []);

  useEffect(() => {
    if (webUpdate.updateAvailable && !canAutoReload) {
      pushOverNotif({
        title: 'Update ready',
        body: 'A new version of LocalDrop is ready.',
        tone: 'accent',
        actionLabel: 'Refresh',
        onAction: webUpdate.refreshApp,
      });
    }
  }, [canAutoReload, pushOverNotif, webUpdate.refreshApp, webUpdate.updateAvailable]);

  const { notice: dropNotice, dismissNotice, join: dropJoin, dismissError: dropDismissError } = drop;

  const dismissOverNotif = useCallback(() => {
    if (overNotifTimerRef.current) {
      window.clearTimeout(overNotifTimerRef.current);
      overNotifTimerRef.current = null;
    }
    setOverNotif(null);
    if (dropNotice) dismissNotice();
  }, [dismissNotice, dropNotice]);

  const handleScanned = useCallback(
    (payload: string) => {
      setScannerOpen(false);
      const parsed = parseRoomFromUrl(payload);
      if (parsed) {
        dropJoin(parsed);
      } else {
        dropDismissError();
      }
    },
    [dropDismissError, dropJoin],
  );

  useEffect(() => {
    if (drop.phase === 'room' && drop.role === 'host' && drop.code) {
      nearby.setActiveRoom({
        code: drop.code,
        memberCount: Math.max(1, drop.peerCount + 1),
        isGroup: drop.peerCount > 1,
      });
    } else {
      nearby.setActiveRoom(undefined);
    }
  }, [drop.code, drop.peerCount, drop.phase, drop.role, nearby.setActiveRoom]);

  useEffect(() => {
    if (nearby.incomingRequest) {
      const title =
        nearby.incomingRequest.kind === 'join' ? 'Group join request' : 'Incoming drop request';
      const body =
        nearby.incomingRequest.kind === 'join'
          ? `${nearby.incomingRequest.fromName} wants to join your room.`
          : `${nearby.incomingRequest.fromName} wants to connect and share files.`;
      sendBrowserNotification(`LocalDrop · ${title}`, body, prefs.soundEnabled);
      pushOverNotif({ title, body, tone: 'accent' });
    }
  }, [nearby.incomingRequest, prefs.soundEnabled, pushOverNotif]);

  useEffect(() => {
    if (drop.incomingOffer) {
      const body = `${drop.incomingOffer.files.length} file(s) ready to accept.`;
      sendBrowserNotification('LocalDrop · Incoming files', body, prefs.soundEnabled);
      pushOverNotif({
        title: 'Incoming files',
        body,
        tone: 'live',
        actionLabel: 'Accept',
        onAction: drop.acceptOffer,
      });
    }
  }, [drop.acceptOffer, drop.incomingOffer, prefs.soundEnabled, pushOverNotif]);

  useEffect(() => {
    const noticeText = drop.notice ?? nearby.sentNotice;
    if (!noticeText) {
      lastNoticeRef.current = null;
      return;
    }
    if (noticeText === lastNoticeRef.current) return;
    lastNoticeRef.current = noticeText;
    if (drop.notice) sendBrowserNotification('LocalDrop', noticeText, prefs.soundEnabled);
    pushOverNotif({ title: 'LocalDrop', body: noticeText, tone: 'accent' });
  }, [drop.notice, nearby.sentNotice, prefs.soundEnabled, pushOverNotif]);

  useEffect(() => {
    if (drop.messages.length > lastMsgCountRef.current) {
      const latest = drop.messages[drop.messages.length - 1];
      if (latest && latest.sender === 'peer') {
        const sender = latest.senderName ?? drop.peerName ?? 'Peer';
        sendBrowserNotification(`LocalDrop · ${sender}`, latest.text, prefs.soundEnabled);
        pushOverNotif({ title: sender, body: latest.text, tone: 'accent' });
      }
    }
    lastMsgCountRef.current = drop.messages.length;
  }, [drop.messages, drop.peerName, prefs.soundEnabled, pushOverNotif]);

  useEffect(() => {
    const doneCount = drop.transfers.filter((t) => t.status === 'done').length;
    if (doneCount > lastDoneCountRef.current) {
      pushOverNotif({
        title: 'Transfer complete',
        body: 'Files finished transferring.',
        tone: 'live',
      });
    }
    lastDoneCountRef.current = doneCount;
  }, [drop.transfers, pushOverNotif]);

  const enableAlerts = async () => {
    const next = await requestNotificationPermission();
    setNotifPerm(next);
  };

  const handleRequestDrop = (peer: NearbyPeer) => {
    const { code, kind } = nearby.requestDrop(peer);
    if (kind === 'join') {
      drop.join(code);
    } else {
      drop.startHostingWithCode(code);
    }
  };

  const handleAcceptRequest = () => {
    if (!nearby.incomingRequest) return;
    const code = nearby.incomingRequest.code;
    nearby.dismissRequest();
    drop.join(code);
  };

  const hasDropRequest =
    Boolean(nearby.incomingRequest) &&
    !(drop.phase === 'room' && drop.code === nearby.incomingRequest?.code);

  useEffect(() => {
    if (!hasDropRequest && drop.pendingGroupCount === 0) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (drop.pendingGroupCount > 0) {
        drop.respondGroupRequest(false);
      } else if (hasDropRequest) {
        nearby.dismissRequest();
      }
    };
    window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
  }, [drop.pendingGroupCount, drop.respondGroupRequest, hasDropRequest, nearby.dismissRequest]);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      installPromptRef.current = event as unknown as {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: string }>;
      };
      setCanInstall(true);
    };
    const onInstalled = () => {
      installPromptRef.current = null;
      setCanInstall(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallApp = useCallback(async () => {
    const promptEvent = installPromptRef.current;
    if (!promptEvent) return;
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } finally {
      installPromptRef.current = null;
      setCanInstall(false);
    }
  }, []);

  useEffect(() => {
    if (autoActionRef.current) return;
    const action = new URLSearchParams(window.location.search).get('action');
    if (!action) return;
    autoActionRef.current = true;
    if (action === 'host') {
      drop.startHosting();
    } else if (action === 'scan') {
      setScannerOpen(true);
    }
  }, [drop.startHosting]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const active = document.activeElement;
        const isEditing =
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          (active instanceof HTMLElement && active.isContentEditable);
        if (!isEditing) {
          event.preventDefault();
          setPaletteOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const commandItems = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];
    if (drop.phase === 'home') {
      list.push({
        id: 'create-drop',
        label: 'Create drop',
        shortcut: 'H',
        run: drop.startHosting,
      });
      list.push({
        id: 'scan-qr',
        label: 'Scan QR code',
        shortcut: 'S',
        run: () => setScannerOpen(true),
      });
    } else {
      list.push({
        id: 'copy-code',
        label: 'Copy room code',
        run: () => {
          void copyText(drop.code).then((ok) => {
            if (ok) pushOverNotif({ title: 'Copied', body: `Room code ${drop.code} copied.`, tone: 'live' });
          });
        },
      });
      list.push({
        id: 'send-files',
        label: 'Send files…',
        disabled: !connected,
        run: () => {
          const input = document.querySelector<HTMLInputElement>('.dropzone input[type="file"]');
          input?.click();
        },
      });
    }
    list.push({
      id: 'toggle-theme',
      label: `Switch to ${prefs.theme === 'dark' ? 'light' : 'dark'} theme`,
      run: toggleTheme,
    });
    list.push({
      id: 'toggle-widget',
      label: prefs.widgetEnabled ? 'Hide Quick-Drop widget' : 'Show Quick-Drop widget',
      run: () => update({ widgetEnabled: !prefs.widgetEnabled }),
    });
    list.push({
      id: 'open-settings',
      label: 'Open settings',
      run: () => setCustomizeOpen(true),
    });
    return list;
  }, [
    connected,
    drop.code,
    drop.phase,
    drop.startHosting,
    prefs.theme,
    prefs.widgetEnabled,
    pushOverNotif,
    toggleTheme,
    update,
  ]);

  return (
    <div className="app-shell">
      <OverAppNotif notification={overNotif} onDismiss={dismissOverNotif} />
      <div className="hero-stage">
        <div className="app-container">
          <header className="site-header">
            <div className="brand">
              {prefs.avatarDataUrl ? (
                <img
                  src={resolveAvatarSrc(prefs.avatarDataUrl)}
                  alt="Your profile"
                  className="header-avatar"
                />
              ) : (
                <BrandIcon style={prefs.icon} size={38} />
              )}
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
                  className="glass-circle"
                  onClick={() => void enableAlerts()}
                  aria-label="Enable notifications"
                  title="Enable notifications for incoming drops"
                >
                  <BellIcon size={18} />
                </button>
              )}
              <button
                type="button"
                className="glass-circle"
                onClick={toggleTheme}
                aria-label={`Switch to ${prefs.theme === 'dark' ? 'light' : 'dark'} theme`}
                title={`Switch to ${prefs.theme === 'dark' ? 'light' : 'dark'} theme`}
              >
                {prefs.theme === 'dark' ? <SunIcon size={18} /> : <MoonIcon size={18} />}
              </button>
              <button
                type="button"
                className="glass-circle"
                onClick={() => setCustomizeOpen(true)}
                aria-label="Customize appearance and preferences"
                title="Customize appearance and preferences"
              >
                <GearIcon size={18} />
              </button>
            </div>
          </header>

      <div className="hero-summary">
        <div className="hero-pill">
          <span className={`dot ${nearby.visible ? 'dot-live dot-pulse' : 'dot-off'}`} aria-hidden />
          {drop.phase === 'room'
            ? `Room ${drop.code.toUpperCase()} · ${
                connected
                  ? drop.peerCount > 1
                    ? `Group (${drop.peerCount})`
                    : 'Connected'
                  : 'Waiting for device'
              }`
            : nearby.visible
              ? `${nearby.peers.length} nearby device${nearby.peers.length === 1 ? '' : 's'} · Direct P2P`
              : 'Radar paused · Direct P2P'}
        </div>

        <h1 className="hero-figure">
          {drop.phase === 'room' ? (
            <>
              {drop.transfers.length}
              <span className="hero-figure-dim">
                {drop.transfers.length === 1 ? ' transfer' : ' transfers'}
              </span>
            </>
          ) : (
            <>
              Send files<span className="hero-figure-dim"> directly</span>
            </>
          )}
        </h1>
        <p className="hero-sub">
          {drop.phase === 'room'
            ? connected
              ? `Paired with ${drop.peerName ?? 'your other device'}. Drop files anytime.`
              : 'Share your 6-character code or QR to open an encrypted channel.'
            : 'Pick a nearby device on the radar or pair with a 6-character code.'}
        </p>
      </div>

          <div className="deck-stack" aria-hidden>
            <div className="deck-layer deck-layer-2" />
            <div className="deck-layer deck-layer-1" />
          </div>
        </div>
      </div>

      <div className={`content-sheet${prefs.widgetEnabled ? ' has-quick-widget' : ''}`}>
        <div className="app-container">
          {drop.phase === 'home' && (
            <div className="pill-action-bar">
              <button type="button" className="pill-action-btn primary" onClick={drop.startHosting}>
                <ArrowUpRightIcon size={17} /> Create drop
              </button>
              <button
                type="button"
                className="pill-action-swap"
                onClick={() => setScannerOpen(true)}
                title="Scan QR code"
                aria-label="Scan QR code"
              >
                <QrScanIcon size={20} />
              </button>
              <button
                type="button"
                className="pill-action-btn"
                onClick={() => {
                  const input = document.querySelector<HTMLInputElement>('.join-card input');
                  input?.focus();
                  input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
              >
                <ArrowDownLeftIcon size={17} /> Join drop
              </button>
            </div>
          )}

          <main>
            {isOffline && (
              <div className="banner fade-in" role="status" style={{ marginBottom: 16 }}>
                <span>
                  You appear to be offline — signaling and remote transfers need a network connection (or a local LAN server).
                </span>
              </div>
            )}
            {drop.phase === 'home' ? (
              <Home
                error={drop.error}
                onDismissError={drop.dismissError}
                onJoin={drop.join}
                onOpenScanner={() => setScannerOpen(true)}
                deviceName={nearby.deviceName}
                onDeviceNameChange={nearby.setDeviceName}
                onRandomizeName={nearby.randomizeName}
                avatarDataUrl={prefs.avatarDataUrl}
                visible={nearby.visible}
                onVisibleChange={nearby.setVisible}
                radarStatus={nearby.radarStatus}
                peers={nearby.peers}
                onRequestDrop={handleRequestDrop}
                onRefresh={nearby.refresh}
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
                peerCount={drop.peerCount}
                members={drop.members}
                selfName={nearby.deviceName}
                selfAvatar={prefs.avatarDataUrl}
                transfers={drop.transfers}
                messages={drop.messages}
                reactions={drop.reactions}
                typingPeers={drop.typingPeers}
                connected={connected}
                autoCopyCode={prefs.autoCopyCode}
                onSendFiles={drop.sendFiles}
                onSendChat={drop.sendChat}
                onReact={drop.sendReaction}
                onTyping={drop.sendTyping}
                onRequestFiles={drop.requestFiles}
                onCancel={drop.cancelTransfer}
                onSave={drop.saveTransfer}
                onShare={drop.shareTransfer}
                canSave={drop.hasSavedFiles}
                onLeave={drop.leave}
                idleWarning={drop.idleWarning}
                onKeepAlive={drop.keepAlive}
                onReconnect={drop.reconnect}
              />
            )}
          </main>

          <footer className="site-footer">
            <span>Peer-to-peer · DTLS encrypted</span>
            <span>No accounts · No uploads</span>
          </footer>
        </div>
      </div>

      {drop.phase === 'room' && drop.error && (
        <div className="banner floating fade-in" role="alert">
          <span>{drop.error}</span>
          <button type="button" className="link-button" onClick={drop.dismissError}>
            Dismiss
          </button>
        </div>
      )}

      {drop.incomingOffer && (
        <IncomingOffer
          offer={drop.incomingOffer}
          members={drop.members}
          pendingCount={drop.pendingOfferCount}
          onAccept={drop.acceptOffer}
          onDecline={drop.declineOffer}
        />
      )}

      {nearby.incomingRequest &&
        !(drop.phase === 'room' && drop.code === nearby.incomingRequest.code) && (() => {
          const req = nearby.incomingRequest;
          const reqPeer = nearby.peers.find((p) => p.id === req.fromId);
          const reqAvatar = resolveAvatarSrc(req.fromAvatar || reqPeer?.avatar);
          const reqCrop = req.avatarCrop || reqPeer?.avatarCrop;
          return (
            <div className="overlay fade-in" role="dialog" aria-modal="true" aria-labelledby="drop-request-title">
              <div className="sheet">
                <div className="offer-head">
                  {reqAvatar ? (
                    <img
                      src={reqAvatar}
                      alt=""
                      className="offer-sender-avatar"
                      style={avatarCropStyle(reqCrop)}
                    />
                  ) : (
                    <span className="offer-sender-fallback" aria-hidden>
                      {req.fromName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div>
                    <span className="eyebrow">Drop request</span>
                    <h2 id="drop-request-title">{req.fromName} wants to connect</h2>
                  </div>
                </div>
                <p className="sheet-note" style={{ marginTop: 10 }}>
                  Accept to join room <strong>{req.code.toUpperCase()}</strong> and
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
          );
        })()}

      <CustomizeModal
        open={customizeOpen}
        prefs={prefs}
        deviceName={nearby.deviceName}
        onDeviceNameChange={nearby.setDeviceName}
        onRandomizeName={nearby.randomizeName}
        visible={nearby.visible}
        onVisibleChange={nearby.setVisible}
        canNotify={canNotify()}
        notifPermission={notifPerm}
        onEnableAlerts={() => void enableAlerts()}
        onUpdate={update}
        onReset={reset}
        onClose={() => setCustomizeOpen(false)}
        canInstall={canInstall}
        onInstallApp={() => void handleInstallApp()}
        updateStatus={webUpdate.status}
        updateAvailable={webUpdate.updateAvailable}
        lastChecked={webUpdate.lastChecked}
        onCheckUpdates={webUpdate.checkNow}
        onRefreshApp={webUpdate.refreshApp}
      />

      {drop.pendingGroupCount > 0 && (
        <div className="overlay fade-in" role="dialog" aria-modal="true" aria-labelledby="group-req-title">
          <div className="sheet">
            <span className="eyebrow">Group link</span>
            <h2 id="group-req-title">
              {drop.pendingGroupCount === 1
                ? 'Another device wants to join this drop'
                : `${drop.pendingGroupCount} more devices want to join`}
            </h2>
            <p className="sheet-note" style={{ marginTop: 10 }}>
              Allowing group link lets multiple devices connect to this room for shared file drops
              and temporary chat.
            </p>
            <div className="sheet-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => drop.respondGroupRequest(true)}
              >
                Allow group link
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => drop.respondGroupRequest(false)}
              >
                Keep 1-on-1
              </button>
            </div>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        <ScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onScanned={handleScanned}
        />
      </Suspense>

      <QuickDropWidget
        visible={prefs.widgetEnabled}
        phase={drop.phase}
        code={drop.code}
        status={drop.status}
        connected={connected}
        nearbyCount={nearby.peers.length}
        onCreateDrop={drop.startHosting}
        onScanQr={() => setScannerOpen(true)}
        onSendFiles={(files) => drop.sendFiles(files)}
        onHide={() => update({ widgetEnabled: false })}
      />

      <CommandPalette
        open={paletteOpen}
        items={commandItems}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
