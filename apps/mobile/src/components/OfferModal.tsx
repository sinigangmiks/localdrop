import { formatBytes, type OfferMessage } from '@localdrop/core';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';
import { Button, Eyebrow } from './ui';

interface OfferModalProps {
  offer: OfferMessage | null;
  onAccept: () => void;
  onDecline: () => void;
}

export function OfferModal({ offer, onAccept, onDecline }: OfferModalProps) {
  return (
    <Modal visible={offer !== null} transparent animationType="fade" onRequestClose={onDecline}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Eyebrow>Incoming</Eyebrow>
          <Text style={styles.title}>
            {offer ? `${offer.files.length === 1 ? 'One file' : `${offer.files.length} files`} · ${formatBytes(offer.totalBytes)}` : ''}
          </Text>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {offer?.files.map((file) => (
              <View key={file.id} style={styles.fileRow}>
                <Text style={styles.fileName} numberOfLines={1}>
                  {file.name}
                </Text>
                <Text style={styles.fileSize}>{formatBytes(file.size)}</Text>
              </View>
            ))}
          </ScrollView>

          <Text style={styles.note}>
            Accepted files are saved to this device's cache, then opened in the share sheet.
          </Text>

          <View style={styles.actions}>
            <Button label="Accept" variant="primary" onPress={onAccept} style={styles.action} />
            <Button label="Decline" variant="ghost" onPress={onDecline} style={styles.action} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: space.xl,
    backgroundColor: 'rgba(4, 8, 16, 0.78)',
  },
  sheet: {
    padding: space.xl,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    borderTopWidth: 3,
    borderTopColor: colors.crimson,
    backgroundColor: '#121318',
    gap: space.sm,
  },
  title: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '700',
  },
  list: {
    maxHeight: 220,
    marginTop: space.md,
  },
  listContent: {
    gap: space.sm,
  },
  fileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  fileName: {
    flex: 1,
    color: colors.text,
    fontSize: 13.5,
  },
  fileSize: {
    color: colors.muted,
    fontSize: 12.5,
  },
  note: {
    color: colors.muted,
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: space.md,
  },
  actions: {
    flexDirection: 'row',
    gap: space.md,
    marginTop: space.lg,
  },
  action: {
    flex: 1,
  },
});
