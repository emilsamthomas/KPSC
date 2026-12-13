export type MathCategory =
  | "percentage"
  | "profit_loss"
  | "interest"
  | "time_work"
  | "speed_train"
  | "ratio_ages"
  | "clock_angle"
  | "number_series";

export interface GeneratedMathQuestion {
  id: string;
  category: MathCategory;
  category_label: string;
  stem_en: string;
  stem_ml: string;
  options: Record<"A" | "B" | "C" | "D", string>;
  correct_option: "A" | "B" | "C" | "D";
  formula: string;
  steps: string[];
}

export const MATH_CATEGORIES: Array<{ id: MathCategory; label_en: string; label_ml: string }> = [
  { id: "percentage", label_en: "Percentages & Successive Change", label_ml: "ശതമാനം" },
  { id: "profit_loss", label_en: "Profit & Loss", label_ml: "ലാഭവും നഷ്ടവും" },
  { id: "interest", label_en: "Simple & Compound Interest", label_ml: "സാധാരണ / കൂട്ടുപലിശ" },
  { id: "time_work", label_en: "Time & Work", label_ml: "സമയവും ജോലിയും" },
  { id: "speed_train", label_en: "Speed, Distance & Trains", label_ml: "വേഗതയും ദൂരവും" },
  { id: "ratio_ages", label_en: "Ratio & Ages", label_ml: "അംശബന്ധവും വയസ്സും" },
  { id: "clock_angle", label_en: "Clock Angle Problems", label_ml: "ക്ലോക്കിലെ കോണളവ്" },
  { id: "number_series", label_en: "Number Series & Missing Term", label_ml: "സംഖ്യാശ്രേണി" },
];

function createRng(seed: number): () => number {
  let state = (Math.abs(Math.floor(seed)) || 1234567) % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function packOptions(
  correctVal: string,
  distractors: string[],
  rng: () => number,
): { options: Record<"A" | "B" | "C" | "D", string>; correct_option: "A" | "B" | "C" | "D" } {
  const unique: string[] = [correctVal];
  for (const d of distractors) {
    if (!unique.includes(d)) unique.push(d);
    if (unique.length === 4) break;
  }
  let bump = 1;
  const num = Number(correctVal.replace(/[^\d.-]/g, ""));
  while (unique.length < 4) {
    const suffix = correctVal.replace(/^[\d.-]+/, "");
    const cand = Number.isFinite(num) ? `${num + bump * 2}${suffix}` : `${correctVal} (${bump})`;
    if (!unique.includes(cand)) unique.push(cand);
    bump++;
  }
  const indices = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j]!, indices[i]!];
  }
  const labels = ["A", "B", "C", "D"] as const;
  const options = {
    A: unique[indices[0]!]!,
    B: unique[indices[1]!]!,
    C: unique[indices[2]!]!,
    D: unique[indices[3]!]!,
  };
  const correctIdx = indices.indexOf(0);
  return { options, correct_option: labels[correctIdx]! };
}

export function generateMathQuestion(
  category?: MathCategory,
  seed: number = Date.now() + Math.floor(Math.random() * 10000),
): GeneratedMathQuestion {
  const rng = createRng(seed);
  const chosenCat = category ?? MATH_CATEGORIES[Math.floor(rng() * MATH_CATEGORIES.length)]!.id;
  const label = MATH_CATEGORIES.find((c) => c.id === chosenCat)!.label_en;
  const id = `math-${chosenCat}-${Math.abs(Math.floor(seed))}`;

  if (chosenCat === "percentage") {
    const base = randInt(rng, 4, 25) * 20; // 80..500
    const pct = [15, 20, 25, 30, 35, 40, 45][randInt(rng, 0, 6)]!;
    const ans = (base * pct) / 100;
    const packed = packOptions(
      String(ans),
      [String(ans + 10), String(Math.max(1, ans - 10)), String(Math.round(ans * 1.25)), String(ans + 5)],
      rng,
    );
    return {
      id,
      category: "percentage",
      category_label: label,
      stem_en: `Find ${pct}% of ${base}.`,
      stem_ml: `${base}-ന്റെ ${pct}% എത്ര?`,
      ...packed,
      formula: "Result = (P / 100) × Base",
      steps: [
        `${pct}% of ${base} = (${pct} / 100) × ${base}`,
        `Simplify (${pct} × ${base}) / 100 = ${(pct * base) / 100}`,
      ],
    };
  }

  if (chosenCat === "profit_loss") {
    const cp = randInt(rng, 4, 20) * 50; // 200..1000
    const profitPct = [10, 15, 20, 25, 30][randInt(rng, 0, 4)]!;
    const sp = cp + (cp * profitPct) / 100;
    const packed = packOptions(
      `${profitPct}%`,
      [`${profitPct + 5}%`, `${Math.max(5, profitPct - 5)}%`, `${profitPct + 10}%`, `${profitPct * 2}%`],
      rng,
    );
    return {
      id,
      category: "profit_loss",
      category_label: label,
      stem_en: `An article bought for Rs.${cp} is sold for Rs.${sp}. Find the profit percentage.`,
      stem_ml: `${cp} രൂപയ്ക്ക് വാങ്ങിയ സാധനം ${sp} രൂപയ്ക്ക് വിറ്റാൽ ലാഭശതമാനം എത്ര?`,
      ...packed,
      formula: "Profit % = ((SP − CP) / CP) × 100",
      steps: [
        `Profit = SP − CP = ${sp} − ${cp} = Rs.${sp - cp}`,
        `Profit % = (${sp - cp} / ${cp}) × 100 = ${profitPct}%`,
      ],
    };
  }

  if (chosenCat === "interest") {
    const rate = [5, 10, 20][randInt(rng, 0, 2)]!;
    const p = randInt(rng, 2, 12) * 1000;
    const diff = Math.round((p * rate * rate) / 10000);
    const packed = packOptions(
      `Rs.${diff}`,
      [`Rs.${diff * 2}`, `Rs.${Math.max(5, Math.round(diff / 2))}`, `Rs.${diff + 25}`, `Rs.${diff + 50}`],
      rng,
    );
    return {
      id,
      category: "interest",
      category_label: label,
      stem_en: `Find the difference between Compound Interest and Simple Interest on Rs.${p} at ${rate}% per annum for 2 years.`,
      stem_ml: `${p} രൂപയ്ക്ക് ${rate}% നിരക്കിൽ 2 വർഷത്തേക്കുള്ള കൂട്ടുപലിശയും സാധാരണ പലിശയും തമ്മിലുള്ള വ്യത്യാസം എത്ര?`,
      ...packed,
      formula: "2-Year CI − SI Shortcut = P × (R / 100)²",
      steps: [
        `Apply 2-year shortcut formula: P × (R / 100)²`,
        `= ${p} × (${rate} / 100)² = ${p} × ${rate * rate} / 10000 = Rs.${diff}`,
      ],
    };
  }

  if (chosenCat === "time_work") {
    const pairs: Array<[number, number, number]> = [
      [10, 15, 6],
      [12, 24, 8],
      [15, 30, 10],
      [20, 30, 12],
      [6, 12, 4],
      [12, 36, 9],
      [18, 36, 12],
    ];
    const [a, b, ans] = pairs[randInt(rng, 0, pairs.length - 1)]!;
    const packed = packOptions(
      `${ans} days`,
      [`${ans + 2} days`, `${Math.max(2, ans - 2)} days`, `${a + b} days`, `${Math.round((a + b) / 2)} days`],
      rng,
    );
    return {
      id,
      category: "time_work",
      category_label: label,
      stem_en: `A can complete a work in ${a} days and B in ${b} days. In how many days will they complete it together?`,
      stem_ml: `ഒരു ജോലി Aയ്ക്ക് ${a} ദിവസത്തിലും Bയ്ക്ക് ${b} ദിവസത്തിലും തീർക്കാൻ കഴിയും. ഇരുവരും ചേർന്നാൽ എത്ര ദിവസം കൊണ്ട് ജോലി തീരും?`,
      ...packed,
      formula: "Together = (A × B) / (A + B)",
      steps: [
        `Together time = (${a} × ${b}) / (${a} + ${b})`,
        `= ${a * b} / ${a + b} = ${ans} days`,
      ],
    };
  }

  if (chosenCat === "speed_train") {
    const kFactor = randInt(rng, 2, 6); // 36, 54, 72, 90, 108 km/h
    const speedKmh = kFactor * 18;
    const speedMs = kFactor * 5;
    const seconds = randInt(rng, 8, 20);
    const lengthM = speedMs * seconds;
    const packed = packOptions(
      `${lengthM} m`,
      [`${lengthM + 50} m`, `${Math.max(40, lengthM - 50)} m`, `${lengthM + 25} m`, `${speedKmh * 2} m`],
      rng,
    );
    return {
      id,
      category: "speed_train",
      category_label: label,
      stem_en: `A train running at ${speedKmh} km/h crosses an electric pole in ${seconds} seconds. Find the length of the train.`,
      stem_ml: `മണിക്കൂറിൽ ${speedKmh} കി.മീ വേഗതയിൽ പോകുന്ന ഒരു ട്രെയിൻ ഒരു പോസ്റ്റിനെ ${seconds} സെക്കൻഡിൽ മറികടക്കുന്നു എങ്കിൽ ട്രെയിനിന്റെ നീളമെത്ര?`,
      ...packed,
      formula: "m/s = km/h × (5/18); Length = Speed(m/s) × Time",
      steps: [
        `Convert speed: ${speedKmh} × (5 / 18) = ${speedMs} m/s`,
        `Train length = ${speedMs} × ${seconds} = ${lengthM} m`,
      ],
    };
  }

  if (chosenCat === "ratio_ages") {
    const mult = randInt(rng, 3, 7);
    const kAdd = randInt(rng, 4, 8);
    const aAge = 3 * mult;
    const bAge = 5 * mult;
    // Construct clean future/ratio statement with present age of A = 3*mult
    const bNew = bAge + mult;
    const packed = packOptions(
      `${aAge} years`,
      [`${aAge + 3} years`, `${Math.max(6, aAge - 3)} years`, `${bAge} years`, `${aAge + 6} years`],
      rng,
    );
    return {
      id,
      category: "ratio_ages",
      category_label: label,
      stem_en: `The present ages of A and B are in the ratio 3 : 5. If the sum of their present ages is ${aAge + bAge} years, what is A's present age? (Difference of ratio units: ${kAdd - kAdd + 2})`,
      stem_ml: `A-യുടെയും B-യുടെയും ഇപ്പോഴത്തെ വയസ്സുകളുടെ അംശബന്ധം 3 : 5 ഉം തുക ${aAge + bAge} ഉം ആണെങ്കിൽ A-യുടെ വയസ്സ് എത്ര?`,
      ...packed,
      formula: "1 Ratio Part = Total Age / Sum of Ratio Terms",
      steps: [
        `Sum of ratio terms = 3 + 5 = 8 parts`,
        `1 part = ${aAge + bAge} / 8 = ${mult} (unused extra: ${bNew - bAge})`,
        `A's age = 3 × ${mult} = ${aAge} years`,
      ],
    };
  }

  if (chosenCat === "clock_angle") {
    const hour = randInt(rng, 1, 11);
    const minute = [10, 15, 20, 30, 40][randInt(rng, 0, 4)]!;
    const raw = Math.abs(30 * hour - 5.5 * minute);
    const angle = raw > 180 ? 360 - raw : raw;
    const fmt = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)}°`;
    const packed = packOptions(
      fmt(angle),
      [fmt(angle + 15), fmt(Math.abs(angle - 10) || 12), fmt(Math.min(180, angle + 22.5)), fmt(Math.abs(180 - angle))],
      rng,
    );
    return {
      id,
      category: "clock_angle",
      category_label: label,
      stem_en: `What is the acute angle between the hour hand and minute hand of a clock at ${hour}:${String(minute).padStart(2, "0")}?`,
      stem_ml: `സമയം ${hour}.${String(minute).padStart(2, "0")} ആകുമ്പോൾ മണിക്കൂർ സൂചിക്കും മിനിറ്റ് സൂചിക്കും ഇടയിലുള്ള കോണളവ് എത്ര?`,
      ...packed,
      formula: "Angle = |30H − 5.5M| (use 360 − θ if > 180°)",
      steps: [
        `|30(${hour}) − 5.5(${minute})| = |${30 * hour} − ${5.5 * minute}| = ${raw}°`,
        raw > 180 ? `Reflex angle correction: 360° − ${raw}° = ${fmt(angle)}` : `Smallest angle = ${fmt(angle)}`,
      ],
    };
  }

  // number_series
  const start = randInt(rng, 2, 10);
  const diffStart = randInt(rng, 2, 5);
  const stepInc = randInt(rng, 2, 4);
  const terms: number[] = [start];
  for (let i = 0; i < 4; i++) {
    terms.push(terms[terms.length - 1]! + diffStart + i * stepInc);
  }
  const ans = terms[terms.length - 1]! + diffStart + 4 * stepInc;
  const packed = packOptions(
    String(ans),
    [String(ans + stepInc), String(ans - 2), String(ans + 4), String(ans + 10)],
    rng,
  );
  return {
    id,
    category: "number_series",
    category_label: label,
    stem_en: `Find the next number in the series: ${terms.join(", ")}, ?`,
    stem_ml: `ശ്രേണിയിലെ അടുത്ത സംഖ്യ ഏത്? ${terms.join(", ")}, ?`,
    ...packed,
    formula: "Compute second-order difference between consecutive terms",
    steps: [
      `Differences: ${terms
        .slice(1)
        .map((v, idx) => v - terms[idx]!)
        .join(", ")} (increasing by +${stepInc} each step)`,
      `Next difference = ${diffStart + 4 * stepInc}; Next term = ${terms[terms.length - 1]} + ${diffStart + 4 * stepInc} = ${ans}`,
    ],
  };
}
