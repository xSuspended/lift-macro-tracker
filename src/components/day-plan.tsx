import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { SelectModal } from '@/components/select-modal';
import { Sheet } from '@/components/sheet';
import { listDietPlans, listPlanDays, listPlanTotals, logPlanMeal, planIdForDay, setDayPlan } from '@/lib/diet-plans';
import { logFood, MEALS } from '@/lib/food';
import { errorMessage, formatNumber } from '@/lib/format';
import { compareMeal, describeSwap, macroAccuracy, mealTotals, planDayTotals, sumMacros } from '@/lib/plan-accuracy';
import { colors, radius, spacing, TAP_TARGET } from '@/lib/theme';
import type { DietPlan, DietPlanItem, FoodLog, Meal, PlanMealTotals } from '@/lib/types';

type Props = {
  day: string;
  logs: FoodLog[];
  /** Called after food is logged from here, so the day reloads. */
  onLogged: () => void;
};

type Loaded = { plans: DietPlan[]; totals: PlanMealTotals[]; planId: string | null };

/** 90%+ green, 75%+ yellow, below that red. */
export function accuracyColor(percent: number) {
  if (percent >= 90) return colors.success;
  if (percent >= 75) return colors.warning;
  return colors.danger;
}

const macroLine = (t: { protein_g: number; carbs_g: number; fat_g: number }) =>
  `P ${Math.round(t.protein_g)} · C ${Math.round(t.carbs_g)} · F ${Math.round(t.fat_g)}`;

/**
 * The Food tab's Plan view: the day's plan meal by meal, what you logged against
 * it, and how closely the macros match.
 */
export function DayPlan({ day, logs, onLogged }: Props) {
  const [data, setData] = useState<Loaded | null>(null);
  const [picking, setPicking] = useState(false);
  const [busyMeal, setBusyMeal] = useState<Meal | null>(null);
  const [choosing, setChoosing] = useState<DietPlanItem | null>(null);
  const [busyItem, setBusyItem] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    Promise.all([listDietPlans(), listPlanTotals(), listPlanDays(day, day)])
      .then(([plans, totals, planDays]) => {
        const activeId = plans.find((p) => p.is_active)?.id ?? null;
        setData({ plans, totals, planId: planIdForDay(day, planDays, activeId) });
      })
      .catch((e) => setError(errorMessage(e)));
  }, [day]);
  useFocusEffect(load);

  async function handleLogMeal(plan: DietPlan, meal: Meal) {
    setError(null);
    setBusyMeal(meal);
    try {
      await logPlanMeal(plan, day, meal);
      onLogged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusyMeal(null);
    }
  }

  async function handleLogItem(item: DietPlanItem) {
    setError(null);
    setBusyItem(true);
    try {
      await logFood(day, item.meal, item.food_id, item.grams);
      setChoosing(null);
      onLogged();
    } catch (e) {
      setError(errorMessage(e));
      setChoosing(null);
    } finally {
      setBusyItem(false);
    }
  }

  async function handlePickPlan(id: string) {
    setPicking(false);
    const plan = data?.plans.find((p) => p.id === id);
    if (!plan) return;
    try {
      await setDayPlan(day, plan);
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (error && !data) {
    return (
      <View style={styles.card}>
        <Text style={styles.error}>{error}</Text>
        <Button label="Try again" onPress={load} variant="secondary" />
      </View>
    );
  }
  if (!data) return <ActivityIndicator color={colors.accent} />;

  if (data.plans.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.text}>You don’t have a diet plan yet.</Text>
        <Text style={styles.dim}>Make one in Settings: the foods and amounts you plan to eat at each meal.</Text>
        <Button label="Make a diet plan" onPress={() => router.navigate('/settings')} variant="secondary" />
      </View>
    );
  }

  const plan = data.plans.find((p) => p.id === data.planId) ?? null;
  const eatenDay = sumMacros(logs);
  const plannedDay = plan ? planDayTotals(data.totals, plan.id) : null;
  const dayAccuracy = plannedDay && logs.length > 0 ? macroAccuracy(eatenDay, plannedDay) : null;

  return (
    <View style={styles.gap}>
      {data.plans.length > 1 || !plan ? (
        <Pressable onPress={() => setPicking(true)} style={({ pressed }) => [styles.picker, pressed && styles.pressed]}>
          <Text style={styles.dim}>Following</Text>
          <Text style={styles.pickerName} numberOfLines={1}>
            {plan?.name ?? 'Pick a plan'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textDim} />
        </Pressable>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {plan && plannedDay ? (
        <>
          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.label}>Plan accuracy</Text>
              {dayAccuracy !== null ? (
                <Text style={[styles.percent, { color: accuracyColor(dayAccuracy) }]}>{Math.round(dayAccuracy)}%</Text>
              ) : null}
            </View>
            {plan.items.length === 0 ? (
              <>
                <Text style={styles.text}>“{plan.name}” has no foods yet.</Text>
                <Button
                  label="Add foods to this plan"
                  onPress={() => router.push({ pathname: '/plan/[id]', params: { id: plan.id } })}
                  variant="secondary"
                />
              </>
            ) : dayAccuracy === null ? (
              <Text style={styles.dim}>Log what you eat and this shows how closely it matches the plan.</Text>
            ) : null}
            <Text style={styles.dim}>
              Eaten {formatNumber(Math.round(eatenDay.kcal))} of {formatNumber(Math.round(plannedDay.kcal))} kcal
            </Text>
            <Text style={styles.dim}>
              {macroLine(eatenDay)} g of {macroLine(plannedDay)} g
            </Text>
          </View>

          {MEALS.map((meal) => {
            const items = plan.items.filter((item) => item.meal === meal.key);
            const mealLogs = logs.filter((log) => log.meal === meal.key);
            if (items.length === 0 && mealLogs.length === 0) return null;

            const c = compareMeal(items, mealLogs, mealTotals(data.totals, plan.id, meal.key));
            const swap = describeSwap(c.missing, c.extra);
            return (
              <View key={meal.key} style={styles.card}>
                <View style={styles.header}>
                  <Text style={styles.label}>{meal.label}</Text>
                  {c.accuracy !== null ? (
                    <Text style={[styles.mealPercent, { color: accuracyColor(c.accuracy) }]}>{Math.round(c.accuracy)}%</Text>
                  ) : null}
                </View>

                {items.map((item) => {
                  const done = c.matched.has(item.food_id);
                  return (
                    <Pressable
                      key={item.id}
                      disabled={done}
                      onPress={() => setChoosing(item)}
                      accessibilityLabel={done ? undefined : `Log or swap ${item.food.name}`}
                      style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
                      <Ionicons
                        name={done ? 'checkmark-circle' : 'ellipse-outline'}
                        size={20}
                        color={done ? colors.success : colors.textDim}
                      />
                      <Text style={[styles.text, styles.itemName]} numberOfLines={1}>
                        {item.food.name}
                      </Text>
                      <Text style={styles.dim}>{formatNumber(item.grams)} g</Text>
                      {done ? null : <Ionicons name="swap-horizontal" size={18} color={colors.accent} />}
                    </Pressable>
                  );
                })}

                {swap && mealLogs.length > 0 ? (
                  <Text style={styles.swap}>Ate {swap}</Text>
                ) : c.extra.length > 0 ? (
                  <Text style={styles.swap}>Also ate {c.extra.join(', ')}</Text>
                ) : null}

                {mealLogs.length > 0 ? (
                  <Text style={styles.dim}>
                    {macroLine(c.eaten)} g of {macroLine(c.planned)} g
                  </Text>
                ) : items.length > 0 ? (
                  <Button
                    label="Log as planned"
                    onPress={() => handleLogMeal(plan, meal.key)}
                    variant="secondary"
                    loading={busyMeal === meal.key}
                  />
                ) : null}
              </View>
            );
          })}
        </>
      ) : null}

      <Sheet visible={choosing !== null} title={choosing?.food.name ?? ''} onClose={() => setChoosing(null)}>
        {choosing ? (
          <View style={styles.sheetBody}>
            <Text style={styles.dim}>
              Planned: {formatNumber(choosing.grams)} g for {MEALS.find((m) => m.key === choosing.meal)?.label.toLowerCase()}
            </Text>
            <Button label={`Log ${formatNumber(choosing.grams)} g as planned`} onPress={() => handleLogItem(choosing)} loading={busyItem} />
            <Button
              label="Swap for another food"
              variant="secondary"
              onPress={() => {
                setChoosing(null);
                router.push({ pathname: '/plan/swap', params: { day, planId: choosing.plan_id, itemId: choosing.id } });
              }}
            />
          </View>
        ) : null}
      </Sheet>

      <SelectModal
        visible={picking}
        title="Plan for this day"
        options={data.plans.map((p) => ({
          id: p.id,
          label: p.name,
          meta: `${formatNumber(Math.round(planDayTotals(data.totals, p.id).kcal))} kcal${p.is_active ? ' · Active' : ''}`,
        }))}
        selectedId={data.planId}
        onPick={handlePickPlan}
        onClose={() => setPicking(false)}
      />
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
    gap: spacing.sm,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: colors.textDim, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  percent: { fontSize: 32, fontWeight: '800' },
  mealPercent: { fontSize: 18, fontWeight: '700' },
  text: { color: colors.text, fontSize: 16 },
  dim: { color: colors.textDim, fontSize: 14 },
  error: { color: colors.danger, fontSize: 15 },
  swap: { color: colors.warning, fontSize: 14 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, borderRadius: radius.sm, paddingHorizontal: spacing.xs },
  sheetBody: { gap: spacing.md },
  itemName: { flex: 1 },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: TAP_TARGET,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  pickerName: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
  pressed: { backgroundColor: colors.cardPressed },
});
