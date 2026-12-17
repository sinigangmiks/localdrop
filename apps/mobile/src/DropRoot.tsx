import { formatRoomCode, parseRoomFromUrl, type RadarPeer } from '@localdrop/core';
import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from './components/HomeScreen';
import { JoinCodeModal } from './components/JoinCodeModal';
import { OfferModal } from './components/OfferModal';
import { RoomScreen } from './components/RoomScreen';
import { ScannerModal } from './components/ScannerModal';
import { SettingsModal } from './components/SettingsModal';
import { Button, Eyebrow, StatusDot, ThemeProvider } from './components/ui';
import { useDrop } from './hooks/use-drop';
import { useMobileRadar } from './hooks/use-radar';
import { useAppUpdates } from './hooks/use-updates';
import { platform } from './lib/env';
import {
  ICON_GLYPHS,
  buildColors,
  radius,
  space,
  type AccentPreset,
  type IconStyle,
  type ThemeMode,
} from './theme';

export function DropRoot() {
  const [mode, setMode] = useState<ThemeMode>('dark');
  const [accent, setAccent] = useState<AccentPreset>('ember');
  const [icon, setIcon] = useState<IconStyle>('arrows');
  const [deviceName, setDeviceName] = useState(
    platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device',
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const activeColors = useMemo(() => buildColors(mode, accent), [mode, accent]);
  const toggleTheme = useCallback(() => setMode((m) => (m === 'dark' ? 'light' : 'dark')), []);

  const drop = useDrop(deviceName);
  const radar = useMobileRadar(deviceName);
  const updates = useAppUpdates();
  const [scanning, setScanning] = useState(false);
  const [joining, setJoining] = useState(false);

  const handleRequestDrop = useCallback(
    (peer: RadarPeer) => {
      const code = radar.requestDrop(peer);
      drop.startHostingWithCode(code);
    },
    [drop, radar],
  );

  const handleAcceptRequest = useCallback(() => {
    if (!radar.incomingRequest) return;
    const code = radar.incomingRequest.code;
    radar.dismissRequest();
    drop.join(code);
  }, [drop, radar]);

  const handleScan = useCallback(
    (payload: string) => {
      setScanning(false);
      const code = parseRoomFromUrl(payload);
      if (code) {
        drop.join(code);
      } else {
        drop.reportError('That QR code is not a LocalDrop pairing code.');
      }
    },
    [drop],
  );

  const connected = drop.status === 'connected';
  const tone = connected
    ? 'live'
    : drop.status === 'error' || drop.status === 'closed'
      ? 'bad'
      : 'wait';

  return (
    <ThemeProvider
      value={{ mode, accent, icon, colors: activeColors, toggle: toggleTheme, setAccent, setIcon }}
    >
      <SafeAreaView style={[styles.safe, { backgroundColor: activeColors.bg }]} edges={['top', 'bottom']}>
        <View
          style={[
            styles.header,
            { backgroundColor: activeColors.panel, borderColor: activeColors.border },
          ]}
        >
          <View style={styles.brandRow}>
            <View style={[styles.brandBadge, { backgroundColor: activeColors.orange }]}>
              <Text style={styles.brandArrow}>{ICON_GLYPHS[icon].glyph}</Text>
            </View>
            <View>
              <Text style={[styles.brand, { color: activeColors.text }]}>LocalDrop</Text>
              <Text style={[styles.brandTag, { color: activeColors.muted }]}>{deviceName || 'Direct sharing'}</Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            {drop.phase === 'room' ? (
              <View
                style={[
                  styles.pill,
                  { borderColor: activeColors.border, backgroundColor: activeColors.panelStrong },
                ]}
              >
                <StatusDot tone={tone} />
                <Text style={[styles.pillText, { color: activeColors.text }]}>
                  {connected ? 'Connected' : 'Waiting'}
                </Text>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${mode === 'dark' ? 'light' : 'dark'} theme`}
              onPress={toggleTheme}
              style={[
                styles.iconBtn,
                { borderColor: activeColors.borderStrong, backgroundColor: activeColors.panelStrong },
              ]}
            >
              <Text style={[styles.iconBtnText, { color: activeColors.text }]}>
                {mode === 'dark' ? '☀' : '☾'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Customize and check updates"
              onPress={() => setSettingsOpen(true)}
              style={[
                styles.iconBtn,
                { borderColor: activeColors.borderStrong, backgroundColor: activeColors.panelStrong },
              ]}
            >
              <Text style={[styles.iconBtnText, { color: activeColors.text }]}>⚙</Text>
            </Pressable>
          </View>
        </View>

        {updates.state === 'ready' || updates.state === 'downloading' || (updates.message && updates.state !== 'idle') ? (
          <View
            style={[
              styles.updateBanner,
              { borderColor: activeColors.orange, backgroundColor: activeColors.panel },
            ]}
          >
            <Text style={[styles.updateBannerText, { color: activeColors.text }]}>
              {updates.state === 'ready'
                ? 'Update downloaded and ready'
                : updates.state === 'downloading'
                  ? 'Downloading app update…'
                  : updates.message}
            </Text>
            {updates.state === 'ready' ? (
              <Pressable onPress={updates.applyUpdate} hitSlop={8}>
                <Text style={[styles.updateBannerCta, { color: activeColors.orange }]}>Restart</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={styles.body}>
          {drop.phase === 'home' ? (
            <HomeScreen
              error={drop.error}
              radarVisible={radar.visible}
              radarStatus={radar.status}
              radarPeers={radar.peers}
              onToggleRadar={() => radar.setVisible((v) => !v)}
              onRequestDrop={handleRequestDrop}
              onHost={drop.startHosting}
              onScan={() => setScanning(true)}
              onJoinCode={() => setJoining(true)}
            />
          ) : (
            <RoomScreen
              code={drop.code}
              role={drop.role}
              status={drop.status}
              peerName={drop.peerName}
              transfers={drop.transfers}
              connected={connected}
              error={drop.error}
              notice={drop.notice}
              onDismissNotice={drop.dismissNotice}
              onChooseFiles={drop.chooseAndSend}
              onRequestFiles={drop.requestFiles}
              onCancelTransfer={drop.cancelTransfer}
              onSaveTransfer={drop.saveReceived}
              onShareTransfer={drop.shareReceived}
              onShareCode={drop.shareCode}
              onLeave={drop.leave}
            />
          )}
        </View>

        <ScannerModal visible={scanning} onClose={() => setScanning(false)} onScanned={handleScan} />

        <JoinCodeModal
          visible={joining}
          error={drop.error}
          onClose={() => setJoining(false)}
          onJoin={(code) => {
            setJoining(false);
            drop.join(code);
          }}
        />

        <OfferModal
          offer={drop.incomingOffer}
          onAccept={drop.acceptOffer}
          onDecline={drop.declineOffer}
        />

        <Modal
          visible={radar.incomingRequest !== null}
          transparent
          animationType="fade"
          onRequestClose={radar.dismissRequest}
        >
          <View style={[styles.reqBackdrop, { backgroundColor: activeColors.overlay }]}>
            <View
              style={[
                styles.reqSheet,
                { borderColor: activeColors.borderStrong, backgroundColor: activeColors.sheetBg },
              ]}
            >
              <Eyebrow>Drop request</Eyebrow>
              <Text style={[styles.reqTitle, { color: activeColors.text }]}>
                {radar.incomingRequest?.fromName} wants to connect
              </Text>
              <Text style={[styles.reqNote, { color: activeColors.muted }]}>
                Accept to join room {radar.incomingRequest ? formatRoomCode(radar.incomingRequest.code) : ''} and
                share files directly.
              </Text>
              <View style={styles.reqActions}>
                <Button label="Accept & join" variant="primary" onPress={handleAcceptRequest} style={styles.reqBtn} />
                <Button label="Dismiss" variant="ghost" onPress={radar.dismissRequest} style={styles.reqBtn} />
              </View>
            </View>
          </View>
        </Modal>

        <SettingsModal
          visible={settingsOpen}
          deviceName={deviceName}
          onDeviceNameChange={setDeviceName}
          updateState={updates.state}
          updateMessage={updates.message}
          lastChecked={updates.lastChecked}
          channel={updates.channel}
          runtimeVersion={updates.runtimeVersion}
          onCheckUpdate={updates.checkNow}
          onApplyUpdate={updates.applyUpdate}
          onClose={() => setSettingsOpen(false)}
        />
      </SafeAreaView>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: space.lg,
    marginTop: space.sm,
    marginBottom: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  brandBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandArrow: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  brand: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  brandTag: {
    fontSize: 11,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnText: {
    fontSize: 15,
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: space.lg,
    marginBottom: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  updateBannerText: {
    fontSize: 13,
    fontWeight: '600',
  },
  updateBannerCta: {
    fontSize: 13,
    fontWeight: '700',
  },
  body: {
    flex: 1,
    paddingHorizontal: space.lg,
  },
  reqBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: space.xl,
  },
  reqSheet: {
    padding: space.xl,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  reqTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  reqNote: {
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: space.sm,
  },
  reqActions: {
    flexDirection: 'row',
    gap: space.md,
  },
  reqBtn: {
    flex: 1,
  },
});
