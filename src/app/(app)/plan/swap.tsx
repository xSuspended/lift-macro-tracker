import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AmountSheet } from '@/components/amount-sheet';
import { Button } from '@/components/button';
import { FoodFinder } from '@/components/food-finder';
import { getPlanItem } from '@/lib/diet-plans';
import { listFoods, logFood, MEALS, nutritionFor } from '@/lib/food';
import { errorMessage, formatNumber } from '@/lib/format';
import { goBack } from '@/lib/navigation';
import { mainMacro, swapAmount } from '@/lib/plan-accuracy';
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
  const [error, setError] = useState<string | null>(null);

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
          if (created) setPicked(created);
        }
        knownFoodIds.current = new Set(f.map((food) => food.id));
        setFoods(f);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const load = useCallback(() => {
    setError(null);
    getPlanItem(itemId)
      .then(setItem)
      .catch((e) => setError(`Couldn’t find that planned food: ${errorMessage(e)}`));
    loadFoods();
  }, [itemId, loadFoods]);
  useFocusEffect(load);

  const mealLabel = MEALS.find((m) => m.key === item?.meal)?.label ?? 'Diary';
  const suggestion = item && picked ? swapAmount(item, picked) : null;
  const planned = item ? nutritionFor(item.food, item.grams) : null;
  const main = item ? mainMacro(item.food) : null;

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
            <Text style={styles.hint}>Pick a food and the amount is set to give the same {main.label}.</Text>
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {error && (foods === null || item === null) ? <Button label="Try again" onPress={load} variant="secondary" /> : null}
      </View>

      <FoodFinder
        foods={foods?.filter((f) => f.id !== item?.food_id) ?? null}
        mealLabel={mealLabel}
        onPick={setPicked}
        onNewFood={(name) => {
          creatingFood.current = true;
          router.push({ pathname: '/food/edit', params: { name } });
        }}
        onEditFood={(food) => router.push({ pathname: '/food/edit', params: { id: food.id } })}
        onFoodSaved={loadFoods}
      />

      <AmountSheet
        food={picked}
        initialGrams={suggestion?.grams}
        note={
          suggestion?.note ??
          (item && main ? `${picked?.name ?? 'This food'} has no ${main.label}, so there's no matching amount.` : undefined)
        }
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
  error: { color: colors.danger, fontSize: 15 },
});
