import { formatBytes, type OfferMessage } from '@localdrop/core';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { space } from '../theme';
import { Button, Eyebrow, SafeAvatar, useCornerRadius, useScaledFont, useTheme } from './ui';

const LARGE_TRANSFER_BYTES = 500 * 1024 * 1024;

interface OfferModalProps {
  offer: OfferMessage | null;
  onAccept: () => void;
  onDecline: () => void;
}

export function OfferModal({ offer, onAccept, onDecline }: OfferModalProps) {
  const { colors } = useTheme();
  const cardRadius = useCornerRadius('card');
  const controlRadius = useCornerRadius('control');
  const titleSize = useScaledFont(19);
  const fileNameSize = useScaledFont(13.5);
  const noteSize = useScaledFont(12.5);

  return (
    <Modal visible={offer !== null} transparent animationType="fade" onRequestClose={onDecline}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.sheet,
            { borderRadius: cardRadius, borderColor: colors.borderStrong, backgroundColor: colors.sheetBg },
          ]}
        >
          <View style={styles.headRow}>
            {offer?.fromAvatar ? (
              <SafeAvatar
                uri={offer.fromAvatar}
                size={40}
                backgroundColor={colors.orange}
                fallbackText="P"
                fallbackColor={colors.onAccent}
              />
            ) : null}
            <View style={styles.headCopy}>
              <Eyebrow>Incoming</Eyebrow>
              <Text style={[styles.title, { fontSize: titleSize, color: colors.text }]}>
                {offer
                  ? `${offer.files.length === 1 ? 'One file' : `${offer.files.length} files`} · ${formatBytes(offer.totalBytes)}`
                  : ''}
              </Text>
            </View>
          </View>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {offer?.files.map((file) => (
              <View
                key={file.id}
                style={[
                  styles.fileRow,
                  { borderRadius: controlRadius, backgroundColor: colors.inputBg, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.fileName, { fontSize: fileNameSize, color: colors.text }]} numberOfLines={1}>
                  {file.name}
                </Text>
                <Text style={[styles.fileSize, { color: colors.muted }]}>
                  {formatBytes(file.size)}
                </Text>
              </View>
            ))}
          </ScrollView>

          <Text style={[styles.note, { fontSize: noteSize, color: colors.muted }]}>
            Accepted files are saved to this device's cache, then opened in the share sheet.
          </Text>
          {offer && offer.totalBytes > LARGE_TRANSFER_BYTES ? (
            <Text style={[styles.largeWarn, { color: colors.amber }]}>
              Large transfer (&gt;500 MB) — keep both devices awake and on the same network.
            </Text>
          ) : null}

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
  },
  sheet: {
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    padding: space.xl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  headCopy: {
    flex: 1,
  },
  title: {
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
    borderWidth: StyleSheet.hairlineWidth,
  },
  fileName: {
    flex: 1,
    fontSize: 13.5,
  },
  fileSize: {
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  note: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: space.md,
  },
  largeWarn: {
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '600',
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
