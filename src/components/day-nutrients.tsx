import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { NutrientGroupPicker } from '@/components/nutrient-group-setting';
import { errorMessage } from '@/lib/format';
import {
  formatAmount,
  getDayNutrients,
  getNutrientGroup,
  NUTRIENT_GROUPS,
  NUTRIENTS,
  saveNutrientGroup,
  type NutrientDef,
  type NutrientGroup,
  type NutrientValues,
} from '@/lib/nutrients';
import { colors, radius, spacing } from '@/lib/theme';
import type { FoodLog } from '@/lib/types';

type Props = { day: string; logs: FoodLog[] };

/** Reached the target: green. Halfway: yellow. Less: dim. Sodium is a limit, so going over is red. */
function barColor(n: NutrientDef, percent: number) {
  if (n.limit) return percent > 100 ? colors.danger : colors.success;
  if (percent >= 100) return colors.success;
  if (percent >= 50) return colors.warning;
  return colors.textDim;
}

function Row({ n, amount, group }: { n: NutrientDef; amount: number; group: NutrientGroup }) {
  const target = n.target[group];
  const percent = (amount / target) * 100;
  const color = barColor(n, percent);
  return (
    <View style={styles.row}>
      <View style={styles.rowTop}>
        <Text style={styles.name}>{n.label}</Text>
        <Text style={styles.amount}>
          {formatAmount(amount)} / {formatAmount(target)} {n.unit}
          {n.limit ? ' max' : ''}
        </Text>
        <Text style={[styles.percent, { color }]}>{Math.round(percent)}%</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.min(100, percent)}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

/**
 * The Food tab's Nutrients view: the day's fibre, vitamins and minerals against
 * the recommended daily amounts, from foods that have that data.
 */
export function DayNutrients({ day, logs }: Props) {
  const [data, setData] = useState<{ day: string; values: NutrientValues; group: NutrientGroup | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    Promise.all([getDayNutrients(day), getNutrientGroup()])
      .then(([values, group]) => setData({ day, values, group }))
      .catch((e) => setError(errorMessage(e)));
  }, [day]);
  useFocusEffect(load);

  function pickGroup(group: NutrientGroup) {
    setData((d) => (d ? { ...d, group } : d));
    saveNutrientGroup(group).catch((e) => setError(errorMessage(e)));
  }

  if (error && !data) {
    return (
      <View style={styles.card}>
        <Text style={styles.error}>{error}</Text>
        <Button label="Try again" onPress={load} variant="secondary" />
      </View>
    );
  }
  if (!data || data.day !== day) return <ActivityIndicator color={colors.accent} />;

  if (!data.group) {
    return (
      <View style={styles.card}>
        <Text style={styles.text}>Whose recommended amounts should these use?</Text>
        <Text style={styles.dim}>US daily amounts differ by sex and age. You can change this later in Settings.</Text>
        <NutrientGroupPicker value={null} onChange={pickGroup} />
      </View>
    );
  }

  const group = data.group;
  const amount = (n: NutrientDef) => data.values[n.key] ?? 0;
  const fiber = NUTRIENTS.find((n) => n.key === 'fiber_g')!;

  // Logged foods with no vitamin data don't count towards these totals.
  const missing = [...new Set(logs.filter((log) => !log.food?.nutrients).map((log) => log.name ?? 'Quick add'))];
  const counted = logs.filter((log) => log.food?.nutrients).length;

  return (
    <View style={styles.gap}>
      {logs.length === 0 ? <Text style={styles.dim}>Nothing logged on this day yet.</Text> : null}

      {missing.length > 0 ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Counted from {counted} of {logs.length} foods. No vitamin data for: {missing.join(', ')}.
          </Text>
          <Text style={styles.dim}>Edit a food and tap “Fill vitamins from USDA”, or type its fibre from the label.</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Row n={fiber} amount={amount(fiber)} group={group} />
      </View>

      {(['Vitamins', 'Minerals'] as const).map((section) => (
        <View key={section} style={styles.card}>
          <Text style={styles.label}>{section}</Text>
          {NUTRIENTS.filter((n) => n.section === section).map((n) => (
            <Row key={n.key} n={n} amount={amount(n)} group={group} />
          ))}
        </View>
      ))}

      <Text style={styles.footnote}>
        Targets: US Dietary Reference Intakes for {NUTRIENT_GROUPS.find((g) => g.key === group)?.label}. Sodium is a limit to
        stay under. Iodine isn’t in USDA’s food data, so use iodized salt as your plan says.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.lg },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.md,
  },
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  text: { color: colors.text, fontSize: 16 },
  dim: { color: colors.textDim, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 15 },
  notice: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  noticeText: { color: colors.warning, fontSize: 14, lineHeight: 20 },
  row: { gap: 6 },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  name: { flex: 1, color: colors.text, fontSize: 15 },
  amount: { color: colors.textDim, fontSize: 13 },
  percent: { width: 44, textAlign: 'right', fontSize: 14, fontWeight: '700' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.bg, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  footnote: { color: colors.textDim, fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
