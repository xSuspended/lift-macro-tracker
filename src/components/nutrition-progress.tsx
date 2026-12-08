import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { accuracyColor } from '@/components/day-plan';
import { LineChart } from '@/components/line-chart';
import { MacroChart } from '@/components/macro-chart';
import { MacroTotals } from '@/components/macro-totals';
import { Segmented } from '@/components/segmented';
import { addDays, fromDateKey, todayKey } from '@/lib/dates';
import { listDietPlans, listPlanDays, listPlanTotals, planIdForDay } from '@/lib/diet-plans';
import { getTargets, listDayTotals } from '@/lib/food';
import { errorMessage } from '@/lib/format';
import { macroAccuracy, planDayTotals } from '@/lib/plan-accuracy';
import { colors, radius, spacing } from '@/lib/theme';
import type { DayTotals, Targets } from '@/lib/types';

type Range = 'day' | 'week' | 'month';

const RANGES: { key: Range; label: string; days: number }[] = [
  { key: 'day', label: 'Day', days: 1 },
  { key: 'week', label: 'Week', days: 7 },
  { key: 'month', label: 'Month', days: 30 },
];
const LONGEST = 30;

/** Calories and macros: today's breakdown, or a line per day over a week or month. */
export function NutritionProgress() {
  const [range, setRange] = useState<Range>('week');
  const [data, setData] = useState<{
    totals: DayTotals[];
    targets: Targets;
    accuracy: { day: string; value: number }[];
    hasPlan: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Load a month once; the week and today are just the end of it.
  const load = useCallback(() => {
    setError(null);
    const today = todayKey();
    const from = addDays(today, -(LONGEST - 1));
    Promise.all([listDayTotals(from, today), getTargets(), listDietPlans(), listPlanTotals(), listPlanDays(from, today)])
      .then(([totals, targets, plans, planTotals, planDays]) => {
        const activeId = plans.find((p) => p.is_active)?.id ?? null;
        // Each day with food, scored against the plan that day followed.
        const accuracy = totals.flatMap((t) => {
          const planId = planIdForDay(t.logged_on, planDays, activeId);
          const score = planId ? macroAccuracy(t, planDayTotals(planTotals, planId)) : null;
          return score === null ? [] : [{ day: t.logged_on, value: score }];
        });
        setData({ totals, targets, accuracy, hasPlan: plans.length > 0 });
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useFocusEffect(load);

  const today = todayKey();
  const spanDays = RANGES.find((r) => r.key === range)!.days;
  const days = Array.from({ length: spanDays }, (_, i) => addDays(today, i - (spanDays - 1)));

  let body;
  if (error && !data) {
    body = (
      <View style={styles.gap}>
        <Text style={styles.error}>{error}</Text>
        <Button label="Try again" onPress={load} variant="secondary" />
      </View>
    );
  } else if (!data) {
    body = <ActivityIndicator color={colors.accent} />;
  } else if (range === 'day') {
    const todayTotals = data.totals.find((t) => t.logged_on === today) ?? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
    body = <MacroTotals totals={todayTotals} targets={data.targets} />;
  } else {
    const t = data.targets;
    const hasAllTargets = [t.target_kcal, t.target_protein_g, t.target_carbs_g, t.target_fat_g].every((v) => v !== null && v > 0);
    body = (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.label}>{range === 'week' ? 'Last 7 days' : 'Last 30 days'}</Text>
          <Text style={styles.dim}>% of daily target</Text>
        </View>
        {hasAllTargets ? (
          <MacroChart days={days} totals={data.totals} targets={t as { [K in keyof Targets]: number }} />
        ) : (
          <View style={styles.gap}>
            <Text style={styles.dim}>Set your calorie and macro targets to see how your days compare.</Text>
            <Button label="Set targets" onPress={() => router.navigate('/settings')} variant="secondary" />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      <Segmented options={RANGES} value={range} onChange={setRange} />
      {body}
      {range !== 'day' && data ? (
        <Text style={styles.hintText}>Hover over or touch the chart to see a day's numbers.</Text>
      ) : null}
      {range !== 'day' && data?.hasPlan ? <PlanAccuracy points={data.accuracy.filter((p) => p.day >= days[0])} /> : null}
    </View>
  );
}

/** How closely each day matched the diet plan, as a line. */
function PlanAccuracy({ points }: { points: { day: string; value: number }[] }) {
  const average = points.length ? points.reduce((sum, p) => sum + p.value, 0) / points.length : null;
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.label}>Plan accuracy</Text>
        {average !== null ? (
          <Text style={[styles.average, { color: accuracyColor(average) }]}>{Math.round(average)}% average</Text>
        ) : null}
      </View>
      {points.length >= 2 ? (
        <LineChart
          points={points.map((p) => ({
            label: fromDateKey(p.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
            value: Math.round(p.value),
          }))}
          unit="%"
          color={colors.success}
        />
      ) : (
        <Text style={styles.dim}>Log food on at least two days to see how closely you follow your plan.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  average: { fontSize: 14, fontWeight: '700' },
  gap: { gap: spacing.md },
  error: { color: colors.danger, fontSize: 16 },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  dim: { color: colors.textDim, fontSize: 13, lineHeight: 19 },
  hintText: { color: colors.textDim, fontSize: 12, textAlign: 'center' },
});
