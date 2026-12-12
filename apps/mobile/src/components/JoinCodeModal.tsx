import { sanitizeRoomInput } from '@localdrop/core';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius, space } from '../theme';
import { Button, Eyebrow } from './ui';

interface JoinCodeModalProps {
  visible: boolean;
  error: string | null;
  onClose: () => void;
  onJoin: (code: string) => void;
}

export function JoinCodeModal({ visible, error, onClose, onJoin }: JoinCodeModalProps) {
  const [code, setCode] = useState('');

  useEffect(() => {
    if (!visible) setCode('');
  }, [visible]);

  const ready = code.length === 6;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Eyebrow>Join a drop</Eyebrow>
          <Text style={styles.title}>Enter the six-character code</Text>

          <TextInput
            value={code}
            onChangeText={(value) => setCode(sanitizeRoomInput(value))}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            placeholder="K7M-2QA"
            placeholderTextColor="#3a3f4b"
            style={styles.input}
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.actions}>
            <Button
              label="Join"
              variant="primary"
              disabled={!ready}
              onPress={() => onJoin(code)}
              style={styles.action}
            />
            <Button label="Cancel" variant="ghost" onPress={onClose} style={styles.action} />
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
    fontSize: 18,
    fontWeight: '700',
  },
  input: {
    marginTop: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: '#08090c',
    color: colors.yellow,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 8,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  error: {
    color: '#ffb4b4',
    fontSize: 12.5,
    lineHeight: 18,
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
