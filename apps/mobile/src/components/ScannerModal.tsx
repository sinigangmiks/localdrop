import { CameraView, useCameraPermissions } from 'expo-camera';
import { useCallback, useEffect, useRef } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';
import { Button, useTheme } from './ui';

interface ScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onScanned: (payload: string) => void;
}

export function ScannerModal({ visible, onClose, onScanned }: ScannerModalProps) {
  const { colors: themeColors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  useEffect(() => {
    if (!visible) {
      handled.current = false;
      return;
    }
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission, visible]);

  const handleScan = useCallback(
    (data: string) => {
      if (handled.current) return;
      handled.current = true;
      onScanned(data);
    },
    [onScanned],
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => handleScan(data)}
          />
        ) : (
          <View style={styles.permission}>
            <Text style={styles.permissionText}>
              Camera access is needed to scan the pairing code. You can also type the code instead.
            </Text>
          </View>
        )}

        <View style={[styles.frame, { borderColor: themeColors.orange }]} pointerEvents="none" />

        <View style={styles.footer}>
          <Text style={styles.hint}>Point the camera at the QR code on the other device.</Text>
          <Button label="Cancel" variant="ghost" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'flex-end',
  },
  permission: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  permissionText: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  frame: {
    position: 'absolute',
    alignSelf: 'center',
    top: '28%',
    width: 240,
    height: 240,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: '#ff6b1a',
  },
  footer: {
    padding: space.xl,
    gap: space.md,
    backgroundColor: 'rgba(15, 10, 9, 0.88)',
  },
  hint: {
    color: colors.muted,
    fontSize: 13.5,
    textAlign: 'center',
  },
});
