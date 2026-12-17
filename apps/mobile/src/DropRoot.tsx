import { parseRoomFromUrl } from '@localdrop/core';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from './components/HomeScreen';
import { JoinCodeModal } from './components/JoinCodeModal';
import { OfferModal } from './components/OfferModal';
import { RoomScreen } from './components/RoomScreen';
import { ScannerModal } from './components/ScannerModal';
import { StatusDot, ThemeProvider } from './components/ui';
import { useDrop } from './hooks/use-drop';
import { darkColors, lightColors, radius, space, type ThemeMode } from './theme';

export function DropRoot() {
  const [mode, setMode] = useState<ThemeMode>('dark');
  const activeColors = mode === 'dark' ? darkColors : lightColors;
  const toggleTheme = useCallback(() => setMode((m) => (m === 'dark' ? 'light' : 'dark')), []);

  const drop = useDrop();
  const [scanning, setScanning] = useState(false);
  const [joining, setJoining] = useState(false);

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
    <ThemeProvider value={{ mode, colors: activeColors, toggle: toggleTheme }}>
      <SafeAreaView style={[styles.safe, { backgroundColor: activeColors.bg }]} edges={['top', 'bottom']}>
        <View
          style={[
            styles.header,
            { backgroundColor: activeColors.panel, borderColor: activeColors.border },
          ]}
        >
          <View style={styles.brandRow}>
            <View style={[styles.brandBadge, { backgroundColor: activeColors.orange }]}>
              <Text style={styles.brandArrow}>⇄</Text>
            </View>
            <View>
              <Text style={[styles.brand, { color: activeColors.text }]}>LocalDrop</Text>
              <Text style={[styles.brandTag, { color: activeColors.muted }]}>Direct sharing</Text>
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
                styles.themeBtn,
                { borderColor: activeColors.borderStrong, backgroundColor: activeColors.panelStrong },
              ]}
            >
              <Text style={[styles.themeBtnText, { color: activeColors.text }]}>
                {mode === 'dark' ? '☀' : '☾'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.body}>
          {drop.phase === 'home' ? (
            <HomeScreen
              error={drop.error}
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
              onChooseFiles={drop.chooseAndSend}
              onCancelTransfer={drop.cancelTransfer}
              onSaveTransfer={drop.saveReceived}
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
    marginBottom: space.lg,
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
    gap: space.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  themeBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeBtnText: {
    fontSize: 15,
  },
  body: {
    flex: 1,
    paddingHorizontal: space.lg,
  },
});
