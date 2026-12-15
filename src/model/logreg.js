// Plain L2-regularised logistic regression, trained with gradient descent.
// Small, deterministic, dependency-free — appropriate for a few thousand rows.

export function sigmoid(z) {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

function standardizer(rows) {
  const d = rows[0].x.length;
  const mean = new Array(d).fill(0);
  const std = new Array(d).fill(0);
  for (const r of rows) for (let j = 0; j < d; j++) mean[j] += r.x[j];
  for (let j = 0; j < d; j++) mean[j] /= rows.length;
  for (const r of rows) for (let j = 0; j < d; j++) std[j] += (r.x[j] - mean[j]) ** 2;
  for (let j = 0; j < d; j++) {
    std[j] = Math.sqrt(std[j] / rows.length);
    if (!(std[j] > 1e-12)) std[j] = 1;
  }
  return { mean, std };
}

export function fitLogistic(rows, { l2 = 0.02, learningRate = 0.15, iterations = 900, featureNames = null } = {}) {
  if (rows.length < 20) throw new Error(`Need at least 20 training rows, got ${rows.length}`);
  const d = rows[0].x.length;
  const { mean, std } = standardizer(rows);

  const X = rows.map((r) => r.x.map((v, j) => (v - mean[j]) / std[j]));
  const y = rows.map((r) => r.y);
  const m = rows.length;

  const positives = y.reduce((a, v) => a + v, 0);
  const baseRate = Math.min(Math.max(positives / m, 1e-4), 1 - 1e-4);

  const w = new Array(d).fill(0);
  let b = Math.log(baseRate / (1 - baseRate));
  let lr = learningRate;

  const lossOf = (wv, bv) => {
    let s = 0;
    for (let i = 0; i < m; i++) {
      let z = bv;
      for (let j = 0; j < d; j++) z += wv[j] * X[i][j];
      const p = Math.min(Math.max(sigmoid(z), 1e-12), 1 - 1e-12);
      s += -(y[i] * Math.log(p) + (1 - y[i]) * Math.log(1 - p));
    }
    let reg = 0;
    for (let j = 0; j < d; j++) reg += wv[j] * wv[j];
    return s / m + (l2 / 2) * reg;
  };

  // Standardizované vstupy drží krok stabilní, proto stačí ploché tempo
  // s postupným tlumením – bez drahého vyhodnocování ztráty v každé iteraci.
  for (let it = 0; it < iterations; it++) {
    const gradW = new Array(d).fill(0);
    let gradB = 0;
    for (let i = 0; i < m; i++) {
      let z = b;
      const xi = X[i];
      for (let j = 0; j < d; j++) z += w[j] * xi[j];
      const err = sigmoid(z) - y[i];
      for (let j = 0; j < d; j++) gradW[j] += err * xi[j];
      gradB += err;
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (gradW[j] / m + l2 * w[j]);
    b -= lr * (gradB / m);
    if ((it + 1) % 50 === 0) lr *= 0.9;
  }

  const prevLoss = lossOf(w, b);

  return {
    weights: w,
    bias: b,
    mean,
    std,
    baseRate,
    featureNames,
    trainRows: m,
    trainLoss: Number(prevLoss.toFixed(5)),
  };
}

export function predictOne(model, x) {
  let z = model.bias;
  for (let j = 0; j < x.length; j++) z += model.weights[j] * ((x[j] - model.mean[j]) / model.std[j]);
  return sigmoid(z);
}

/** Contribution of each standardised feature to the log-odds, for explainability. */
export function contributions(model, x) {
  return x.map((v, j) => ({
    feature: model.featureNames?.[j] ?? `f${j}`,
    weight: Number(model.weights[j].toFixed(4)),
    value: Number(v.toFixed(4)),
    logOdds: Number((model.weights[j] * ((v - model.mean[j]) / model.std[j])).toFixed(4)),
  })).sort((a, b) => Math.abs(b.logOdds) - Math.abs(a.logOdds));
}
