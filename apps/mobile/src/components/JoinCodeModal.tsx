import { sanitizeRoomInput } from '@localdrop/core';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { space } from '../theme';
import { Button, Eyebrow, useCornerRadius, useScaledFont, useTheme } from './ui';

interface JoinCodeModalProps {
  visible: boolean;
  error: string | null;
  onClose: () => void;
  onJoin: (code: string) => void;
}

export function JoinCodeModal({ visible, error, onClose, onJoin }: JoinCodeModalProps) {
  const { colors } = useTheme();
  const cardRadius = useCornerRadius('card');
  const controlRadius = useCornerRadius('control');
  const titleSize = useScaledFont(18);
  const [code, setCode] = useState('');

  useEffect(() => {
    if (!visible) setCode('');
  }, [visible]);

  const ready = code.length === 6;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.sheet,
            { borderRadius: cardRadius, borderColor: colors.borderStrong, backgroundColor: colors.sheetBg },
          ]}
        >
          <Eyebrow>Join a drop</Eyebrow>
          <Text style={[styles.title, { fontSize: titleSize, color: colors.text }]}>Enter the six-character code</Text>

          <TextInput
            value={code}
            onChangeText={(value) => setCode(sanitizeRoomInput(value))}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            returnKeyType="go"
            onSubmitEditing={() => {
              if (ready) onJoin(code);
            }}
            placeholder="K7M-2QA"
            placeholderTextColor={colors.dim}
            style={[
              styles.input,
              {
                borderRadius: controlRadius,
                borderColor: colors.borderStrong,
                backgroundColor: colors.inputBg,
                color: colors.text,
              },
            ]}
          />

          {error ? <Text style={[styles.error, { color: colors.red }]}>{error}</Text> : null}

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
      </KeyboardAvoidingView>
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
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    padding: space.xl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  title: {
    fontWeight: '700',
  },
  input: {
    marginTop: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 26,
    letterSpacing: 8,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  error: {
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
