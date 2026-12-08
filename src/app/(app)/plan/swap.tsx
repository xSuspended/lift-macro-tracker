import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AmountSheet } from '@/components/amount-sheet';
import { Button } from '@/components/button';
import { FoodFinder } from '@/components/food-finder';
import { Segmented } from '@/components/segmented';
import { getPlanItem } from '@/lib/diet-plans';
import { listFoods, logFood, MEALS, nutritionFor } from '@/lib/food';
import { errorMessage, formatNumber } from '@/lib/format';
import { goBack } from '@/lib/navigation';
import { defaultSwapTarget, mainMacro, SWAP_TARGETS, swapAmount, type SwapTarget } from '@/lib/plan-accuracy';
import { colors, radius, spacing } from '@/lib/theme';
import type { DietPlanItem, Food } from '@/lib/types';

/**
 * Log a different food in place of one from the plan, e.g. rice instead of
 * potatoes. The amount starts at whatever matches the planned food's main macro.
 */
export default function SwapPlanFoodScreen() {
  const { day, itemId } = useLocalSearchParams<{ day: string; itemId: string }>();
  const [item, setItem] = useState<DietPlanItem | null>(null);
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [picked, setPicked] = useState<Food | null>(null);
  // null: match on the default for the picked food (see defaultSwapTarget).
  const [chosenTarget, setChosenTarget] = useState<SwapTarget | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A newly picked food starts matched on its default target again.
  const pick = useCallback((food: Food) => {
    setChosenTarget(null);
    setPicked(food);
  }, []);

  // Food ids we've already seen, so a food created from here opens straight
  // into the amount picker on return.
  const knownFoodIds = useRef<Set<string>>(new Set());
  const creatingFood = useRef(false);

  const loadFoods = useCallback(() => {
    listFoods()
      .then((f) => {
        if (creatingFood.current) {
          creatingFood.current = false;
          const created = f.find((food) => !knownFoodIds.current.has(food.id));
          if (created) pick(created);
        }
        knownFoodIds.current = new Set(f.map((food) => food.id));
        setFoods(f);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [pick]);

  const load = useCallback(() => {
    setError(null);
    getPlanItem(itemId)
      .then(setItem)
      .catch((e) => setError(`Couldn’t find that planned food: ${errorMessage(e)}`));
    loadFoods();
  }, [itemId, loadFoods]);
  useFocusEffect(load);

  const target: SwapTarget = chosenTarget ?? (item && picked ? defaultSwapTarget(item, picked) : 'kcal');

  const mealLabel = MEALS.find((m) => m.key === item?.meal)?.label ?? 'Diary';
  const suggestion = item && picked ? swapAmount(item, picked, target) : null;
  const targetLabel = SWAP_TARGETS.find((t) => t.key === target)?.label.toLowerCase() ?? 'calories';
  const planned = item ? nutritionFor(item.food, item.grams) : null;
  const main = item ? mainMacro(item.food) : null;

  let note: string | undefined;
  if (item && picked) {
    if (!suggestion) note = `${picked.name} has no ${targetLabel}, so there's no matching amount. Pick something else to match.`;
    else if (suggestion.tooMuch)
      note = `${picked.name} has very little ${targetLabel}: matching it would take ${formatNumber(suggestion.grams)} g. Try matching something else.`;
    else note = suggestion.note;
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: item ? `Instead of ${item.food.name}` : 'Swap food' }} />

      <View style={styles.top}>
        {item && planned && main ? (
          <View style={styles.card}>
            <Text style={styles.label}>Replacing</Text>
            <Text style={styles.name}>
              {formatNumber(item.grams)} g {item.food.name}
            </Text>
            <Text style={styles.dim}>
              {Math.round(planned.kcal)} kcal · P {Math.round(planned.protein_g)} · C {Math.round(planned.carbs_g)} · F{' '}
              {Math.round(planned.fat_g)} g
            </Text>
            <Text style={styles.hint}>
              Pick a food and the amount is set to give the same {main.label.toLowerCase()}. You can match calories or another
              macro instead.
            </Text>
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {error && (foods === null || item === null) ? <Button label="Try again" onPress={load} variant="secondary" /> : null}
      </View>

      <FoodFinder
        foods={foods?.filter((f) => f.id !== item?.food_id) ?? null}
        mealLabel={mealLabel}
        onPick={pick}
        onNewFood={(name) => {
          creatingFood.current = true;
          router.push({ pathname: '/food/edit', params: { name } });
        }}
        onEditFood={(food) => router.push({ pathname: '/food/edit', params: { id: food.id } })}
        onFoodSaved={loadFoods}
      />

      <AmountSheet
        food={picked}
        resetKey={target}
        initialGrams={suggestion && !suggestion.tooMuch ? suggestion.grams : undefined}
        extra={
          item ? (
            <View style={styles.match}>
              <Text style={styles.dim}>Match {formatNumber(item.grams)} g {item.food.name} on</Text>
              <Segmented options={SWAP_TARGETS.map((t) => ({ key: t.key, label: t.label }))} value={target} onChange={setChosenTarget} />
            </View>
          ) : null
        }
        note={note}
        submitLabel={`Add to ${mealLabel}`}
        onClose={() => setPicked(null)}
        onSubmit={async (grams) => {
          if (!picked || !item) return;
          await logFood(day, item.meal, picked.id, grams);
          setPicked(null);
          goBack('/food');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', backgroundColor: colors.bg },
  top: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
  },
  label: { color: colors.textDim, fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  dim: { color: colors.textDim, fontSize: 14 },
  hint: { color: colors.accent, fontSize: 13, marginTop: spacing.xs },
  match: { gap: spacing.xs },
  error: { color: colors.danger, fontSize: 15 },
});
