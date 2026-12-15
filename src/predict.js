// Orchestrátor: data -> faktory -> validace -> pravděpodobnost -> odůvodnění -> doporučení.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getChart, getNews } from './data/yahoo.js';
import { getCzechNews, matchesAliases } from './data/czechNews.js';
import { buildFeatureRows, describeLatest, FEATURE_NAMES } from './features/technical.js';
import { aggregateSentiment } from './features/sentiment.js';
import { safeFundamentals } from './features/fundamentals.js';
import { tailRisk } from './features/dropRisk.js';
import { walkForward } from './model/backtest.js';
import { fitLogistic, predictOne, contributions as featureContributions, sigmoid } from './model/logreg.js';
import { mapLimit } from './util/http.js';
import { buffettProfile } from './analysis/buffett.js';
import { buildReasons } from './analysis/reasons.js';
import { buildBriefing } from './analysis/briefing.js';
import { buildRecommendations } from './analysis/recommend.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NEWS_OVERLAY_WEIGHT = 0.6;

export const DISCLAIMER =
  'Provizorní výzkumný nástroj, nikoli investiční poradenství. Směr příští seance je blízko hodu mincí, ' +
  'walk-forward převaha je malá a často záporná. Nikdy nezakládejte velikost pozice jen na tomto výstupu.';

export async function loadConfig() {
  const raw = await fs.readFile(path.join(ROOT, 'config.json'), 'utf8');
  return JSON.parse(raw);
}

export async function loadUniverse(cfg) {
  const base = [];
  if (cfg.universeFile) {
    const raw = await fs.readFile(path.join(ROOT, cfg.universeFile), 'utf8');
    const u = JSON.parse(raw);
    base.push(
      ...(u.stocks ?? []).map((s) => ({ symbol: s.symbol, type: 'stock', sector: s.sector ?? null, market: 'us' })),
      ...(u.funds ?? []).map((s) => ({ symbol: s.symbol, type: 'fund', sector: s.sector ?? null, market: 'us' })),
      ...(u.czechStocks ?? []).map((s) => ({ symbol: s.symbol, type: 'stock', sector: s.sector ?? null, market: 'cz', aliases: s.aliases ?? [] })),
      ...(u.czechFunds ?? []).map((s) => ({ symbol: s.symbol, type: 'fund', sector: s.sector ?? null, market: 'cz', aliases: s.aliases ?? [] })),
    );
    return base;
  }
  return [
    ...(cfg.stocks ?? cfg.watchlist ?? []).map((symbol) => ({ symbol, type: 'stock', sector: null, market: 'us' })),
    ...(cfg.funds ?? []).map((symbol) => ({ symbol, type: 'fund', sector: null, market: 'us' })),
  ];
}

const logit = (p) => Math.log(p / (1 - p));

function sourcesFor(symbol, fundamentals, market = 'us') {
  const list = [
    { label: 'Yahoo Finance – historie cen', url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/history` },
    {
      label: fundamentals
        ? 'Yahoo Finance – klíčové ukazatele (ROE, marže, P/E…)'
        : 'Yahoo Finance – klíčové ukazatele (u fondu nedostupné)',
      url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/key-statistics`,
      available: Boolean(fundamentals),
    },
    {
      label: 'Yahoo Finance – zprávy (RSS)',
      url: `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`,
    },
    { label: 'Model: logistická regrese se 14 technickými faktory (vlastní walk-forward validace)', url: null },
    { label: 'Riziko pádu: empirická četnost z vlastní cenové historie', url: null },
  ];
  if (market === 'cz') {
    list.push({
      label: 'České noviny (RSS): Ekonomický deník, E15, iRozhlas, CzechCrunch, Seznam Zprávy',
      url: 'https://www.e15.cz/',
    });
  }
  return list;
}

export async function analyzeSymbol(symbol, cfg, { type = 'stock', sector = null, market = 'us', aliases = [], extraNews = [] } = {}) {
  const [chart, news, fundamentals] = await Promise.all([
    getChart(symbol, { range: cfg.historyRange }),
    getNews(symbol, { ttlMs: 15 * 60 * 1000 }).catch(() => []),
    type === 'stock' ? safeFundamentals(symbol) : Promise.resolve(null),
  ]);

  // České noviny se k titulu přiřadí podle názvů firmy (aliases).
  const czechRelevant = market === 'cz' ? extraNews.filter((it) => matchesAliases(it, aliases)) : [];
  // Yahoo RSS u .PR titulů často vrací nesouvisející články – u českých titulů
  // proto ponecháme jen ty, které firmu opravdu zmiňují.
  const yahooNews = market === 'cz' && aliases.length ? news.filter((it) => matchesAliases(it, aliases)) : news;
  const allNews = [...yahooNews, ...czechRelevant];

  const rows = buildFeatureRows(chart.bars);
  const labelled = rows.filter((r) => r.y !== null);
  const latest = rows.at(-1);
  if (!latest) throw new Error('Žádná použitelná data pro výpočet faktorů');

  const modelCfg = cfg.model;
  const backtest = walkForward(labelled, {
    ...modelCfg,
    featureNames: FEATURE_NAMES,
    momentumFeatureIndex: FEATURE_NAMES.indexOf('ret_5d'),
  });

  const trainRows = labelled.slice(-modelCfg.trainWindow);
  const model = fitLogistic(trainRows, { ...modelCfg, featureNames: FEATURE_NAMES });
  const technicalProb = predictOne(model, latest.x);
  const contribs = featureContributions(model, latest.x);

  const sentiment = aggregateSentiment(allNews, {
    halfLifeDays: cfg.news?.halfLifeDays ?? 2,
    now: Date.now(),
  });

  const delta = NEWS_OVERLAY_WEIGHT * sentiment.score;
  const combinedProb = sigmoid(logit(technicalProb) + delta);
  const direction = combinedProb >= 0.5 ? 'up' : 'down';
  const confidence = Math.abs(combinedProb - 0.5) * 2;

  const tail = tailRisk(chart.bars, {
    dropThreshold: cfg.risk?.dropThreshold ?? 0.02,
    lookback: cfg.risk?.lookbackDays ?? 750,
    regimes: cfg.risk?.regimes ?? 5,
  });

  const buffett = buffettProfile({ type, fundamentals, bars: chart.bars, currency: chart.currency });
  const snapshot = describeLatest(chart.bars);

  const reasons = buildReasons({ x: latest.x, contributions: contribs, snapshot, news: sentiment, tail });

  const lastBarDate = chart.bars.at(-1).date;
  const todayUtc = new Date().toISOString().slice(0, 10);

  return {
    symbol,
    type,
    market,
    sector: sector ?? fundamentals?.sector ?? null,
    fundamentalSector: fundamentals?.sector ?? null,
    name: chart.longName,
    currency: chart.currency,
    exchange: chart.exchange,
    timezone: chart.timezone,
    asOf: lastBarDate,
    stale: lastBarDate !== todayUtc,
    price: Number((chart.regularMarketPrice ?? chart.bars.at(-1).close).toFixed(2)),
    snapshot,
    prediction: {
      direction,
      horizon: 'příští obchodní seance',
      probability: Number(combinedProb.toFixed(4)),
      probabilityUp: Number(combinedProb.toFixed(4)),
      probabilityDown: Number((1 - combinedProb).toFixed(4)),
      technicalProbability: Number(technicalProb.toFixed(4)),
      confidence: Number(confidence.toFixed(4)),
      edgeVsCoinFlip: Number((combinedProb - 0.5).toFixed(4)),
    },
    reasons,
    tail,
    buffett,
    news: {
      ...sentiment,
      overlay: {
        applied: true,
        weight: NEWS_OVERLAY_WEIGHT,
        logOddsShift: Number(delta.toFixed(4)),
        note: 'Sentiment titulků je nevalidovaný nadstavbový signál; je veden odděleně od validovaného technického modelu.',
      },
    },
    model: {
      featureNames: FEATURE_NAMES,
      weights: Object.fromEntries(FEATURE_NAMES.map((f, j) => [f, Number(model.weights[j].toFixed(4))])),
      baseRate: Number(model.baseRate.toFixed(4)),
      trainRows: model.trainRows,
      topContributions: contribs.slice(0, 6),
    },
    backtest: {
      n: backtest.n,
      from: backtest.from,
      to: backtest.to,
      metrics: backtest.metrics,
      calibration: backtest.calibration,
    },
    sources: sourcesFor(symbol, fundamentals, market),
    generatedAt: new Date().toISOString(),
  };
}

function buildSummary(results, universe) {
  const ok = results.filter((r) => !r.error);
  const rated = ok.filter((r) => r.buffett?.available && r.buffett.score !== null);
  const withTail = ok.filter((r) => r.tail);
  const best = [...rated].sort((a, b) => b.buffett.score - a.buffett.score)[0] || null;
  const riskiest = [...withTail].sort((a, b) => b.tail.probBigDrop - a.tail.probBigDrop)[0] || null;

  return {
    generatedAt: new Date().toISOString(),
    symbols: universe.length,
    analyzed: ok.length,
    failed: results.length - ok.length,
    stocks: ok.filter((r) => r.type === 'stock').length,
    funds: ok.filter((r) => r.type === 'fund').length,
    czech: ok.filter((r) => r.market === 'cz').length,
    us: ok.filter((r) => r.market !== 'cz').length,
    bullish: ok.filter((r) => r.prediction.direction === 'up').length,
    bearish: ok.filter((r) => r.prediction.direction === 'down').length,
    averageConfidence: ok.length
      ? Number((ok.reduce((s, r) => s + r.prediction.confidence, 0) / ok.length).toFixed(4))
      : null,
    averageBacktestAccuracy: ok.length
      ? Number((ok.reduce((s, r) => s + r.backtest.metrics.accuracy, 0) / ok.length).toFixed(4))
      : null,
    averageBacktestEdge: ok.length
      ? Number((ok.reduce((s, r) => s + r.backtest.metrics.edgeVsMajority, 0) / ok.length).toFixed(4))
      : null,
    averageBigDrop: withTail.length
      ? Number((withTail.reduce((s, r) => s + r.tail.probBigDrop, 0) / withTail.length).toFixed(4))
      : null,
    bestBuffett: best ? { symbol: best.symbol, score: best.buffett.score, rating: best.buffett.rating } : null,
    riskiest: riskiest ? { symbol: riskiest.symbol, probBigDrop: Number(riskiest.tail.probBigDrop.toFixed(4)) } : null,
  };
}

export async function scan(cfg = null, { onProgress } = {}) {
  const config = cfg || (await loadConfig());
  const universe = await loadUniverse(config);
  const concurrency = config.scan?.concurrency ?? 4;

  // České noviny stáhneme jednou pro celý sken, ne pro každý titul zvlášť.
  const czCfg = config.czechNews || {};
  const czechNews =
    czCfg.enabled !== false && czCfg.feeds?.length
      ? await getCzechNews(czCfg.feeds, {
          ttlMs: (czCfg.ttlMinutes ?? 30) * 60000,
          maxAgeDays: czCfg.maxAgeDays ?? 14,
        }).catch(() => [])
      : [];

  let done = 0;
  const results = await mapLimit(universe, concurrency, async (entry) => {
    try {
      return await analyzeSymbol(entry.symbol, config, { ...entry, extraNews: czechNews });
    } catch (e) {
      return { symbol: entry.symbol, type: entry.type, market: entry.market, sector: entry.sector, error: e.message };
    } finally {
      done++;
      onProgress?.({ done, total: universe.length });
    }
  });

  const summary = buildSummary(results, universe);
  const briefing = buildBriefing({
    results,
    summary,
    generatedAt: summary.generatedAt,
    benchmarkSymbol: config.marketBenchmark,
    czechNews,
  });
  const recommendations = buildRecommendations(results, config.recommendations ?? {});

  return { summary, briefing, recommendations, results, disclaimer: DISCLAIMER };
}

export async function saveScan(result) {
  const dir = path.join(ROOT, 'data');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, 'last-scan.json');
  await fs.writeFile(file, JSON.stringify(result, null, 2));
  return file;
}
