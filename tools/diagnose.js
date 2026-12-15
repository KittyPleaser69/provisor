// Sanity checks for the feature/label pipeline. Run: node tools/diagnose.js [SYMBOL]
// Verifies label alignment, per-feature signal, and that there is no look-ahead leak.

import { getChart } from '../src/data/yahoo.js';
import { buildFeatureRows, FEATURE_NAMES } from '../src/features/technical.js';
import { walkForward } from '../src/model/backtest.js';
import { fitLogistic, predictOne } from '../src/model/logreg.js';

const symbol = process.argv[2] || 'AAPL';

function corr(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return num / Math.sqrt(dx * dy);
}

function shuffle(a) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

const chart = await getChart(symbol, { range: '3y' });
const closes = chart.bars.map((b) => b.close);
const rows = buildFeatureRows(chart.bars);

console.log(`\n${symbol}: ${chart.bars.length} bars -> ${rows.length} feature rows\n`);

// 1. Label alignment: y must equal "next close higher", and match nextReturn sign.
let misaligned = 0;
let checked = 0;
for (const r of rows) {
  if (r.y === null) continue;
  const expected = closes[r.i + 1] > closes[r.i] ? 1 : 0;
  if (r.y !== expected) misaligned++;
  if ((r.nextReturn > 0 ? 1 : 0) !== r.y) misaligned++;
  checked++;
}
console.log(`label alignment: ${checked - misaligned}/${checked} rows correct ${misaligned ? '<< FAIL' : '(ok)'}`);

// 2. No look-ahead: features at row i must be identical when the future is truncated.
const full = rows.find((r) => r.i === 200);
const truncated = buildFeatureRows(chart.bars.slice(0, 201)).find((r) => r.i === 200);
const identical = full && truncated && full.x.every((v, j) => Math.abs(v - truncated.x[j]) < 1e-12);
console.log(`no look-ahead: row 200 features ${identical ? 'identical with future removed (ok)' : 'CHANGED << FAIL'}`);

// 3. Per-feature correlation with the next-day label.
const labelled = rows.filter((r) => r.y !== null);
const ys = labelled.map((r) => r.y);
console.log('\nfeature -> next-day-up correlation:');
FEATURE_NAMES.forEach((name, j) => {
  const c = corr(labelled.map((r) => r.x[j]), ys);
  const flag = Math.abs(c) > 0.08 ? ' *' : '';
  console.log(`  ${name.padEnd(16)} ${c >= 0 ? '+' : ''}${c.toFixed(4)}${flag}`);
});

// 4. Leak test: shuffle labels inside each training window; accuracy must collapse to ~50%.
const leaked = walkForward(labelled, {
  trainWindow: 260, minTrainRows: 120, l2: 0.02, learningRate: 0.15, iterations: 900,
  decisionThreshold: 0.5, transactionCostBps: 2, featureNames: FEATURE_NAMES,
  momentumFeatureIndex: FEATURE_NAMES.indexOf('ret_5d'),
});
console.log(`\nreal walk-forward accuracy: ${(leaked.metrics.accuracy * 100).toFixed(1)}% (base ${(leaked.metrics.baseRate * 100).toFixed(1)}%)`);

// Shuffled-label control
let accSum = 0, runs = 5;
for (let k = 0; k < runs; k++) {
  const shuffled = labelled.map((r) => ({ ...r, y: r.y }));
  const perm = shuffle(labelled.map((r) => r.y));
  shuffled.forEach((r, i) => (r.y = perm[i]));
  const r = walkForward(shuffled, {
    trainWindow: 260, minTrainRows: 120, l2: 0.02, learningRate: 0.15, iterations: 900,
    decisionThreshold: 0.5, transactionCostBps: 2, featureNames: FEATURE_NAMES,
    momentumFeatureIndex: FEATURE_NAMES.indexOf('ret_5d'),
  });
  accSum += r.metrics.accuracy;
}
console.log(`shuffled-label control: ${((accSum / runs) * 100).toFixed(1)}% (should be ~50%)\n`);
