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

const MACRO_INFO = [
  { key: 'protein', per100: 'protein_per_100g', kcalPerGram: 4, label: 'protein' },
  { key: 'carbs', per100: 'carbs_per_100g', kcalPerGram: 4, label: 'carbs' },
  { key: 'fat', per100: 'fat_per_100g', kcalPerGram: 9, label: 'fat' },
] as const;

/**
 * How much of `food` replaces a planned food: enough to give the same grams of
 * the macro the planned food is mostly there for (carbs for potatoes, protein
 * for chicken). Rounded to 5 g. null when `food` has none of that macro.
 */
export function swapAmount(item: DietPlanItem, food: Food) {
  const main = MACRO_INFO.reduce((best, m) =>
    item.food[m.per100] * m.kcalPerGram > item.food[best.per100] * best.kcalPerGram ? m : best,
  );
  const plannedGrams = (item.food[main.per100] * item.grams) / 100;
  if (food[main.per100] <= 0 || plannedGrams <= 0) return null;
  const grams = Math.max(5, Math.round((plannedGrams / food[main.per100]) * 20) * 5);
  return { grams, note: `${grams} g gives the same ${Math.round(plannedGrams)} g of ${main.label} as ${item.grams} g ${item.food.name}.` };
}

/** What a whole plan adds up to across all meals. */
export function planDayTotals(totals: PlanMealTotals[], planId: string) {
  return sumMacros(totals.filter((t) => t.plan_id === planId));
}

export function mealTotals(totals: PlanMealTotals[], planId: string, meal: Meal) {
  return totals.find((t) => t.plan_id === planId && t.meal === meal);
}
