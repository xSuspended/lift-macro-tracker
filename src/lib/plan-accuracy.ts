import type { DayTotals, DietPlanItem, Food, FoodLog, Meal, PlanMealTotals } from './types';

export type MacroAmounts = Pick<DayTotals, 'protein_g' | 'carbs_g' | 'fat_g'>;

const MACROS = ['protein_g', 'carbs_g', 'fat_g'] as const;

/**
 * How closely what you ate matches the plan, 0–100, judged on protein, carbs and
 * fat only. Each macro scores 100% when it matches and loses a point for every
 * 1% it's over or under; the three are averaged. Because only macros count,
 * swapping one carb for another (rice for potatoes) still scores well.
 * null when the plan has none of any macro to compare against.
 */
export function macroAccuracy(eaten: MacroAmounts, planned: MacroAmounts): number | null {
  const scores = MACROS.filter((m) => planned[m] > 0).map((m) =>
    Math.max(0, 1 - Math.abs(eaten[m] - planned[m]) / planned[m]),
  );
  if (scores.length === 0) return null;
  return (scores.reduce((sum, s) => sum + s, 0) / scores.length) * 100;
}

export function sumMacros(rows: MacroAmounts[]): MacroAmounts & { kcal: number } {
  const total = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const row of rows) {
    total.kcal += 'kcal' in row ? Number(row.kcal) : 0;
    for (const m of MACROS) total[m] += Number(row[m]);
  }
  return total;
}

export type MealComparison = {
  /** null when nothing is planned for this meal, or nothing has been logged yet. */
  accuracy: number | null;
  eaten: MacroAmounts & { kcal: number };
  planned: MacroAmounts & { kcal: number };
  /** Planned foods you logged. */
  matched: Set<string>;
  /** Planned foods not logged. */
  missing: string[];
  /** Logged foods that weren't in the plan. */
  extra: string[];
};

/** Compares one meal's log with the plan, food by food and by macros. */
export function compareMeal(items: DietPlanItem[], logs: FoodLog[], plannedTotals: PlanMealTotals | undefined): MealComparison {
  const eaten = sumMacros(logs);
  const planned = plannedTotals ? sumMacros([plannedTotals]) : { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

  const loggedFoodIds = new Set(logs.map((log) => log.food_id).filter((id): id is string => id !== null));
  const plannedFoodIds = new Set(items.map((item) => item.food_id));

  return {
    accuracy: logs.length > 0 ? macroAccuracy(eaten, planned) : null,
    eaten,
    planned,
    matched: new Set(items.filter((item) => loggedFoodIds.has(item.food_id)).map((item) => item.food_id)),
    missing: items.filter((item) => !loggedFoodIds.has(item.food_id)).map((item) => item.food.name),
    extra: logs.filter((log) => !log.food_id || !plannedFoodIds.has(log.food_id)).map((log) => log.name ?? 'Quick add'),
  };
}

/** "Rice instead of Potatoes", or null when nothing was swapped. */
export function describeSwap(missing: string[], extra: string[]) {
  if (missing.length === 0 || extra.length === 0) return null;
  return `${listNames(extra)} instead of ${listNames(missing)}`;
}

function listNames(names: string[]) {
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** What a swap can be matched on. */
export type SwapTarget = 'kcal' | 'protein' | 'carbs' | 'fat';

export const SWAP_TARGETS = [
  { key: 'kcal', label: 'Calories', per100: 'kcal_per_100g', unit: 'kcal', kcalPerGram: 1 },
  { key: 'protein', label: 'Protein', per100: 'protein_per_100g', unit: 'g protein', kcalPerGram: 4 },
  { key: 'carbs', label: 'Carbs', per100: 'carbs_per_100g', unit: 'g carbs', kcalPerGram: 4 },
  { key: 'fat', label: 'Fat', per100: 'fat_per_100g', unit: 'g fat', kcalPerGram: 9 },
] as const satisfies readonly { key: SwapTarget; label: string; per100: keyof Food; unit: string; kcalPerGram: number }[];

const MACROS_ONLY = SWAP_TARGETS.filter((t) => t.key !== 'kcal');

/** More than this, or 4× the planned amount, is too much to suggest. */
const MAX_SWAP_GRAMS = 1000;

/** The macro a food is mostly there for: the one giving it the most calories. */
export function mainMacro(food: Food) {
  return MACROS_ONLY.reduce((best, m) =>
    Number(food[m.per100]) * m.kcalPerGram > Number(food[best.per100]) * best.kcalPerGram ? m : best,
  );
}

/**
 * How much of `food` replaces a planned food so that `target` (calories or a
 * macro) comes out the same, rounded to 5 g. `tooMuch` flags amounts nobody
 * would eat, like matching dahi's fat with banana. null when `food` has none
 * of that target.
 */
export function swapAmount(item: DietPlanItem, food: Food, target: SwapTarget) {
  const t = SWAP_TARGETS.find((x) => x.key === target) ?? SWAP_TARGETS[0];
  const planned = (Number(item.food[t.per100]) * Number(item.grams)) / 100;
  const per100 = Number(food[t.per100]);
  if (per100 <= 0 || planned <= 0) return null;
  const grams = Math.max(5, Math.round((planned / per100) * 20) * 5);
  const kcal = (Number(food.kcal_per_100g) * grams) / 100;
  const plannedKcal = (Number(item.food.kcal_per_100g) * Number(item.grams)) / 100;
  const tooMuch = grams > Math.max(MAX_SWAP_GRAMS, Number(item.grams) * 4);
  return {
    grams,
    tooMuch,
    note:
      `${grams} g ${food.name} ≈ ${Math.round(planned)} ${t.unit}, the same as ${formatGrams(item.grams)} g ${item.food.name}.` +
      (target === 'kcal' ? '' : `\nCalories: ${Math.round(kcal)} kcal, against ${Math.round(plannedKcal)} kcal planned.`),
  };
}

/** What to match on by default: the planned food's main macro, or calories if that would take a silly amount. */
export function defaultSwapTarget(item: DietPlanItem, food: Food): SwapTarget {
  const main = mainMacro(item.food).key;
  const byMain = swapAmount(item, food, main);
  return byMain && !byMain.tooMuch ? main : 'kcal';
}

const formatGrams = (n: number) => Math.round(Number(n) * 10) / 10;

/** What a whole plan adds up to across all meals. */
export function planDayTotals(totals: PlanMealTotals[], planId: string) {
  return sumMacros(totals.filter((t) => t.plan_id === planId));
}

export function mealTotals(totals: PlanMealTotals[], planId: string, meal: Meal) {
  return totals.find((t) => t.plan_id === planId && t.meal === meal);
}
