import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Segmented } from '@/components/segmented';
import { errorMessage } from '@/lib/format';
import { getNutrientGroup, saveNutrientGroup, type NutrientGroup } from '@/lib/nutrients';
import { colors, radius, spacing } from '@/lib/theme';

type Sex = 'men' | 'women';
type Age = '19_30' | '31_50';

/** Two switches (men/women, age) that together pick a nutrient target group. */
export function NutrientGroupPicker({ value, onChange }: { value: NutrientGroup | null; onChange: (g: NutrientGroup) => void }) {
  const [sex, age] = value ? (value.split(/_(.+)/) as [Sex, Age]) : [null, null];
  return (
    <View style={styles.gap}>
      <Segmented
        options={[
          { key: 'men', label: 'Men' },
          { key: 'women', label: 'Women' },
        ]}
        value={sex ?? ('' as Sex)}
        onChange={(s) => onChange(`${s}_${age ?? '19_30'}`)}
      />
      <Segmented
        options={[
          { key: '19_30', label: 'Age 19–30' },
          { key: '31_50', label: 'Age 31–50' },
        ]}
        value={age ?? ('' as Age)}
        onChange={(a) => onChange(`${sex ?? 'men'}_${a}`)}
      />
    </View>
  );
}

/** Settings card: whose recommended daily vitamin, mineral and fibre amounts to use. */
export function NutrientGroupSetting() {
  const [group, setGroup] = useState<NutrientGroup | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getNutrientGroup()
      .then(setGroup)
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useFocusEffect(load);

  function change(next: NutrientGroup) {
    setError(null);
    setGroup(next);
    saveNutrientGroup(next).catch((e) => setError(errorMessage(e)));
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Nutrient targets</Text>
      <NutrientGroupPicker value={group} onChange={change} />
      <Text style={styles.hint}>
        Fibre, vitamin and mineral targets on the Food tab’s Nutrients view use the US recommended daily amounts for this
        group.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.sm },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  hint: { color: colors.textDim, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 14 },
});
