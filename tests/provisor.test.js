import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildFeatureRows, FEATURE_NAMES, describeLatest } from '../src/features/technical.js';
import { scoreText, aggregateSentiment } from '../src/features/sentiment.js';
import { fitLogistic, predictOne, sigmoid } from '../src/model/logreg.js';
import { walkForward } from '../src/model/backtest.js';

function syntheticBars(n = 300) {
  const bars = [];
  let price = 100;
  for (let i = 0; i < n; i++) {
    price *= 1 + Math.sin(i / 7) * 0.01 + (i % 5 === 0 ? 0.004 : -0.001);
    const open = price * 0.999;
    const close = price;
    bars.push({
      t: 1600000000 + i * 86400,
      date: new Date((1600000000 + i * 86400) * 1000).toISOString().slice(0, 10),
      open,
      high: Math.max(open, close) * 1.005,
      low: Math.min(open, close) * 0.995,
      close,
      adjClose: close,
      volume: 1_000_000 + ((i * 7919) % 500_000),
    });
  }
  return bars;
}

test('feature rows align labels with the following session', () => {
  const bars = syntheticBars();
  const rows = buildFeatureRows(bars);
  assert.ok(rows.length > 100);
  for (const r of rows) {
    if (r.y === null) continue;
    const expected = bars[r.i + 1].close > bars[r.i].close ? 1 : 0;
    assert.equal(r.y, expected);
    assert.equal(r.nextReturn > 0 ? 1 : 0, r.y);
  }
});

test('features never change when the future is removed', () => {
  const bars = syntheticBars();
  const cut = 200;
  const full = buildFeatureRows(bars).find((r) => r.i === cut);
  const truncated = buildFeatureRows(bars.slice(0, cut + 1)).find((r) => r.i === cut);
  assert.ok(full && truncated);
  full.x.forEach((v, j) => assert.ok(Math.abs(v - truncated.x[j]) < 1e-12, `feature ${FEATURE_NAMES[j]} leaked`));
});

test('every feature row has the expected width and finite values', () => {
  const rows = buildFeatureRows(syntheticBars());
  for (const r of rows) {
    assert.equal(r.x.length, FEATURE_NAMES.length);
    assert.ok(r.x.every(Number.isFinite));
  }
});

test('describeLatest returns sane snapshot', () => {
  const bars = syntheticBars();
  const d = describeLatest(bars);
  assert.ok(Number.isFinite(d.close));
  assert.ok(d.rsi14 >= 0 && d.rsi14 <= 100);
  assert.ok(['up', 'down', 'unknown'].includes(d.trend));
});

test('sentiment recognises positive and negative finance language', () => {
  assert.ok(scoreText('Company beats estimates and raises guidance').score > 0.3);
  assert.ok(scoreText('Shares plunge after profit warning and downgrade').score < -0.3);
  assert.ok(Math.abs(scoreText('The company held its annual meeting').score) < 0.2);
});

test('sentiment handles negation', () => {
  const plain = scoreText('Profit rises sharply').score;
  const negated = scoreText('Profit does not rise').score;
  assert.ok(plain > 0);
  assert.ok(negated < plain);
});

test('sentiment aggregation is recency weighted and bounded', () => {
  const now = Date.parse('2026-12-15T12:00:00Z');
  const items = [
    { title: 'Stock surges on record profit', summary: 'beats estimates', publishedAt: '2026-12-15T11:00:00Z', link: 'a' },
    { title: 'Analysts warn of weak demand', summary: '', publishedAt: '2026-12-01T11:00:00Z', link: 'b' },
  ];
  const s = aggregateSentiment(items, { halfLifeDays: 2, now });
  assert.ok(s.score >= -1 && s.score <= 1);
  assert.equal(s.items, 2);
  assert.ok(s.score > 0, 'recent positive item should dominate an old negative one');
  assert.equal(s.drivers.length, 2);
});

test('logistic regression learns a separable pattern', () => {
  const rows = [];
  for (let i = 0; i < 200; i++) {
    const a = (i % 20) / 20;
    const b = ((i * 7) % 13) / 13;
    rows.push({ x: [a, b], y: a > 0.5 ? 1 : 0 });
  }
  const model = fitLogistic(rows, { l2: 0.01, learningRate: 0.2, iterations: 600 });
  assert.ok(predictOne(model, [0.95, 0.4]) > 0.75);
  assert.ok(predictOne(model, [0.05, 0.4]) < 0.25);
});

test('sigmoid is numerically stable at extremes', () => {
  assert.equal(sigmoid(1000), 1);
  assert.equal(sigmoid(-1000), 0);
  assert.ok(Math.abs(sigmoid(0) - 0.5) < 1e-12);
});

test('walk-forward trains only on the past', () => {
  const bars = syntheticBars(400);
  const rows = buildFeatureRows(bars).filter((r) => r.y !== null);
  const opts = {
    trainWindow: 120, minTrainRows: 80, l2: 0.02, learningRate: 0.15,
    iterations: 300, decisionThreshold: 0.5, transactionCostBps: 2,
    featureNames: FEATURE_NAMES, momentumFeatureIndex: FEATURE_NAMES.indexOf('ret_5d'),
  };
  const a = walkForward(rows, opts);
  // Mutating the future must not change predictions made before it.
  const rows2 = rows.map((r, i) => (i > rows.length - 30 ? { ...r, y: 1 - r.y, x: r.x.map((v) => v * 3) } : r));
  const b = walkForward(rows2, opts);
  assert.equal(a.equityCurve[0].value, b.equityCurve[0].value);
  assert.ok(a.metrics.accuracy >= 0 && a.metrics.accuracy <= 1);
});

test('walk-forward refuses insufficient history', () => {
  const rows = buildFeatureRows(syntheticBars(90)).filter((r) => r.y !== null).slice(0, 10);
  assert.throws(() => walkForward(rows, { minTrainRows: 120 }), /Not enough labelled rows/);
});
