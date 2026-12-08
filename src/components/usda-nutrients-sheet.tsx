import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Sheet } from '@/components/sheet';
import { TextField } from '@/components/text-field';
import { searchFoodsOnline, type FoodCandidate } from '@/lib/food-search';
import { errorMessage, formatNumber } from '@/lib/format';
import { NUTRIENTS, type NutrientValues } from '@/lib/nutrients';
import { colors, radius, spacing, TAP_TARGET } from '@/lib/theme';

type Props = {
  visible: boolean;
  /** Searched for straight away; can be changed in the sheet. */
  initialQuery: string;
  onPick: (nutrients: NutrientValues) => void;
  onClose: () => void;
};

/**
 * Find the same food in USDA FoodData Central and copy its fibre, vitamins and
 * minerals. Calories and macros stay as they are.
 */
export function UsdaNutrientsSheet({ visible, initialQuery, onPick, onClose }: Props) {
  return (
    <Sheet visible={visible} title="Vitamins from USDA" onClose={onClose}>
      {visible ? <Search initialQuery={initialQuery} onPick={onPick} /> : null}
    </Sheet>
  );
}

function Search({ initialQuery, onPick }: Pick<Props, 'initialQuery' | 'onPick'>) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<FoodCandidate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (text: string) => {
    if (text.trim().length < 2) return;
    setError(null);
    setBusy(true);
    try {
      const { results: found, errors } = await searchFoodsOnline(text.trim());
      const usda = found.filter((f) => f.source === 'usda');
      setResults(usda);
      if (usda.length === 0 && errors.length) setError(errors[0]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, []);

  // Search once when the sheet opens.
  useEffect(() => {
    run(initialQuery);
  }, [run, initialQuery]);

  const withNutrients = results?.filter((r) => r.nutrients && Object.keys(r.nutrients).length > 0) ?? [];

  return (
    <View style={styles.gap}>
      <Text style={styles.dim}>Pick the closest match. Only its fibre, vitamins and minerals are copied.</Text>
      <TextField label="Search USDA" value={query} onChangeText={setQuery} placeholder="e.g. peas raw" />
      <Button label="Search" onPress={() => run(query)} variant="secondary" loading={busy} />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {busy && !results ? <ActivityIndicator color={colors.accent} /> : null}

      {results && results.length > 0 && withNutrients.length === 0 ? (
        <Text style={styles.error}>
          USDA results came back without vitamins. The food-search function in Supabase needs redeploying with the
          latest code.
        </Text>
      ) : null}
      {results && results.length === 0 && !error ? <Text style={styles.dim}>No USDA matches. Try a simpler name, like “peas raw”.</Text> : null}

      {withNutrients.map((r) => {
        const known = NUTRIENTS.filter((n) => r.nutrients?.[n.key] !== undefined).length;
        return (
          <Pressable
            key={r.source_ref}
            onPress={() => r.nutrients && onPick(r.nutrients)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text style={styles.name}>{r.name}</Text>
            <Text style={styles.meta}>
              {r.brand ? `${r.brand} · ` : ''}
              {formatNumber(r.kcal_per_100g)} kcal per 100 g · fibre {formatNumber(r.nutrients?.fiber_g ?? 0)} g · {known} of{' '}
              {NUTRIENTS.length} nutrients
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.md, paddingBottom: spacing.md },
  dim: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  row: {
    minHeight: TAP_TARGET,
    justifyContent: 'center',
    gap: 2,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
  },
  pressed: { backgroundColor: colors.cardPressed },
  name: { color: colors.text, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.textDim, fontSize: 13 },
});
