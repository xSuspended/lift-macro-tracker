import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AmountSheet } from '@/components/amount-sheet';
import { Button } from '@/components/button';
import { NamePrompt } from '@/components/name-prompt';
import { ErrorScreen, LoadingScreen } from '@/components/screen';
import { confirm } from '@/lib/confirm';
import {
  deleteDietPlan,
  deletePlanItem,
  getDietPlan,
  listPlanTotals,
  renameDietPlan,
  setActivePlan,
  updatePlanItemGrams,
} from '@/lib/diet-plans';
import { MEALS, nutritionFor, saveTargets } from '@/lib/food';
import { errorMessage, formatNumber } from '@/lib/format';
import { goBack } from '@/lib/navigation';
import { mealTotals, planDayTotals } from '@/lib/plan-accuracy';
import { colors, radius, spacing, TAP_TARGET } from '@/lib/theme';
import type { DietPlan, DietPlanItem, PlanMealTotals } from '@/lib/types';

const macroLine = (t: { protein_g: number; carbs_g: number; fat_g: number }) =>
  `P ${Math.round(t.protein_g)} · C ${Math.round(t.carbs_g)} · F ${Math.round(t.fat_g)}`;

/** Edit a diet plan: the foods and amounts for each meal. Every change saves straight away. */
export default function DietPlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [plan, setPlan] = useState<DietPlan | null>(null);
  const [totals, setTotals] = useState<PlanMealTotals[]>([]);
  const [editing, setEditing] = useState<DietPlanItem | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState<'active' | 'targets' | 'delete' | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reload when coming back from adding a food.
  const load = useCallback(() => {
    setError(null);
    Promise.all([getDietPlan(id), listPlanTotals()])
      .then(([p, t]) => {
        setPlan(p);
        setTotals(t);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [id]);
  useFocusEffect(load);

  async function run(kind: NonNullable<typeof busy>, action: () => Promise<void>) {
    setMessage(null);
    setBusy(kind);
    try {
      await action();
    } catch (e) {
      setMessage({ text: errorMessage(e), ok: false });
    } finally {
      setBusy(null);
    }
  }

  if (error && !plan) return <ErrorScreen message={error} onRetry={load} />;
  if (!plan) return <LoadingScreen />;

  const day = planDayTotals(totals, plan.id);

  function handleMakeActive() {
    if (!plan) return;
    run('active', async () => {
      await setActivePlan(plan.id);
      load();
    });
  }

  async function handleUseAsTargets() {
    const ok = await confirm(
      'Use as your daily targets?',
      `Sets your targets to ${formatNumber(Math.round(day.kcal))} kcal, ${macroLine(day)} g.`,
      'Use these',
    );
    if (!ok) return;
    run('targets', async () => {
      await saveTargets({
        target_kcal: Math.round(day.kcal),
        target_protein_g: Math.round(day.protein_g),
        target_carbs_g: Math.round(day.carbs_g),
        target_fat_g: Math.round(day.fat_g),
      });
      setMessage({ text: 'Daily targets updated.', ok: true });
    });
  }

  async function handleDelete() {
    if (!plan) return;
    if (!(await confirm(`Delete "${plan.name}"?`, 'Food you already logged is kept.', 'Delete'))) return;
    run('delete', async () => {
      await deleteDietPlan(plan.id);
      goBack('/settings');
    });
  }

  return (
    <>
      <Stack.Screen options={{ title: plan.name }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.label}>Whole day</Text>
            {plan.is_active ? <Text style={styles.badge}>Active plan</Text> : null}
          </View>
          <Text style={styles.big}>{formatNumber(Math.round(day.kcal))} kcal</Text>
          <Text style={styles.dim}>{macroLine(day)} g</Text>
          {!plan.is_active ? (
            <Button label="Make this my active plan" onPress={handleMakeActive} variant="secondary" loading={busy === 'active'} />
          ) : null}
          <Button
            label="Use as my daily targets"
            onPress={handleUseAsTargets}
            variant="secondary"
            loading={busy === 'targets'}
            disabled={day.kcal === 0}
          />
          {message ? <Text style={message.ok ? styles.ok : styles.error}>{message.text}</Text> : null}
        </View>

        {MEALS.map((meal) => {
          const items = plan.items.filter((item) => item.meal === meal.key);
          const mealTotal = mealTotals(totals, plan.id, meal.key);
          return (
            <View key={meal.key} style={styles.section}>
              <View style={styles.cardHeader}>
                <Text style={styles.label}>{meal.label}</Text>
                {mealTotal ? <Text style={styles.dim}>{Math.round(mealTotal.kcal)} kcal</Text> : null}
              </View>

              {items.map((item) => {
                const n = nutritionFor(item.food, item.grams);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setEditing(item)}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                    <View style={styles.rowText}>
                      <Text style={styles.name} numberOfLines={1}>
                        {item.food.name}
                      </Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        {formatNumber(item.grams)} g · {macroLine(n)}
                      </Text>
                    </View>
                    <Text style={styles.rowKcal}>{Math.round(n.kcal)}</Text>
                  </Pressable>
                );
              })}

              <Pressable
                onPress={() => router.push({ pathname: '/plan/add', params: { planId: plan.id, meal: meal.key } })}
                accessibilityLabel={`Add food to ${meal.label}`}
                style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
                <Ionicons name="add" size={20} color={colors.accent} />
                <Text style={styles.addText}>Add food</Text>
              </Pressable>
            </View>
          );
        })}

        <Button label="Rename plan" onPress={() => setRenaming(true)} variant="secondary" />
        <Button label="Delete plan" onPress={handleDelete} variant="danger" loading={busy === 'delete'} />
      </ScrollView>

      <AmountSheet
        food={editing?.food ?? null}
        initialGrams={editing?.grams}
        submitLabel="Save"
        deleteLabel="Remove from plan"
        onClose={() => setEditing(null)}
        onSubmit={async (grams) => {
          if (!editing) return;
          await updatePlanItemGrams(editing.id, grams);
          setEditing(null);
          load();
        }}
        onDelete={async () => {
          if (!editing) return;
          await deletePlanItem(editing.id);
          setEditing(null);
          load();
        }}
      />

      <NamePrompt
        visible={renaming}
        title="Rename plan"
        label="Plan name"
        placeholder="e.g. Training day"
        submitLabel="Save"
        onClose={() => setRenaming(false)}
        onSubmit={async (name) => {
          await renameDietPlan(plan.id, name);
          setRenaming(false);
          load();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  badge: { color: colors.success, fontSize: 13, fontWeight: '700' },
  big: { color: colors.text, fontSize: 26, fontWeight: '700' },
  dim: { color: colors.textDim, fontSize: 14 },
  ok: { color: colors.success, fontSize: 14 },
  error: { color: colors.danger, fontSize: 14 },
  section: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TAP_TARGET,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  rowText: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.textDim, fontSize: 13 },
  rowKcal: { color: colors.text, fontSize: 16, fontWeight: '600' },
  pressed: { backgroundColor: colors.cardPressed },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: TAP_TARGET,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  addText: { color: colors.accent, fontSize: 16, fontWeight: '600' },
});
