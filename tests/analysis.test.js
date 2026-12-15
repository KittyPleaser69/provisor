import { test } from 'node:test';
import assert from 'node:assert/strict';

import { tailRisk } from '../src/features/dropRisk.js';
import { buildRecommendations } from '../src/analysis/recommend.js';
import { buffettProfile } from '../src/analysis/buffett.js';
import { buildReasons } from '../src/analysis/reasons.js';
import { pct, signedPct, num, money } from '../src/analysis/czech.js';
import { buildBriefing } from '../src/analysis/briefing.js';
import { FEATURE_NAMES } from '../src/features/technical.js';

function bars(n = 800, seed = 1, drift = 0) {
  const out = [];
  let price = 100;
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const shock = (x / 2147483648 - 0.5) * 0.03;
    price *= 1 + drift + shock;
    out.push({
      t: 1_600_000_000 + i * 86400,
      date: new Date((1_600_000_000 + i * 86400) * 1000).toISOString().slice(0, 10),
      open: price * 0.999,
      high: price * 1.01,
      low: price * 0.99,
      close: price,
      adjClose: price,
      volume: 1_000_000,
    });
  }
  return out;
}

test('czech formatting uses comma decimals and space before %', () => {
  assert.equal(pct(0.1234), '12,3 %');
  assert.equal(signedPct(0.05), '+5,0 %');
  assert.equal(signedPct(-0.05), '-5,0 %');
  assert.equal(num(1234.567), '1234,6');
  assert.equal(pct(null), '–');
  assert.equal(money(1.5e9), '1,50 mld.');
});

test('tailRisk returns coherent probabilities', () => {
  const t = tailRisk(bars(900), { dropThreshold: 0.02, lookback: 750, regimes: 5 });
  assert.ok(t);
  assert.ok(t.probDown >= 0 && t.probDown <= 1);
  assert.ok(t.probBigDrop >= 0 && t.probBigDrop <= 1);
  assert.ok(t.probBigRise >= 0 && t.probBigRise <= 1);
  assert.match(t.note, /historick/);
  assert.ok(t.sampleSize >= 20);
});

function makeResult(symbol, probability, { edge = 0.01, news = 0.2, quality = 70, type = 'stock' } = {}) {
  return {
    symbol,
    type,
    name: `${symbol} Inc.`,
    sector: 'Technologie',
    price: 100,
    currency: 'USD',
    asOf: '2026-12-15',
    stale: false,
    prediction: { direction: probability >= 0.5 ? 'up' : 'down', probability, confidence: Math.abs(probability - 0.5) * 2 },
    backtest: { metrics: { edgeVsMajority: edge, accuracy: 0.52 }, from: '2024-01-01', to: '2026-12-01', n: 500 },
    news: { score: news, label: news > 0.1 ? 'positive' : news < -0.1 ? 'negative' : 'neutral' },
    buffett: { score: quality, rating: 'Solidní kvalita', available: true, kind: type === 'fund' ? 'fund' : 'stock', items: [] },
    tail: { probBigDrop: 0.08, probBigRise: 0.09, dropThreshold: 0.02, sampleSize: 150 },
    reasons: { pro: ['důvod pro'], proti: ['důvod proti'], rizika: ['riziko'] },
    sources: [],
  };
}

test('recommendations separate long and short by threshold', () => {
  const results = [
    makeResult('AAA', 0.72),
    makeResult('BBB', 0.66),
    makeResult('CCC', 0.4),
    makeResult('DDD', 0.28),
    makeResult('EEE', 0.52),
  ];
  const rec = buildRecommendations(results, { minProbability: 0.55, maxPerSide: 10 });
  assert.deepEqual(rec.buy.map((c) => c.symbol).sort(), ['AAA', 'BBB']);
  assert.deepEqual(rec.short.map((c) => c.symbol).sort(), ['CCC', 'DDD']);
  assert.ok(rec.buy.every((c) => c.probability >= 0.55));
  assert.ok(rec.short.every((c) => c.probability >= 0.55));
  assert.ok(rec.buy.every((c) => c.why.length > 0));
  assert.ok(rec.buy.every((c) => ['A', 'B', 'C'].includes(c.tier)));
  assert.ok(rec.buy[0].score >= rec.buy[1].score, 'seřazeno podle skóre');
});

test('recommendations warn when validated edge is negative', () => {
  const rec = buildRecommendations([makeResult('AAA', 0.7, { edge: -0.05 })], { minProbability: 0.55 });
  assert.match(rec.warning, /převaha/i);
});

test('buffett stock profile scores thresholds', () => {
  const fundamentals = {
    available: true,
    returnOnEquity: 0.25,
    profitMargins: 0.2,
    grossMargins: 0.5,
    debtToEquity: 0.2,
    earningsGrowth: 0.1,
    revenueGrowth: 0.08,
    freeCashflow: 5e9,
    trailingPE: 18,
    priceToBook: 3,
    beta: 0.9,
    dividendYield: 0.02,
    sector: 'Technology',
    industry: 'Software',
    marketCap: 1e12,
    source: 'https://example.com',
  };
  const p = buffettProfile({ type: 'stock', fundamentals, bars: bars(1300, 7, 0.0004) });
  assert.ok(p.score >= 90, `očekáváno vysoké skóre, dostali ${p.score}`);
  // Skóre musí odpovídat vlastnímu kontrolnímu seznamu.
  const applicable = p.items.filter((i) => i.pass !== null);
  const expected = Math.round(
    (100 * applicable.filter((i) => i.pass).reduce((a, i) => a + i.weight, 0)) /
      applicable.reduce((a, i) => a + i.weight, 0),
  );
  assert.equal(p.score, expected);
  assert.match(p.rating, /Výjimečná/);
  assert.equal(p.items.length, 12);
  assert.ok(p.items.every((i) => typeof i.pass === 'boolean'));

  const weak = { ...fundamentals, returnOnEquity: 0.02, trailingPE: 90, priceToBook: 20, debtToEquity: 3 };
  const p2 = buffettProfile({ type: 'stock', fundamentals: weak, bars: bars(1300) });
  assert.ok(p2.score < 70);
  assert.ok(p2.items.some((i) => i.pass === false));
});

test('buffett fund profile uses fund rating and no stock checklist', () => {
  const p = buffettProfile({ type: 'fund', fundamentals: null, bars: bars(1300) });
  assert.equal(p.kind, 'fund');
  assert.match(p.rating, /fond/i);
  assert.ok(p.items.every((i) => !/ROE|marže/i.test(i.label)));
});

test('reasons reference model contributions and stay Czech', () => {
  const x = new Array(FEATURE_NAMES.length).fill(0);
  x[FEATURE_NAMES.indexOf('ret_1d')] = 0.03;
  x[FEATURE_NAMES.indexOf('ret_20d')] = 0.08;
  x[FEATURE_NAMES.indexOf('rsi14')] = 0.5; // RSI 75
  const contributions = [
    { feature: 'ret_1d', logOdds: 0.4 },
    { feature: 'ret_20d', logOdds: 0.3 },
  ];
  const r = buildReasons({ x, contributions, snapshot: { rsi14: 70 }, news: { score: 0.3, items: 5 }, tail: null });
  assert.ok(r.pro.length > 0);
  assert.ok(r.pro.some((s) => s.includes('příspěvek')));
  assert.ok(r.proti.some((s) => s.includes('RSI14')));
});

test('briefing builds Czech lines from a scan', () => {
  const results = [makeResult('AAA', 0.7), makeResult('BBB', 0.3), makeResult('CCC', 0.5)];
  results.forEach((r) => (r.snapshot = { change1dPct: r.symbol === 'AAA' ? 1.2 : -0.4 }));
  const summary = { bullish: 2, bearish: 1, averageConfidence: 0.2 };
  const b = buildBriefing({ results, summary, generatedAt: new Date().toISOString(), benchmarkSymbol: 'AAA' });
  assert.equal(b.title, 'Denní zpravodaj');
  assert.ok(b.lines.length >= 3);
  assert.match(b.lines[0].text, /Trh:/);
  assert.ok(b.watch.length > 0);
});
