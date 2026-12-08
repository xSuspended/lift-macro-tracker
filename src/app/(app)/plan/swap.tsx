import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AmountSheet } from '@/components/amount-sheet';
import { Button } from '@/components/button';
import { FoodFinder } from '@/components/food-finder';
import { getDietPlan } from '@/lib/diet-plans';
import { listFoods, logFood, MEALS } from '@/lib/food';
import { errorMessage } from '@/lib/format';
import { goBack } from '@/lib/navigation';
import { swapAmount } from '@/lib/plan-accuracy';
import { colors, spacing } from '@/lib/theme';
import type { DietPlanItem, Food } from '@/lib/types';

/**
 * Log a different food in place of one from the plan, e.g. rice instead of
 * potatoes. The amount starts at whatever matches the planned food's main macro.
 */
export default function SwapPlanFoodScreen() {
  const { day, planId, itemId } = useLocalSearchParams<{ day: string; planId: string; itemId: string }>();
  const [item, setItem] = useState<DietPlanItem | null>(null);
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [picked, setPicked] = useState<Food | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Food ids we've already seen, so a food created from here opens straight
  // into the amount picker on return.
  const knownFoodIds = useRef<Set<string>>(new Set());
  const creatingFood = useRef(false);

  const load = useCallback(() => {
    setError(null);
    Promise.all([getDietPlan(planId), listFoods()])
      .then(([plan, f]) => {
        setItem(plan.items.find((i) => i.id === itemId) ?? null);
        if (creatingFood.current) {
          creatingFood.current = false;
          const created = f.find((food) => !knownFoodIds.current.has(food.id));
          if (created) setPicked(created);
        }
        knownFoodIds.current = new Set(f.map((food) => food.id));
        setFoods(f);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [planId, itemId]);
  useFocusEffect(load);

  const mealLabel = MEALS.find((m) => m.key === item?.meal)?.label ?? 'Diary';
  const suggestion = item && picked ? swapAmount(item, picked) : null;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: item ? `Instead of ${item.food.name}` : 'Swap food' }} />

      {error ? (
        <View style={styles.top}>
          <Text style={styles.error}>{error}</Text>
          {foods === null ? <Button label="Try again" onPress={load} variant="secondary" /> : null}
        </View>
      ) : null}

      <FoodFinder
        foods={foods?.filter((f) => f.id !== item?.food_id) ?? null}
        mealLabel={mealLabel}
        onPick={setPicked}
        onNewFood={(name) => {
          creatingFood.current = true;
          router.push({ pathname: '/food/edit', params: { name } });
        }}
        onEditFood={(food) => router.push({ pathname: '/food/edit', params: { id: food.id } })}
        onFoodSaved={load}
      />

      <AmountSheet
        food={picked}
        initialGrams={suggestion?.grams}
        note={suggestion?.note}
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
  top: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  error: { color: colors.danger, fontSize: 15 },
});
