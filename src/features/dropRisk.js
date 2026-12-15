// Empirické pravděpodobnosti pádu a růstu podle režimu volatility.
// Nic se neodhaduje "od oka": spočítá se četnost dalšího dne v historických
// dnech se stejnou volatilitou. Proto je výsledek obhajitelný a zdrojovatelný.

export function tailRisk(bars, { dropThreshold = 0.02, lookback = 750, regimes = 5 } = {}) {
  const closes = bars.map((b) => b.close);
  const rets = closes.map((c, i) => (i === 0 ? NaN : c / closes[i - 1] - 1));

  // Klouzavá 20denní směrodatná odchylka výnosů = režim volatility.
  const vol = new Array(closes.length).fill(NaN);
  for (let i = 21; i < closes.length; i++) {
    let sum = 0;
    let sq = 0;
    for (let j = i - 20; j < i; j++) {
      sum += rets[j];
      sq += rets[j] * rets[j];
    }
    const m = sum / 20;
    vol[i] = Math.sqrt(Math.max(0, sq / 20 - m * m));
  }

  const start = Math.max(22, closes.length - lookback);
  const sorted = vol.slice(start).filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length < 120) return null;

  const quantile = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const cuts = Array.from({ length: regimes - 1 }, (_, k) => quantile((k + 1) / regimes));
  const bucketOf = (v) => {
    let b = 0;
    while (b < cuts.length && v > cuts[b]) b++;
    return b;
  };

  const groups = Array.from({ length: regimes }, () => ({
    n: 0,
    down: 0,
    bigDrop: 0,
    bigRise: 0,
    sum: 0,
    sumSq: 0,
  }));

  for (let i = start; i < closes.length - 1; i++) {
    if (!Number.isFinite(vol[i])) continue;
    const next = rets[i + 1];
    if (!Number.isFinite(next)) continue;
    const g = groups[bucketOf(vol[i])];
    g.n++;
    g.sum += next;
    g.sumSq += next * next;
    if (next < 0) g.down++;
    if (next <= -dropThreshold) g.bigDrop++;
    if (next >= dropThreshold) g.bigRise++;
  }

  const currentVol = vol[closes.length - 1];
  if (!Number.isFinite(currentVol)) return null;

  const bucket = bucketOf(currentVol);
  const g = groups[bucket];
  if (g.n < 20) return null;

  const mean = g.sum / g.n;
  const sd = Math.sqrt(Math.max(0, g.sumSq / g.n - mean * mean));

  return {
    dropThreshold,
    regimeBucket: bucket + 1,
    regimes,
    sampleSize: g.n,
    probDown: g.down / g.n,
    probUp: 1 - g.down / g.n,
    probBigDrop: g.bigDrop / g.n,
    probBigRise: g.bigRise / g.n,
    expectedMove: sd,
    meanReturn: mean,
    currentVol,
    note:
      `Empirická četnost dalšího dne v ${g.n} historických seancích se stejnou volatilitou ` +
      `(pásmo ${bucket + 1} z ${regimes}). Nejde o předpověď, ale o historickou frekvenci.`,
  };
}
