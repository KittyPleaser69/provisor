// Walk-forward validation. For every test day the model is retrained using
// only rows that came strictly before it — the same discipline a live system has.

import { fitLogistic, predictOne } from './logreg.js';

function mean(a) {
  return a.reduce((s, v) => s + v, 0) / a.length;
}

/** Probability that a random up-day is ranked above a random down-day. */
function auc(pairs) {
  const pos = pairs.filter((a) => a.y === 1).map((a) => a.p);
  const neg = pairs.filter((a) => a.y === 0).map((a) => a.p);
  if (!pos.length || !neg.length) return null;
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p > n ? 1 : p === n ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

function maxDrawdown(equity) {
  let peak = equity[0];
  let worst = 0;
  for (const v of equity) {
    if (v > peak) peak = v;
    const dd = v / peak - 1;
    if (dd < worst) worst = dd;
  }
  return worst;
}

export function walkForward(rows, opts = {}) {
  const {
    trainWindow = 260,
    minTrainRows = 120,
    l2 = 0.02,
    learningRate = 0.15,
    iterations = 900,
    retrainEvery = 5,
    decisionThreshold = 0.5,
    transactionCostBps = 2,
    featureNames = null,
    momentumFeatureIndex = 1,
  } = opts;

  if (rows.length < minTrainRows + 20) {
    throw new Error(`Not enough labelled rows for walk-forward (${rows.length}, need ${minTrainRows + 20})`);
  }

  const preds = [];
  let model = null;
  for (let i = minTrainRows; i < rows.length; i++) {
    // Model se přeučí každých `retrainEvery` dní z dat, která jsou striktně
    // před testovaným dnem. Mezi přeučeními se použije poslední známý model –
    // jde jen o úsporu výpočtu, ne o náhled do budoucnosti.
    if (!model || (i - minTrainRows) % retrainEvery === 0) {
      const start = Math.max(0, i - trainWindow);
      model = fitLogistic(rows.slice(start, i), { l2, learningRate, iterations, featureNames });
    }
    preds.push({
      date: rows[i].date,
      p: predictOne(model, rows[i].x),
      y: rows[i].y,
      nextReturn: rows[i].nextReturn,
      momentum: rows[i].x[momentumFeatureIndex] > 0 ? 1 : 0,
    });
  }

  const n = preds.length;
  const yTrue = preds.map((p) => p.y);
  const baseRate = mean(yTrue);
  const majority = Math.max(baseRate, 1 - baseRate);

  const correct = preds.filter((p) => (p.p >= decisionThreshold ? 1 : 0) === p.y).length;
  const accuracy = correct / n;

  const brier = mean(preds.map((p) => (p.p - p.y) ** 2));
  const logLoss = mean(preds.map((p) => {
    const q = Math.min(Math.max(p.p, 1e-9), 1 - 1e-9);
    return -(p.y * Math.log(q) + (1 - p.y) * Math.log(1 - q));
  }));

  const momentumAcc = preds.filter((p) => p.momentum === p.y).length / n;

  const cost = transactionCostBps / 10000;
  let equity = 1;
  let prevPos = 0;
  const equityCurve = [];
  const stratReturns = [];
  for (const p of preds) {
    const pos = p.p >= decisionThreshold ? 1 : 0;
    const tradeCost = pos !== prevPos ? cost : 0;
    const r = pos * p.nextReturn - tradeCost;
    equity *= 1 + r;
    stratReturns.push(r);
    equityCurve.push({ date: p.date, value: Number(equity.toFixed(5)) });
    prevPos = pos;
  }

  let bh = 1;
  for (const p of preds) bh *= 1 + p.nextReturn;

  const sd = (() => {
    const mu = mean(stratReturns);
    return Math.sqrt(mean(stratReturns.map((r) => (r - mu) ** 2)));
  })();
  const sharpe = sd > 0 ? (mean(stratReturns) / sd) * Math.sqrt(252) : null;

  const buckets = Array.from({ length: 5 }, (_, k) => ({ bucket: k, items: [] }));
  for (const p of preds) {
    const k = Math.min(4, Math.floor(p.p * 5));
    buckets[k].items.push(p);
  }
  const calibration = buckets
    .filter((b) => b.items.length)
    .map((b) => ({
      predicted: Number(mean(b.items.map((i) => i.p)).toFixed(3)),
      observed: Number(mean(b.items.map((i) => i.y)).toFixed(3)),
      n: b.items.length,
    }));

  return {
    n,
    from: preds[0].date,
    to: preds.at(-1).date,
    metrics: {
      accuracy: Number(accuracy.toFixed(4)),
      baseRate: Number(baseRate.toFixed(4)),
      majorityBaseline: Number(majority.toFixed(4)),
      edgeVsMajority: Number((accuracy - majority).toFixed(4)),
      momentumBaseline: Number(momentumAcc.toFixed(4)),
      auc: auc(preds) === null ? null : Number(auc(preds).toFixed(4)),
      brier: Number(brier.toFixed(4)),
      logLoss: Number(logLoss.toFixed(4)),
      strategyReturn: Number((equity - 1).toFixed(4)),
      buyHoldReturn: Number((bh - 1).toFixed(4)),
      maxDrawdown: Number(maxDrawdown(equityCurve.map((e) => e.value)).toFixed(4)),
      sharpe: sharpe === null ? null : Number(sharpe.toFixed(2)),
      daysInMarket: Number((preds.filter((p) => p.p >= decisionThreshold).length / n).toFixed(3)),
    },
    calibration,
    equityCurve,
  };
}
