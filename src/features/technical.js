// Technical feature engineering. Every value at index i uses only bars[0..i],
// so a row can never see the future it is asked to predict.

export const FEATURE_NAMES = [
  'ret_1d',
  'ret_5d',
  'ret_20d',
  'sma20_dist',
  'sma50_dist',
  'sma20_sma50',
  'rsi14',
  'macd_hist',
  'atr_pct',
  'volume_z20',
  'stoch20',
  'gap_pct',
  'range_pct',
  'dist_60d_high',
];

const WARMUP = 60;

function sma(values, n) {
  const out = new Array(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

function ema(values, n) {
  const out = new Array(values.length).fill(NaN);
  let start = 0;
  while (start < values.length && !Number.isFinite(values[start])) start++;
  if (start + n > values.length) return out;
  let sum = 0;
  for (let i = start; i < start + n; i++) sum += values[i];
  let prev = sum / n;
  out[start + n - 1] = prev;
  const k = 2 / (n + 1);
  for (let i = start + n; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function rollingStd(values, n) {
  const out = new Array(values.length).fill(NaN);
  for (let i = n - 1; i < values.length; i++) {
    let sum = 0;
    for (let j = i - n + 1; j <= i; j++) sum += values[j];
    const mean = sum / n;
    let sq = 0;
    for (let j = i - n + 1; j <= i; j++) sq += (values[j] - mean) ** 2;
    out[i] = Math.sqrt(sq / n);
  }
  return out;
}

function rsiWilder(closes, n = 14) {
  const out = new Array(closes.length).fill(NaN);
  if (closes.length <= n) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / n;
  let avgLoss = loss / n;
  out[n] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (n - 1) + g) / n;
    avgLoss = (avgLoss * (n - 1) + l) / n;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function atrWilder(bars, n = 14) {
  const out = new Array(bars.length).fill(NaN);
  if (bars.length <= n) return out;
  const tr = new Array(bars.length).fill(NaN);
  for (let i = 0; i < bars.length; i++) {
    const prevClose = i === 0 ? bars[i].close : bars[i - 1].close;
    tr[i] = Math.max(
      bars[i].high - bars[i].low,
      Math.abs(bars[i].high - prevClose),
      Math.abs(bars[i].low - prevClose),
    );
  }
  let sum = 0;
  for (let i = 1; i <= n; i++) sum += tr[i];
  let prev = sum / n;
  out[n] = prev;
  for (let i = n + 1; i < bars.length; i++) {
    prev = (prev * (n - 1) + tr[i]) / n;
    out[i] = prev;
  }
  return out;
}

/**
 * Build one feature row per bar. Rows before WARMUP are dropped.
 * `y` is 1 when the NEXT session closed higher, else 0 (null for the newest bar).
 */
export function buildFeatureRows(bars) {
  const closes = bars.map((b) => b.close);
  const volumes = bars.map((b) => b.volume);
  const n = bars.length;

  const ret1 = closes.map((c, i) => (i === 0 ? NaN : Math.log(c / closes[i - 1])));
  const ret5 = closes.map((c, i) => (i < 5 ? NaN : Math.log(c / closes[i - 5])));
  const ret20 = closes.map((c, i) => (i < 20 ? NaN : Math.log(c / closes[i - 20])));

  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const volSma20 = sma(volumes, 20);
  const volStd20 = rollingStd(volumes, 20);
  const rsi = rsiWilder(closes, 14);
  const atr = atrWilder(bars, 14);

  const ema12 = ema(closes, 12);
  const ema26 = ema(closes, 26);
  const macd = closes.map((_, i) =>
    Number.isFinite(ema12[i]) && Number.isFinite(ema26[i]) ? ema12[i] - ema26[i] : NaN,
  );
  const signal = ema(macd, 9);

  const rows = [];
  for (let i = WARMUP; i < n; i++) {
    const c = closes[i];
    let lo20 = Infinity;
    let hi20 = -Infinity;
    for (let j = i - 19; j <= i; j++) {
      lo20 = Math.min(lo20, bars[j].low);
      hi20 = Math.max(hi20, bars[j].high);
    }
    let hi60 = -Infinity;
    for (let j = i - 59; j <= i; j++) hi60 = Math.max(hi60, bars[j].high);

    const x = [
      ret1[i],
      ret5[i],
      ret20[i],
      c / sma20[i] - 1,
      c / sma50[i] - 1,
      sma20[i] / sma50[i] - 1,
      (rsi[i] - 50) / 50,
      Number.isFinite(signal[i]) ? (macd[i] - signal[i]) / c : 0,
      atr[i] / c,
      volStd20[i] > 0 ? (volumes[i] - volSma20[i]) / volStd20[i] : 0,
      hi20 > lo20 ? (c - lo20) / (hi20 - lo20) - 0.5 : 0,
      bars[i].open / closes[i - 1] - 1,
      (bars[i].high - bars[i].low) / c,
      c / hi60 - 1,
    ];

    if (!x.every(Number.isFinite)) continue;

    const hasNext = i + 1 < n;
    rows.push({
      i,
      date: bars[i].date,
      x,
      y: hasNext ? (closes[i + 1] > c ? 1 : 0) : null,
      nextReturn: hasNext ? closes[i + 1] / c - 1 : null,
    });
  }
  return rows;
}

/** Human-readable snapshot of the latest bar, for display only. */
export function describeLatest(bars) {
  const closes = bars.map((b) => b.close);
  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const rsi = rsiWilder(closes, 14);
  const atr = atrWilder(bars, 14);
  const i = bars.length - 1;
  const c = closes[i];
  return {
    date: bars[i].date,
    close: c,
    sma20: sma20[i],
    sma50: sma50[i],
    rsi14: rsi[i],
    atrPct: atr[i] / c,
    trend: Number.isFinite(sma20[i]) && Number.isFinite(sma50[i])
      ? sma20[i] > sma50[i] ? 'up' : 'down'
      : 'unknown',
    change1dPct: i > 0 ? (c / closes[i - 1] - 1) * 100 : null,
    change5dPct: i >= 5 ? (c / closes[i - 5] - 1) * 100 : null,
    change20dPct: i >= 20 ? (c / closes[i - 20] - 1) * 100 : null,
  };
}
