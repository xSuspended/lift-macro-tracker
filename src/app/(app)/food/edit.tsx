import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { ScanLabel } from '@/components/scan-label';
import { ErrorScreen, LoadingScreen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { UsdaNutrientsSheet } from '@/components/usda-nutrients-sheet';
import { confirm } from '@/lib/confirm';
import { createFood, deleteFood, getFood, updateFood, type FoodInput } from '@/lib/food';
import { errorMessage, formatNumber } from '@/lib/format';
import { goBack } from '@/lib/navigation';
import { NUTRIENTS, saveFoodNutrients, type NutrientValues } from '@/lib/nutrients';
import { colors, spacing } from '@/lib/theme';

type Fields = {
  name: string;
  brand: string;
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  servingName: string;
  servingGrams: string;
  fiber: string;
};

const BLANK: Fields = { name: '', brand: '', kcal: '', protein: '', carbs: '', fat: '', servingName: '', servingGrams: '', fiber: '' };

/** Create a food from its nutrition label, or edit one of yours. */
export default function EditFoodScreen() {
  const params = useLocalSearchParams<{ id?: string; name?: string }>();
  const editingId = params.id;
  const [fields, setFields] = useState<Fields | null>(editingId ? null : { ...BLANK, name: params.name ?? '' });
  // Fibre, vitamins and minerals per 100 g; fibre is also editable as a field.
  const [nutrients, setNutrients] = useState<NutrientValues | null>(null);
  const [usdaOpen, setUsdaOpen] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFood = useCallback(() => {
    if (!editingId) return;
    setError(null);
    getFood(editingId)
      .then((food) => {
        setNutrients(food.nutrients);
        setFields({
          name: food.name,
          brand: food.brand ?? '',
          kcal: formatNumber(food.kcal_per_100g),
          protein: formatNumber(food.protein_per_100g),
          carbs: formatNumber(food.carbs_per_100g),
          fat: formatNumber(food.fat_per_100g),
          servingName: food.serving_name ?? '',
          servingGrams: food.serving_grams ? formatNumber(food.serving_grams) : '',
          fiber: food.nutrients?.fiber_g !== undefined ? formatNumber(food.nutrients.fiber_g) : '',
        });
      })
      .catch((e) => setError(errorMessage(e)));
  }, [editingId]);

  useEffect(loadFood, [loadFood]);

  if (!fields) return error ? <ErrorScreen message={error} onRetry={loadFood} /> : <LoadingScreen />;

  const set = (key: keyof Fields) => (text: string) => setFields({ ...fields, [key]: text });
  const knownCount = NUTRIENTS.filter((n) => n.key !== 'fiber_g' && nutrients?.[n.key] !== undefined).length;

  function parse(): FoodInput | string {
    const f = fields!;
    const num = (text: string) => (text.trim() === '' ? 0 : Number(text.replace(',', '.')));
    if (!f.name.trim()) return 'Give the food a name.';
    const values = [num(f.kcal), num(f.protein), num(f.carbs), num(f.fat)];
    if (values.some((v) => !Number.isFinite(v) || v < 0)) return 'Nutrition values must be numbers, none below zero.';
    if (f.kcal.trim() === '') return 'Enter the calories per 100 g.';
    if (values[1] > 100 || values[2] > 100 || values[3] > 100) return 'Protein, carbs and fat per 100 g can’t be more than 100 g.';

    const servingGrams = f.servingGrams.trim() === '' ? null : num(f.servingGrams);
    if (servingGrams !== null && (!Number.isFinite(servingGrams) || servingGrams <= 0)) {
      return 'Serving size must be a number of grams above zero.';
    }
    const fiber = num(f.fiber);
    if (!Number.isFinite(fiber) || fiber < 0 || fiber > 100) return 'Fibre per 100 g must be a number from 0 to 100.';

    return {
      name: f.name.trim(),
      brand: f.brand.trim() || null,
      kcal_per_100g: values[0],
      protein_per_100g: values[1],
      carbs_per_100g: values[2],
      fat_per_100g: values[3],
      serving_name: servingGrams ? f.servingName.trim() || 'serving' : null,
      serving_grams: servingGrams,
    };
  }

  async function handleSave() {
    const food = parse();
    if (typeof food === 'string') {
      setError(food);
      return;
    }
    setError(null);
    setBusy('save');
    try {
      // A typed fibre value joins whatever vitamins the food already has.
      const fiberText = fields!.fiber.trim();
      const merged: NutrientValues | null =
        fiberText === ''
          ? nutrients
          : { ...(nutrients ?? {}), fiber_g: Number(fiberText.replace(',', '.')) };
      if (editingId) {
        await updateFood(editingId, food);
        await saveFoodNutrients(editingId, merged);
      } else {
        await createFood({ ...food, nutrients: merged });
      }
      goBack('/food');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  async function handleDelete() {
    if (!editingId) return;
    const ok = await confirm(
      `Delete "${fields!.name}"?`,
      'Days you already logged it keep their numbers. Saved meals using it lose it.',
      'Delete',
    );
    if (!ok) return;
    setError(null);
    setBusy('delete');
    try {
      await deleteFood(editingId);
      goBack('/food');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: editingId ? 'Edit food' : 'New food' }} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextField label="Name" value={fields.name} onChangeText={set('name')} placeholder="e.g. Greek yoghurt 0%" />
        <TextField label="Brand (optional)" value={fields.brand} onChangeText={set('brand')} placeholder="e.g. Fage" />

        <Text style={styles.section}>Per 100 g</Text>
        <Text style={styles.hint}>Copy these from the “per 100 g” column of the nutrition label, or scan it.</Text>
        <ScanLabel
          onRead={(v) => {
            const show = (n: number | null, current: string) => (n === null ? current : formatNumber(n));
            setFields({
              ...fields,
              kcal: show(v.kcal, fields.kcal),
              protein: show(v.protein, fields.protein),
              carbs: show(v.carbs, fields.carbs),
              fat: show(v.fat, fields.fat),
              fiber: show(v.fiber, fields.fiber),
            });
          }}
        />
        <View style={styles.grid}>
          <View style={styles.cell}>
            <TextField label="Calories (kcal)" value={fields.kcal} onChangeText={set('kcal')} keyboardType="decimal-pad" placeholder="0" />
          </View>
          <View style={styles.cell}>
            <TextField label="Protein (g)" value={fields.protein} onChangeText={set('protein')} keyboardType="decimal-pad" placeholder="0" />
          </View>
        </View>
        <View style={styles.grid}>
          <View style={styles.cell}>
            <TextField label="Carbs (g)" value={fields.carbs} onChangeText={set('carbs')} keyboardType="decimal-pad" placeholder="0" />
          </View>
          <View style={styles.cell}>
            <TextField label="Fat (g)" value={fields.fat} onChangeText={set('fat')} keyboardType="decimal-pad" placeholder="0" />
          </View>
        </View>

        <Text style={styles.section}>Serving (optional)</Text>
        <Text style={styles.hint}>Lets you log “2 roti” instead of working out the grams.</Text>
        <View style={styles.grid}>
          <View style={styles.cell}>
            <TextField label="Called" value={fields.servingName} onChangeText={set('servingName')} placeholder="e.g. roti" />
          </View>
          <View style={styles.cell}>
            <TextField label="Weighs (g)" value={fields.servingGrams} onChangeText={set('servingGrams')} keyboardType="decimal-pad" placeholder="e.g. 40" />
          </View>
        </View>

        <Text style={styles.section}>Fibre and vitamins (optional)</Text>
        <Text style={styles.hint}>Used by the Food tab’s Nutrients view. Fibre is on most labels.</Text>
        <View style={styles.grid}>
          <View style={styles.cell}>
            <TextField label="Fibre per 100 g (g)" value={fields.fiber} onChangeText={set('fiber')} keyboardType="decimal-pad" placeholder="0" />
          </View>
          <View style={styles.cell} />
        </View>
        <Text style={styles.dim}>
          {knownCount > 0
            ? `${knownCount} of ${NUTRIENTS.length} vitamins and minerals known.`
            : 'No vitamins or minerals yet.'}
        </Text>
        <Button label="Fill vitamins from USDA" onPress={() => setUsdaOpen(true)} variant="secondary" disabled={!fields.name.trim()} />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button label="Save food" onPress={handleSave} loading={busy === 'save'} disabled={busy !== null} />
        {editingId ? (
          <Button label="Delete food" onPress={handleDelete} variant="danger" loading={busy === 'delete'} disabled={busy !== null} />
        ) : null}
      </ScrollView>

      <UsdaNutrientsSheet
        visible={usdaOpen}
        initialQuery={fields.name}
        onClose={() => setUsdaOpen(false)}
        onPick={(found) => {
          setNutrients(found);
          setFields({ ...fields, fiber: found.fiber_g !== undefined ? formatNumber(found.fiber_g) : fields.fiber });
          setUsdaOpen(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md, maxWidth: 640, width: '100%', alignSelf: 'center' },
  section: {
    color: colors.textDim,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: spacing.md,
  },
  hint: { color: colors.textDim, fontSize: 14, marginTop: -spacing.sm },
  dim: { color: colors.textDim, fontSize: 14 },
  grid: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1 },
  error: { color: colors.danger, fontSize: 15 },
  padded: { padding: spacing.xl },
});
