import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { errorMessage } from '@/lib/format';
import { canReadLabels, readLabelText } from '@/lib/label-ocr';
import { parseLabel, type LabelValues } from '@/lib/label-parser';
import { colors, radius, spacing } from '@/lib/theme';

type Props = {
  /** Called with whatever was read; fields that couldn't be read are null. */
  onRead: (values: LabelValues) => void;
};

/**
 * Take or pick a photo of a nutrition label and read the per-100 g calories,
 * protein, carbs, fat and fibre from it. Reading happens on the device.
 */
export function ScanLabel({ onRead }: Props) {
  const [busy, setBusy] = useState<'camera' | 'library' | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canReadLabels) return null;

  async function scan(from: 'camera' | 'library') {
    setError(null);
    setWarnings([]);
    setDone(false);
    try {
      if (from === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError('Camera access is off. Allow it in your phone’s settings, or choose a photo instead.');
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const picked =
        from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (picked.canceled || !picked.assets[0]) return;

      setBusy(from);
      const { values, warnings: found } = parseLabel(await readLabelText(picked.assets[0].uri));
      if (Object.values(values).every((v) => v === null)) {
        setError('Couldn’t find a nutrition table in that photo. Try again closer up, straight on, in good light.');
        return;
      }
      onRead(values);
      setWarnings(found);
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.gap}>
      <View style={styles.row}>
        <View style={styles.cell}>
          <Button label="Scan label" onPress={() => scan('camera')} variant="secondary" loading={busy === 'camera'} disabled={busy !== null} />
        </View>
        <View style={styles.cell}>
          <Button label="From photo" onPress={() => scan('library')} variant="secondary" loading={busy === 'library'} disabled={busy !== null} />
        </View>
      </View>
      {busy ? <Text style={styles.dim}>Reading the label…</Text> : null}
      {done ? (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Filled from the photo. Check them against the label before saving.</Text>
          {warnings.map((w) => (
            <Text key={w} style={styles.noticeText}>
              • {w}
            </Text>
          ))}
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1 },
  dim: { color: colors.textDim, fontSize: 14 },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  notice: { gap: spacing.xs, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.warning },
  noticeTitle: { color: colors.text, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  noticeText: { color: colors.warning, fontSize: 14, lineHeight: 20 },
});
