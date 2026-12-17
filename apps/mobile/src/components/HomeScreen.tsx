import { StyleSheet, Text, View } from 'react-native';
import { radius, space } from '../theme';
import { Button, Card, Eyebrow, useTheme } from './ui';

interface HomeScreenProps {
  error: string | null;
  onHost: () => void;
  onScan: () => void;
  onJoinCode: () => void;
}

export function HomeScreen({ error, onHost, onScan, onJoinCode }: HomeScreenProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <Eyebrow>Peer to peer · no accounts</Eyebrow>
        <Text style={[styles.title, { color: colors.text }]}>
          Share files directly, with zero friction.
        </Text>
        <Text style={[styles.lede, { color: colors.muted }]}>
          Create a code for another device to join, or scan their QR. Bytes travel straight between
          devices — nothing goes through the cloud.
        </Text>
      </View>

      {error ? (
        <View
          style={[
            styles.banner,
            {
              borderColor: 'rgba(239, 68, 68, 0.45)',
              backgroundColor: 'rgba(220, 38, 38, 0.14)',
            },
          ]}
        >
          <Text style={[styles.bannerText, { color: colors.text }]}>{error}</Text>
        </View>
      ) : null}

      <Card style={styles.actionsCard}>
        <Button label="Create a drop" variant="primary" onPress={onHost} />
        <Button label="Scan a QR code" onPress={onScan} />
        <Button label="Enter a code instead" variant="ghost" onPress={onJoinCode} />
      </Card>

      <View style={[styles.note, { backgroundColor: colors.panel, borderColor: colors.border }]}>
        <Text style={[styles.noteText, { color: colors.dim }]}>
          Direct WebRTC transfers work in this APK/dev build over Wi-Fi or mobile data.
        </Text>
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
    fontSize: 31,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  lede: {
    fontSize: 15,
    lineHeight: 22,
  },
  banner: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bannerText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  actionsCard: {
    gap: space.md,
  },
  note: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  noteText: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
});
