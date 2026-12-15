// Finance-tuned lexicon sentiment. Deterministic, offline, no API key.
// Deliberately conservative: lexicon sentiment is crude, so it is reported
// as a separate overlay and never folded into the backtested model score.

const LEXICON = [
  // strong positive
  ['beats estimates', 3], ['beat estimates', 3], ['blowout', 3], ['surges', 2.6], ['soars', 2.6],
  ['skyrockets', 2.8], ['record high', 2.6], ['all-time high', 2.6], ['jumps', 2], ['rallies', 2],
  ['upgrade', 2.2], ['upgraded', 2.2], ['outperform', 2], ['strong buy', 2.4], ['raises guidance', 2.6],
  ['raises forecast', 2.4], ['raises dividend', 2], ['buyback', 1.8], ['share repurchase', 1.8],
  ['profit rises', 2.2], ['revenue rises', 2], ['earnings rise', 2], ['tops forecasts', 2.4],
  ['tops estimates', 2.4], ['wins', 1.6], ['wins contract', 2], ['partnership', 1.4], ['approval', 1.6],
  ['breakthrough', 2.2], ['expands', 1.2], ['growth', 1.4], ['accelerates', 1.6], ['momentum', 1.2],
  ['bullish', 2], ['optimistic', 1.4], ['optimism', 1.4], ['demand', 0.8], ['strong demand', 2],
  // mild positive
  ['rises', 1.4], ['gains', 1.4], ['climbs', 1.3], ['advances', 1.2], ['higher', 1], ['upside', 1.4],
  ['positive', 1.2], ['improves', 1.2], ['improved', 1.2], ['recovery', 1.2], ['rebound', 1.6],
  ['profit', 1], ['profits', 1], ['dividend', 0.8], ['buy rating', 1.6], ['overweight', 1.6],
  ['initiates coverage', 0.6], ['price target raised', 2.2], ['expansion', 1], ['investment', 0.6],
  // strong negative
  ['misses estimates', -3], ['missed estimates', -3], ['misses forecasts', -3], ['plunges', -2.8],
  ['plummets', -2.8], ['crashes', -2.8], ['tumbles', -2.2], ['sinks', -2], ['slumps', -2],
  ['selloff', -2.2], ['sell-off', -2.2], ['downgrade', -2.2], ['downgraded', -2.2],
  ['underperform', -2], ['strong sell', -2.4], ['cuts guidance', -2.8], ['lowers forecast', -2.6],
  ['cuts forecast', -2.6], ['profit warning', -2.8], ['loss widens', -2.4], ['revenue falls', -2],
  ['earnings fall', -2], ['earnings decline', -2], ['lawsuit', -1.8], ['sued', -1.6], ['probe', -1.8],
  ['investigation', -1.8], ['antitrust', -1.6], ['recall', -2], ['breach', -2], ['outage', -1.8],
  ['layoffs', -1.6], ['job cuts', -1.6], ['bankruptcy', -3], ['default', -2.4], ['fraud', -2.8],
  ['restatement', -2.4], ['delisting', -2.6], ['halted', -1.8], ['short seller', -2.2],
  ['bearish', -2], ['pessimistic', -1.4], ['warning', -1.8], ['warns', -1.8], ['weak demand', -2],
  ['slowing', -1.4], ['slowdown', -1.6], ['contraction', -1.8], ['recession', -2],
  ['tariff', -1.4], ['sanctions', -1.6], ['strike', -1.4], ['shortage', -1.2],
  // mild negative
  ['falls', -1.4], ['drops', -1.4], ['declines', -1.4], ['slides', -1.3], ['lower', -1],
  ['downside', -1.4], ['negative', -1.2], ['weak', -1.2], ['weakness', -1.4], ['concern', -1],
  ['concerns', -1.2], ['risk', -0.8], ['risks', -0.8], ['uncertainty', -1.2], ['volatility', -0.6],
  ['pressure', -1], ['headwind', -1.4], ['headwinds', -1.4], ['delay', -1.2], ['delays', -1.2],
  ['delayed', -1.2], ['cuts', -1.2], ['sinks', -2], ['dilution', -1.6], ['sell rating', -2],
  ['price target cut', -2.2], ['price target lowered', -2.2], ['downgrades', -2.2],
];

// České kmeny: anglický slovník české titulky neohodnotí.
// Párování je kmen + max. 3 písmena kvůli skloňování (zisk, zisku, zisky…).
const CZECH_STEMS = [
  ['rust', 2], ['roste', 1.8], ['vzrost', 1.6], ['zisk', 1.6], ['rekord', 2], ['navys', 1.6],
  ['prekona', 2], ['uspel', 1.6], ['posil', 1.5], ['akvizic', 1], ['dividend', 1], ['odkup', 1.2],
  ['propad', -2.4], ['pokles', -2], ['kles', -1.8], ['ztrat', -2], ['varov', -2], ['pokut', -2],
  ['zalob', -1.8], ['odstoup', -1.4], ['propoust', -1.8], ['bankrot', -2.8], ['krize', -2],
  ['sniz', -1.5], ['odpis', -1.6], ['pad', -1.6], ['hroz', -1.2], ['obava', -1.2], ['rizik', -0.8],
  ['inflac', -0.6], ['zdraz', -0.8],
];

const NEGATORS = ['not', 'no', 'never', 'without', 'denies', 'denied', 'unlikely', 'fails', 'failed', 'cannot', 'barely', 'ne', 'bez', 'neni', 'zadny', 'zadna', 'zadne'];
const INTENSIFIERS = ['sharply', 'massive', 'massively', 'surges', 'plunges', 'record', 'significantly', 'steep', 'steeply', 'huge', 'dramatically', 'vyrazne', 'prudce', 'ostre', 'rekordne', 'vyrazny'];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Longest phrases first so "record high" wins over "high".
const SORTED = [...LEXICON].sort((a, b) => b[0].length - a[0].length);

function normalizeText(text) {
  return (
    ' ' +
    String(text)
      // Diakritiku převedeme na základní písmena, aby fungovaly i české výrazy.
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9%$.\-\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() +
    ' '
  );
}

/** Score one piece of text. Returns value in [-1, 1]. */
export function scoreText(text) {
  const t = normalizeText(text);
  let total = 0;
  const hits = [];
  for (const [term, base] of SORTED) {
    const re = new RegExp(`\\b${escapeRe(term)}\\b`, 'g');
    let m;
    while ((m = re.exec(t)) !== null) {
      const before = t.slice(Math.max(0, m.index - 32), m.index);
      let weight = base;
      if (NEGATORS.some((neg) => new RegExp(`\\b${neg}\\b[^.]*$`).test(before))) weight *= -0.85;
      if (INTENSIFIERS.some((it) => new RegExp(`\\b${it}\\b[^.]*$`).test(before))) weight *= 1.35;
      total += weight;
      hits.push({ term, weight: Number(weight.toFixed(2)) });
    }
  }

  // České kmeny se skloňováním (zisk / zisku / zisky).
  for (const [stem, base] of CZECH_STEMS) {
    const re = new RegExp(`\\b${stem}[a-z]{0,3}\\b`, 'g');
    let m;
    while ((m = re.exec(t)) !== null) {
      const before = t.slice(Math.max(0, m.index - 32), m.index);
      let weight = base;
      if (NEGATORS.some((neg) => new RegExp(`\\b${neg}\\b[^.]*$`).test(before))) weight *= -0.85;
      if (INTENSIFIERS.some((it) => new RegExp(`\\b${it}\\b[^.]*$`).test(before))) weight *= 1.35;
      total += weight;
      hits.push({ term: stem, weight: Number(weight.toFixed(2)) });
    }
  }

  return { score: Math.tanh(total / 4), raw: Number(total.toFixed(2)), hits };
}

/**
 * Aggregate a list of news items into one sentiment reading.
 * Recency-weighted with an exponential half-life.
 */
export function aggregateSentiment(items, { halfLifeDays = 2, now = Date.now() } = {}) {
  const scored = items.map((item) => {
    const s = scoreText(`${item.title}. ${item.summary || ''}`);
    const ts = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
    const ageDays = Number.isFinite(ts) ? Math.max(0, (now - ts) / 86400000) : 0.5;
    const recency = Math.pow(0.5, ageDays / Math.max(0.25, halfLifeDays));
    return { ...item, ...s, ageDays, recency };
  });

  const weightSum = scored.reduce((a, s) => a + s.recency, 0);
  const score = weightSum > 0 ? scored.reduce((a, s) => a + s.score * s.recency, 0) / weightSum : 0;

  const positive = scored.filter((s) => s.score > 0.08).length;
  const negative = scored.filter((s) => s.score < -0.08).length;

  const drivers = scored
    .filter((s) => s.hits.length)
    .map((s) => ({ title: s.title, link: s.link, score: Number(s.score.toFixed(3)), raw: s.raw, hits: s.hits }))
    .sort((a, b) => Math.abs(b.raw) - Math.abs(a.raw))
    .slice(0, 6);

  return {
    method: 'lexicon-v1',
    score: Number(score.toFixed(4)),
    label: score > 0.12 ? 'positive' : score < -0.12 ? 'negative' : 'neutral',
    items: scored.length,
    positive,
    negative,
    neutral: scored.length - positive - negative,
    coverageDays: scored.length ? Number(Math.max(...scored.map((s) => s.ageDays)).toFixed(2)) : null,
    drivers,
    headlines: scored
      .slice()
      .sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0))
      .map((s) => ({
        title: s.title,
        link: s.link,
        publishedAt: s.publishedAt,
        source: s.source ?? null,
        score: Number(s.score.toFixed(3)),
        label: s.score > 0.08 ? 'positive' : s.score < -0.08 ? 'negative' : 'neutral',
      })),
  };
}
