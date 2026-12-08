import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AmountSheet } from '@/components/amount-sheet';
import { Button } from '@/components/button';
import { FoodFinder } from '@/components/food-finder';
import { addPlanItem } from '@/lib/diet-plans';
import { listFoods, MEALS } from '@/lib/food';
import { errorMessage } from '@/lib/format';
import { goBack } from '@/lib/navigation';
import { colors, spacing } from '@/lib/theme';
import type { Food, Meal } from '@/lib/types';

/** Pick a food and amount to add to one meal of a diet plan. */
export default function AddPlanFoodScreen() {
  const { planId, meal } = useLocalSearchParams<{ planId: string; meal: Meal }>();
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [picked, setPicked] = useState<Food | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Food ids we've already seen, so a food created from here opens straight
  // into the amount picker on return.
  const knownFoodIds = useRef<Set<string>>(new Set());
  const creatingFood = useRef(false);

  const load = useCallback(() => {
    setError(null);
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
  useFocusEffect(load);

  const mealLabel = MEALS.find((m) => m.key === meal)?.label ?? 'Plan';
  const back = { pathname: '/plan/[id]', params: { id: planId } } as const;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: `Plan: ${mealLabel}` }} />

      {error ? (
        <View style={styles.top}>
          <Text style={styles.error}>{error}</Text>
          {foods === null ? <Button label="Try again" onPress={load} variant="secondary" /> : null}
        </View>
      ) : null}

      <FoodFinder
        foods={foods}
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
        submitLabel={`Add to ${mealLabel}`}
        onClose={() => setPicked(null)}
        onSubmit={async (grams) => {
          if (!picked) return;
          await addPlanItem(planId, meal, picked.id, grams);
          setPicked(null);
          goBack(back);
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
