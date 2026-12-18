import QRCode from 'qrcode';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius } from '../theme';

interface QrMatrixProps {
  value: string;
  size?: number;
}

export const QrMatrix = memo(function QrMatrix({ value, size = 152 }: QrMatrixProps) {
  const { modules, count } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const n = qr.modules.size;
    const rows: boolean[][] = [];
    for (let r = 0; r < n; r += 1) {
      const row: boolean[] = [];
      for (let c = 0; c < n; c += 1) {
        row.push(qr.modules.get(r, c) === 1);
      }
      rows.push(row);
    }
    return { modules: rows, count: n };
  }, [value]);

  const cell = Math.floor(size / count);
  const actual = cell * count;

  return (
    <View style={styles.frame}>
      <View style={{ width: actual, height: actual }}>
        {modules.map((row, r) => (
          <View key={r} style={styles.row}>
            {row.map((dark, c) => (
              <View
                key={c}
                style={{
                  width: cell,
                  height: cell,
                  backgroundColor: dark ? '#1a0e0b' : '#ffffff',
                }}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'center',
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: '#ffffff',
    marginTop: 12,
  },
  row: {
    flexDirection: 'row',
  },
});
