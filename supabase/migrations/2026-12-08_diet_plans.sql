-- Diet plans: a meal-by-meal outline of foods and amounts to follow, which the
-- Food tab compares with what you actually logged.
-- 1. diet_plans: named plans. One can be the active plan, used on any day
--    that hasn't picked a different one.
-- 2. diet_plan_items: the foods and grams in each meal of a plan.
-- 3. diet_plan_days: which plan a day followed, only for days where you picked
--    a plan other than the active one (e.g. "Rest day").
-- 4. diet_plan_totals view: calories and macros per meal of each plan.
-- Only adds new tables and a view; nothing existing is changed.
-- Safe to run more than once: anything already there is skipped.

create table if not exists public.diet_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 80),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

-- At most one active plan per person.
create unique index if not exists diet_plans_one_active
  on public.diet_plans (user_id) where is_active;

alter table public.diet_plans enable row level security;

drop policy if exists "Own diet plans" on public.diet_plans;
create policy "Own diet plans" on public.diet_plans
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.diet_plan_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  plan_id uuid not null references public.diet_plans on delete cascade,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  food_id uuid not null references public.foods on delete cascade,
  grams numeric(7, 2) not null check (grams > 0),
  created_at timestamptz not null default now()
);

create index if not exists diet_plan_items_plan on public.diet_plan_items (plan_id);

alter table public.diet_plan_items enable row level security;

drop policy if exists "Own diet plan items" on public.diet_plan_items;
create policy "Own diet plan items" on public.diet_plan_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.diet_plan_days (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  logged_on date not null,
  plan_id uuid not null references public.diet_plans on delete cascade,
  primary key (user_id, logged_on)
);

alter table public.diet_plan_days enable row level security;

drop policy if exists "Own diet plan days" on public.diet_plan_days;
create policy "Own diet plan days" on public.diet_plan_days
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace view public.diet_plan_totals
with (security_invoker = on) as
select
  i.user_id,
  i.plan_id,
  i.meal,
  round(sum(f.kcal_per_100g * i.grams / 100), 0) as kcal,
  round(sum(f.protein_per_100g * i.grams / 100), 1) as protein_g,
  round(sum(f.carbs_per_100g * i.grams / 100), 1) as carbs_g,
  round(sum(f.fat_per_100g * i.grams / 100), 1) as fat_g
from public.diet_plan_items i
join public.foods f on f.id = i.food_id
group by i.user_id, i.plan_id, i.meal;
