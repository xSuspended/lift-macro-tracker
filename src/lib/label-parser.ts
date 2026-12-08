// Turns the text read from a photo of a nutrition label into numbers per 100 g.
// Text read from photos is messy: "kcal" comes back as "keal", decimal points
// go missing ("0.30" -> "030"), and comparison tables share lines with the
// nutrition table. So every value found is shown to you to check before saving.

export type LabelValues = {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
};

export type LabelResult = {
  values: LabelValues;
  /** Things worth double-checking, in plain words. */
  warnings: string[];
};

const KJ_PER_KCAL = 4.184;

// A number, allowing a comma as the decimal point. "|", ":" and "-" between the
// label and the number are skipped.
const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const GAP = String.raw`[\s|:=\-–—]*`;

const toNumber = (s: string) => Number(s.replace(',', '.'));

/**
 * Grams per 100 g can't be over 100. A reading like "395" for sugars is almost
 * always 3.95 with the point lost, so put it back after the first digit.
 */
function fixLostDecimal(n: number, raw: string) {
  if (n <= 100 || /[.,]/.test(raw)) return n;
  return Number(`${raw[0]}.${raw.slice(1)}`);
}

/** The first number right after any of these label patterns, trying them in order. */
function valueAfter(lines: string[], patterns: RegExp[], skip?: RegExp) {
  for (const pattern of patterns) {
    for (const line of lines) {
      if (skip && skip.test(line)) continue;
      const m = line.match(new RegExp(pattern.source + GAP + NUMBER, 'i'));
      if (m) return { value: toNumber(m[1]), raw: m[1] };
    }
  }
  return null;
}

function energy(lines: string[]) {
  const text = lines.join('\n');
  // kcal, as OCR tends to read it: kcal, keal, kca1, kcai, Cal.
  const kcal = text.match(new RegExp(NUMBER + String.raw`\s*k\s*[ce]\s*a\s*[l1i]`, 'i'));
  if (kcal) return toNumber(kcal[1]);
  const kj = text.match(new RegExp(NUMBER + String.raw`\s*k\s*j`, 'i'));
  if (kj) return Math.round((toNumber(kj[1]) / KJ_PER_KCAL) * 10) / 10;
  const labelled = valueAfter(lines, [/\b(?:energy|calories)\b/]);
  return labelled ? labelled.value : null;
}

/** Labels and values read as two separate columns: pair them up in order. */
function columnValues(lines: string[]) {
  // Energy written with its unit ("364 kcal") isn't a bare number in the value
  // column, so it mustn't take a place in the pairing.
  const energyHasUnit = /k\s*[ce]\s*a\s*[l1i]|k\s*j/i.test(lines.join(' '));
  const labels: (keyof LabelValues | null)[] = [];
  const numbers: string[] = [];
  for (const line of lines) {
    const t = line.trim().toLowerCase();
    if (/^\d+(?:[.,]\d+)?\s*g?$/.test(t)) numbers.push(t.replace(/\s*g$/, ''));
    else if (/^(?:energy|calories)/.test(t)) {
      if (!energyHasUnit) labels.push('kcal');
    }
    else if (/^protein/.test(t)) labels.push('protein');
    else if (/^(?:total\s+)?carbo/.test(t) || /^carbs?$/.test(t)) labels.push('carbs');
    else if (/^(?:total\s+)?fat/.test(t)) labels.push('fat');
    else if (/^(?:total\s+)?(?:dietary\s+)?fib(?:re|er)/.test(t)) labels.push('fiber');
    else if (/^(?:saturated|sugars?|salt|sodium|crude|ash|trans)/.test(t)) labels.push(null);
  }
  const out: Partial<LabelValues> = {};
  labels.forEach((key, i) => {
    if (key && numbers[i] !== undefined && out[key] === undefined) out[key] = fixLostDecimal(toNumber(numbers[i]), numbers[i]);
  });
  return out;
}

export function parseLabel(text: string | string[]): LabelResult {
  const lines = (Array.isArray(text) ? text.join('\n') : text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const warnings: string[] = [];

  const grams = (patterns: RegExp[], skip?: RegExp) => {
    const found = valueAfter(lines, patterns, skip);
    return found ? fixLostDecimal(found.value, found.raw) : null;
  };

  const values: LabelValues = {
    kcal: energy(lines),
    // Prefer the label at the start of a line: "Protein 36.8" over "… Protein 10-12".
    protein: grams([/^protein/, /\bprotein/]),
    carbs: grams([/^(?:total\s+)?carbo\w*/, /\bcarbo\w*/, /\bcarbs\b/]),
    fat: grams([/^total\s+fat/, /\btotal\s+fat/, /^fat\b/], /saturated|trans/i),
    fiber: grams([/total\s+dietary\s+fib\w*/, /dietary\s+fib\w*/, /\bfib(?:re|er)\b/], /crude/i),
  };

  // Labels and values read as separate columns: fill the gaps from that.
  const columns = columnValues(lines);
  for (const key of Object.keys(values) as (keyof LabelValues)[]) {
    if (values[key] === null && columns[key] !== undefined) values[key] = columns[key]!;
  }

  const text100 = lines.join(' ').toLowerCase();
  if (!/100\s*(?:g|ml)/.test(text100) && /serving/.test(text100)) {
    warnings.push('This label may only show amounts per serving. The app needs them per 100 g.');
  }

  const { kcal, protein, carbs, fat } = values;
  if (kcal !== null && protein !== null && carbs !== null && fat !== null) {
    const fromMacros = protein * 4 + carbs * 4 + fat * 9;
    if (Math.abs(fromMacros - kcal) > Math.max(25, kcal * 0.15)) {
      warnings.push(
        `Protein, carbs and fat add up to about ${Math.round(fromMacros)} kcal, not ${Math.round(kcal)}. One of them may have been misread.`,
      );
    }
  }

  const missing = (Object.keys(values) as (keyof LabelValues)[]).filter((k) => values[k] === null);
  if (missing.length) {
    const names: Record<keyof LabelValues, string> = { kcal: 'calories', protein: 'protein', carbs: 'carbs', fat: 'fat', fiber: 'fibre' };
    warnings.push(`Couldn’t read ${missing.map((k) => names[k]).join(', ')}. Type ${missing.length === 1 ? 'it' : 'them'} in.`);
  }

  return { values, warnings };
}
