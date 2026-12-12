import { parseRoomFromUrl } from '@localdrop/core';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeScreen } from './components/HomeScreen';
import { JoinCodeModal } from './components/JoinCodeModal';
import { OfferModal } from './components/OfferModal';
import { RoomScreen } from './components/RoomScreen';
import { ScannerModal } from './components/ScannerModal';
import { StatusDot } from './components/ui';
import { useDrop } from './hooks/use-drop';
import { colors, space } from './theme';

export function DropRoot() {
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
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.brandStripe} />
          <Text style={styles.brand}>LOCALDROP</Text>
        </View>
        {drop.phase === 'room' ? (
          <View style={styles.pill}>
            <StatusDot tone={tone} />
            <Text style={styles.pillText}>{connected ? 'CONNECTED' : 'WAITING'}</Text>
          </View>
        ) : null}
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
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    marginBottom: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  brandStripe: {
    width: 4,
    height: 18,
    backgroundColor: colors.crimson,
  },
  brand: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -0.2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.panel,
  },
  pillText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  body: {
    flex: 1,
    paddingHorizontal: space.lg,
  },
});
