import { supabase } from './supabase';

// Fibre, vitamins and minerals. Values on `foods.nutrients` are per 100 g,
// keyed by `key`, in the same units as USDA FoodData Central.

export type NutrientGroup = 'men_19_30' | 'men_31_50' | 'women_19_30' | 'women_31_50';

export const NUTRIENT_GROUPS: { key: NutrientGroup; label: string }[] = [
  { key: 'men_19_30', label: 'Men 19–30' },
  { key: 'men_31_50', label: 'Men 31–50' },
  { key: 'women_19_30', label: 'Women 19–30' },
  { key: 'women_31_50', label: 'Women 31–50' },
];

export type NutrientDef = {
  key: string;
  label: string;
  unit: 'g' | 'mg' | 'µg';
  section: 'Fibre' | 'Vitamins' | 'Minerals';
  /** USDA FoodData Central nutrient ids, in order of preference. */
  usdaIds: number[];
  /** Recommended amount per day, by group. */
  target: Record<NutrientGroup, number>;
  /** An upper limit to stay under (sodium), not a target to reach. */
  limit?: boolean;
};

const same = (n: number): Record<NutrientGroup, number> => ({ men_19_30: n, men_31_50: n, women_19_30: n, women_31_50: n });
const bySex = (men: number, women: number): Record<NutrientGroup, number> => ({
  men_19_30: men,
  men_31_50: men,
  women_19_30: women,
  women_31_50: women,
});

/**
 * Daily amounts from the US Dietary Reference Intakes (RDA, or AI where there's
 * no RDA), as listed by the NIH Office of Dietary Supplements, and fibre from
 * the Dietary Guidelines for Americans 2020–2025 (14 g per 1,000 kcal). Sodium
 * is the "reduce intake above this" level.
 */
export const NUTRIENTS: NutrientDef[] = [
  { key: 'fiber_g', label: 'Fibre', unit: 'g', section: 'Fibre', usdaIds: [1079], target: { men_19_30: 34, men_31_50: 31, women_19_30: 28, women_31_50: 25 } },

  { key: 'vitamin_a_ug', label: 'Vitamin A', unit: 'µg', section: 'Vitamins', usdaIds: [1106], target: bySex(900, 700) },
  { key: 'vitamin_c_mg', label: 'Vitamin C', unit: 'mg', section: 'Vitamins', usdaIds: [1162], target: bySex(90, 75) },
  { key: 'vitamin_d_ug', label: 'Vitamin D', unit: 'µg', section: 'Vitamins', usdaIds: [1114], target: same(15) },
  { key: 'vitamin_e_mg', label: 'Vitamin E', unit: 'mg', section: 'Vitamins', usdaIds: [1109], target: same(15) },
  { key: 'vitamin_k_ug', label: 'Vitamin K', unit: 'µg', section: 'Vitamins', usdaIds: [1185], target: bySex(120, 90) },
  { key: 'thiamin_mg', label: 'Thiamin (B1)', unit: 'mg', section: 'Vitamins', usdaIds: [1165], target: bySex(1.2, 1.1) },
  { key: 'riboflavin_mg', label: 'Riboflavin (B2)', unit: 'mg', section: 'Vitamins', usdaIds: [1166], target: bySex(1.3, 1.1) },
  { key: 'niacin_mg', label: 'Niacin (B3)', unit: 'mg', section: 'Vitamins', usdaIds: [1167], target: bySex(16, 14) },
  { key: 'pantothenic_mg', label: 'Pantothenic acid (B5)', unit: 'mg', section: 'Vitamins', usdaIds: [1170], target: same(5) },
  { key: 'vitamin_b6_mg', label: 'Vitamin B6', unit: 'mg', section: 'Vitamins', usdaIds: [1175], target: same(1.3) },
  { key: 'folate_ug', label: 'Folate', unit: 'µg', section: 'Vitamins', usdaIds: [1190, 1177], target: same(400) },
  { key: 'vitamin_b12_ug', label: 'Vitamin B12', unit: 'µg', section: 'Vitamins', usdaIds: [1178], target: same(2.4) },
  { key: 'choline_mg', label: 'Choline', unit: 'mg', section: 'Vitamins', usdaIds: [1180], target: bySex(550, 425) },

  { key: 'calcium_mg', label: 'Calcium', unit: 'mg', section: 'Minerals', usdaIds: [1087], target: same(1000) },
  { key: 'iron_mg', label: 'Iron', unit: 'mg', section: 'Minerals', usdaIds: [1089], target: bySex(8, 18) },
  { key: 'magnesium_mg', label: 'Magnesium', unit: 'mg', section: 'Minerals', usdaIds: [1090], target: { men_19_30: 400, men_31_50: 420, women_19_30: 310, women_31_50: 320 } },
  { key: 'phosphorus_mg', label: 'Phosphorus', unit: 'mg', section: 'Minerals', usdaIds: [1091], target: same(700) },
  { key: 'potassium_mg', label: 'Potassium', unit: 'mg', section: 'Minerals', usdaIds: [1092], target: bySex(3400, 2600) },
  { key: 'zinc_mg', label: 'Zinc', unit: 'mg', section: 'Minerals', usdaIds: [1095], target: bySex(11, 8) },
  { key: 'copper_mg', label: 'Copper', unit: 'mg', section: 'Minerals', usdaIds: [1098], target: same(0.9) },
  { key: 'manganese_mg', label: 'Manganese', unit: 'mg', section: 'Minerals', usdaIds: [1101], target: bySex(2.3, 1.8) },
  { key: 'selenium_ug', label: 'Selenium', unit: 'µg', section: 'Minerals', usdaIds: [1103], target: same(55) },
  { key: 'sodium_mg', label: 'Sodium', unit: 'mg', section: 'Minerals', usdaIds: [1093], target: same(2300), limit: true },
];

export type NutrientValues = Record<string, number>;

/** A day's totals from the `daily_nutrients` view, keyed by nutrient. */
export async function getDayNutrients(day: string): Promise<NutrientValues> {
  const { data, error } = await supabase.from('daily_nutrients').select('nutrient, amount').eq('logged_on', day);
  if (error) throw error;
  return Object.fromEntries(data.map((row) => [row.nutrient, Number(row.amount)]));
}

export async function getNutrientGroup(): Promise<NutrientGroup | null> {
  const { data, error } = await supabase.from('profiles').select('nutrient_group').single();
  if (error) throw error;
  return data.nutrient_group;
}

export async function saveNutrientGroup(group: NutrientGroup) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('You are signed out. Sign in again.');
  const { error } = await supabase.from('profiles').update({ nutrient_group: group }).eq('id', data.session.user.id);
  if (error) throw error;
}

/** Saves fibre, vitamins and minerals for a food, without touching its calories or macros. */
export async function saveFoodNutrients(foodId: string, nutrients: NutrientValues | null) {
  const { error } = await supabase.from('foods').update({ nutrients }).eq('id', foodId);
  if (error) throw error;
}

/** Shows small amounts with enough digits to mean something. */
export function formatAmount(n: number) {
  if (n >= 100) return Math.round(n).toLocaleString();
  if (n >= 10) return (Math.round(n * 10) / 10).toString();
  return (Math.round(n * 100) / 100).toString();
}
