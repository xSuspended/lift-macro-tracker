-- Fibre, vitamins and minerals.
-- 1. foods.nutrients: per 100 g, keyed by nutrient (e.g. {"fiber_g": 2.6,
--    "vitamin_c_mg": 8.7}). Empty for foods nobody has filled in yet.
-- 2. profiles.nutrient_group: whose recommended daily amounts to compare with.
-- 3. daily_nutrients view: each day's total of every nutrient, from logged foods.
-- Only adds a column to two tables and a new view; existing data is untouched.
-- Safe to run more than once.

alter table public.foods add column if not exists nutrients jsonb;

alter table public.profiles add column if not exists nutrient_group text
  check (nutrient_group in ('men_19_30', 'men_31_50', 'women_19_30', 'women_31_50'));

-- Logs from a food use that food's nutrients for the grams eaten. Quick adds
-- have no food, so they add nothing here.
create or replace view public.daily_nutrients
with (security_invoker = on) as
select
  l.user_id,
  l.logged_on,
  n.key as nutrient,
  round(sum(n.value::numeric * l.grams / 100), 3) as amount
from public.food_logs l
join public.foods f on f.id = l.food_id
cross join lateral jsonb_each_text(coalesce(f.nutrients, '{}'::jsonb)) as n
where l.grams is not null
group by l.user_id, l.logged_on, n.key;
