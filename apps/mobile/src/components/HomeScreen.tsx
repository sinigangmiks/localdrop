import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';
import { Button, Eyebrow } from './ui';

interface HomeScreenProps {
  error: string | null;
  onHost: () => void;
  onScan: () => void;
  onJoinCode: () => void;
}

export function HomeScreen({ error, onHost, onScan, onJoinCode }: HomeScreenProps) {
  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <Eyebrow>Peer to peer · no accounts</Eyebrow>
        <Text style={styles.title}>Send files without sending them anywhere.</Text>
        <Text style={styles.lede}>
          Create a code and let the other device join, or scan their QR. Files travel straight
          between the two devices.
        </Text>
      </View>

      {error ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Button label="Create a drop" variant="primary" onPress={onHost} />
        <Button label="Scan a QR code" onPress={onScan} />
        <Button label="Enter a code instead" variant="ghost" onPress={onJoinCode} />
      </View>

      <View style={styles.note}>
        <Text style={styles.noteText}>LocalDrop needs a development build or the APK — WebRTC does not run inside Expo Go.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: space.xl,
  },
  hero: {
    gap: space.sm,
  },
  title: {
    color: colors.text,
    fontSize: 34,
    lineHeight: 35,
    fontWeight: '800',
    letterSpacing: -1.1,
  },
  lede: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 23,
  },
  banner: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(225, 6, 0, 0.55)',
    borderLeftWidth: 3,
    borderLeftColor: colors.crimson,
    backgroundColor: 'rgba(59, 13, 18, 0.72)',
  },
  bannerText: {
    color: '#ffe4e2',
    fontSize: 13.5,
    lineHeight: 20,
  },
  actions: {
    gap: space.md,
  },
  note: {
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  noteText: {
    color: colors.dim,
    fontSize: 12.5,
    lineHeight: 18,
  },
});
