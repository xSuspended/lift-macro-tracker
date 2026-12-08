import { FOOD_COLUMNS } from './food';
import { supabase } from './supabase';
import type { DietPlan, DietPlanItem, Meal, PlanMealTotals } from './types';

const PLAN_COLUMNS = `id, name, is_active, items:diet_plan_items(id, plan_id, meal, food_id, grams, food:foods(${FOOD_COLUMNS}))`;

// ---------- plans ----------

/** Every plan with its foods, oldest first. */
export async function listDietPlans(): Promise<DietPlan[]> {
  const { data, error } = await supabase
    .from('diet_plans')
    .select(PLAN_COLUMNS)
    .order('created_at')
    .order('created_at', { referencedTable: 'diet_plan_items' });
  if (error) throw error;
  return data as unknown as DietPlan[];
}

export async function getDietPlan(id: string): Promise<DietPlan> {
  const { data, error } = await supabase
    .from('diet_plans')
    .select(PLAN_COLUMNS)
    .eq('id', id)
    .order('created_at', { referencedTable: 'diet_plan_items' })
    .single();
  if (error) throw error;
  return data as unknown as DietPlan;
}

/** Your first plan becomes the active one. Returns the new plan's id. */
export async function createDietPlan(name: string): Promise<string> {
  const { count, error: countError } = await supabase
    .from('diet_plans')
    .select('id', { count: 'exact', head: true })
    .eq('is_active', true);
  if (countError) throw countError;

  const { data, error } = await supabase
    .from('diet_plans')
    .insert({ name, is_active: count === 0 })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function renameDietPlan(id: string, name: string) {
  const { error } = await supabase.from('diet_plans').update({ name }).eq('id', id);
  if (error) throw error;
}

/** Days that picked this plan go back to following the active plan. */
export async function deleteDietPlan(id: string) {
  const { error } = await supabase.from('diet_plans').delete().eq('id', id);
  if (error) throw error;
}

/** The active plan is the one used on any day that hasn't picked another. */
export async function setActivePlan(id: string) {
  // Only one plan may be active, so switch the old one off first.
  const { error: offError } = await supabase.from('diet_plans').update({ is_active: false }).eq('is_active', true);
  if (offError) throw offError;
  const { error } = await supabase.from('diet_plans').update({ is_active: true }).eq('id', id);
  if (error) throw error;
}

// ---------- foods in a plan ----------

export async function getPlanItem(id: string): Promise<DietPlanItem> {
  const { data, error } = await supabase
    .from('diet_plan_items')
    .select(`id, plan_id, meal, food_id, grams, food:foods(${FOOD_COLUMNS})`)
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as unknown as DietPlanItem;
}

export async function addPlanItem(planId: string, meal: Meal, foodId: string, grams: number) {
  const { error } = await supabase.from('diet_plan_items').insert({ plan_id: planId, meal, food_id: foodId, grams });
  if (error) throw error;
}

export async function updatePlanItemGrams(id: string, grams: number) {
  const { error } = await supabase.from('diet_plan_items').update({ grams }).eq('id', id);
  if (error) throw error;
}

export async function deletePlanItem(id: string) {
  const { error } = await supabase.from('diet_plan_items').delete().eq('id', id);
  if (error) throw error;
}

/** Calories and macros per meal of every plan, from the `diet_plan_totals` view. */
export async function listPlanTotals(): Promise<PlanMealTotals[]> {
  const { data, error } = await supabase.from('diet_plan_totals').select('plan_id, meal, kcal, protein_g, carbs_g, fat_g');
  if (error) throw error;
  return data;
}

// ---------- which plan a day follows ----------

/** Days that picked a plan other than the active one. */
export async function listPlanDays(fromDay: string, toDay: string): Promise<{ logged_on: string; plan_id: string }[]> {
  const { data, error } = await supabase
    .from('diet_plan_days')
    .select('logged_on, plan_id')
    .gte('logged_on', fromDay)
    .lte('logged_on', toDay);
  if (error) throw error;
  return data;
}

/** Picking the active plan clears the day's choice, so it keeps following whichever plan is active. */
export async function setDayPlan(day: string, plan: DietPlan) {
  const { error } = plan.is_active
    ? await supabase.from('diet_plan_days').delete().eq('logged_on', day)
    : await supabase.from('diet_plan_days').upsert({ logged_on: day, plan_id: plan.id });
  if (error) throw error;
}

/** The plan a day follows: the one picked for it, otherwise the active plan. */
export function planIdForDay(day: string, planDays: { logged_on: string; plan_id: string }[], activePlanId: string | null) {
  return planDays.find((d) => d.logged_on === day)?.plan_id ?? activePlanId;
}

/** Logs a meal of the plan exactly as planned. The database fills in the macros. */
export async function logPlanMeal(plan: DietPlan, day: string, meal: Meal) {
  const items = plan.items.filter((item) => item.meal === meal);
  if (items.length === 0) return;
  const { error } = await supabase
    .from('food_logs')
    .insert(items.map((item) => ({ logged_on: day, meal, food_id: item.food_id, grams: item.grams })));
  if (error) throw error;
}
