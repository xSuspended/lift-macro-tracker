import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { NamePrompt } from '@/components/name-prompt';
import { createDietPlan, listDietPlans, listPlanTotals } from '@/lib/diet-plans';
import { errorMessage, formatNumber } from '@/lib/format';
import { planDayTotals } from '@/lib/plan-accuracy';
import { colors, radius, spacing, TAP_TARGET } from '@/lib/theme';
import type { DietPlan, PlanMealTotals } from '@/lib/types';

/** Your diet plans in Settings, beside the daily targets. Tap one to edit it. */
export function DietPlansCard() {
  const [data, setData] = useState<{ plans: DietPlan[]; totals: PlanMealTotals[] } | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    Promise.all([listDietPlans(), listPlanTotals()])
      .then(([plans, totals]) => setData({ plans, totals }))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useFocusEffect(load);

  return (
    <View style={styles.card}>
      <Text style={styles.label}>Diet plans</Text>
      <Text style={styles.dim}>
        The foods you plan to eat at each meal. The Food tab’s Plan view compares what you log with your active plan.
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!data && !error ? <ActivityIndicator color={colors.accent} /> : null}

      {data?.plans.map((plan) => (
        <Pressable
          key={plan.id}
          onPress={() => router.push({ pathname: '/plan/[id]', params: { id: plan.id } })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <View style={styles.rowText}>
            <Text style={styles.name} numberOfLines={1}>
              {plan.name}
            </Text>
            <Text style={styles.meta}>
              {formatNumber(Math.round(planDayTotals(data.totals, plan.id).kcal))} kcal
              {plan.is_active ? ' · Active' : ''}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
        </Pressable>
      ))}

      <Button label={data?.plans.length ? 'New plan' : 'Make a diet plan'} onPress={() => setCreating(true)} variant="secondary" />

      <NamePrompt
        visible={creating}
        title="New diet plan"
        label="Plan name"
        placeholder="e.g. My plan"
        submitLabel="Create"
        onClose={() => setCreating(false)}
        onSubmit={async (name) => {
          const id = await createDietPlan(name);
          setCreating(false);
          router.push({ pathname: '/plan/[id]', params: { id } });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  label: { color: colors.textDim, fontSize: 14, fontWeight: '600' },
  dim: { color: colors.textDim, fontSize: 13, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TAP_TARGET,
    paddingHorizontal: spacing.md,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
  },
  rowText: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.textDim, fontSize: 13 },
  pressed: { backgroundColor: colors.cardPressed },
});
