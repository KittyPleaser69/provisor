// Doporučovací vrstva: z pravděpodobností udělá dva seřazené seznamy
// (kandidáti ke koupi a ke shortu) a ke každému doloží důvody.
// Skóre je vážený součet čtyř veřejně popsaných složek – žádná černá skříňka.

import { num, pct } from './czech.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export const SCORE_WEIGHTS = {
  probability: 0.6, // jak daleko je pravděpodobnost od 50 %
  news: 0.2, // shoda titulků se směrem
  validated: 0.1, // walk-forward převaha modelu na tomto titulu
  quality: 0.1, // Buffettovo skóre / kvalita fondu
};

function tierOf({ strength, edge, newsAgree }) {
  if (strength >= 0.3 && edge >= 0 && newsAgree >= -0.05) return 'A';
  if (strength >= 0.18 && edge >= -0.03) return 'B';
  return 'C';
}

function toCandidate(r) {
  const p = r.prediction.probability;
  const side = p >= 0.5 ? 'long' : 'short';
  const strength = Math.abs(p - 0.5) * 2;
  const edge = r.backtest?.metrics?.edgeVsMajority ?? 0;
  const news = r.news?.score ?? 0;
  const newsAgree = side === 'long' ? news : -news;
  const quality = r.buffett?.score ?? null;
  const probForSide = side === 'long' ? p : 1 - p;

  const score =
    100 *
    (SCORE_WEIGHTS.probability * strength +
      SCORE_WEIGHTS.news * clamp01(newsAgree * 0.5 + 0.5) +
      SCORE_WEIGHTS.validated * clamp01(edge * 10 + 0.5) +
      SCORE_WEIGHTS.quality * (quality === null ? 0.5 : quality / 100));

  const tier = tierOf({ strength, edge, newsAgree });
  const why = side === 'long' ? r.reasons?.pro ?? [] : r.reasons?.proti ?? [];

  return {
    symbol: r.symbol,
    type: r.type,
    market: r.market ?? 'us',
    name: r.name,
    sector: r.sector ?? null,
    price: r.price,
    currency: r.currency,
    side,
    tier,
    score: Math.round(score),
    probability: Number(probForSide.toFixed(4)),
    confidence: r.prediction.confidence,
    newsLabel: r.news?.label ?? 'neutral',
    newsScore: news,
    buffettScore: quality,
    buffettRating: r.buffett?.rating ?? null,
    bigDropProbability: r.tail?.probBigDrop ?? null,
    backtestEdge: edge,
    backtestAccuracy: r.backtest?.metrics?.accuracy ?? null,
    why: why.slice(0, 3),
    risks: (r.reasons?.rizika ?? []).slice(0, 3),
    sources: r.sources,
    asOf: r.asOf,
    stale: r.stale,
  };
}

export function buildRecommendations(results, opts = {}) {
  const { minProbability = 0.55, maxPerSide = 12 } = opts;
  const ok = results.filter((r) => !r.error && r.prediction);
  const candidates = ok.map(toCandidate);

  const pick = (side) =>
    candidates
      .filter((c) => c.side === side && c.probability >= minProbability)
      .sort((a, b) => b.score - a.score)
      .slice(0, maxPerSide);

  const avgEdge = ok.length
    ? ok.reduce((s, r) => s + (r.backtest?.metrics?.edgeVsMajority ?? 0), 0) / ok.length
    : 0;

  const warning =
    avgEdge < -0.005
      ? `Pozor: průměrná walk-forward převaha modelu je ${pct(avgEdge)}. Signály jsou pod hranicí ` +
        `náhody – berte seznamy jako watchlist k vlastnímu ověření, ne jako pokyn k obchodu.`
      : null;

  return {
    buy: pick('long'),
    short: pick('short'),
    threshold: minProbability,
    weights: SCORE_WEIGHTS,
    averageEdge: Number(avgEdge.toFixed(4)),
    warning,
    evaluated: ok.length,
    note:
      'Skóre = 60 % síla pravděpodobnosti + 20 % shoda titulků + 10 % validovaná převaha + 10 % kvalita. ' +
      'Třída A/B/C vyjadřuje, kolik složek se shoduje. Nejde o investiční doporučení.',
  };
}
