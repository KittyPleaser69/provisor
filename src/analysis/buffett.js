// "Osobní Warren Buffett" = kontrolní seznam kvality a ceny.
// U akcií stojí na skutečných fundamentech (Yahoo), u fondů na dlouhodobé
// výkonnosti a riziku. Každá položka má váhu, práh a zdroj – skóre je tedy
// plně dohledatelné, ne černá skříňka.

import { bigMoney, num, pct } from './czech.js';

const YEAR = 365.25 * 86400;

function cagr(bars, years) {
  if (!bars?.length) return null;
  const last = bars[bars.length - 1];
  const cutoff = last.t - years * YEAR;
  const first = bars.find((b) => b.t >= cutoff) ?? bars[0];
  const span = (last.t - first.t) / YEAR;
  if (span < 0.5 || !(first.adjClose > 0)) return null;
  return Math.pow(last.adjClose / first.adjClose, 1 / span) - 1;
}

function maxDrawdown(bars) {
  let peak = -Infinity;
  let worst = 0;
  for (const b of bars) {
    if (b.adjClose > peak) peak = b.adjClose;
    const dd = b.adjClose / peak - 1;
    if (dd < worst) worst = dd;
  }
  return worst;
}

function annualVol(bars, days = 252) {
  const rets = [];
  for (let i = 1; i < bars.length; i++) rets.push(bars[i].adjClose / bars[i - 1].adjClose - 1);
  const tail = rets.slice(-days);
  if (tail.length < 60) return null;
  const mean = tail.reduce((a, b) => a + b, 0) / tail.length;
  const variance = tail.reduce((a, b) => a + (b - mean) ** 2, 0) / tail.length;
  return Math.sqrt(variance) * Math.sqrt(252);
}

const item = (id, label, value, threshold, pass, weight, note = '') => ({
  id,
  label,
  value,
  threshold,
  pass,
  weight,
  note,
});

function rating(score) {
  if (score === null) return 'Bez hodnocení';
  if (score >= 80) return 'Výjimečná kvalita – Buffettův profil';
  if (score >= 65) return 'Solidní kvalita';
  if (score >= 50) return 'Průměrná kvalita';
  if (score >= 35) return 'Slabší kvalita';
  return 'Mimo Buffettův filtr';
}

function fundRating(score) {
  if (score === null) return 'Bez hodnocení';
  if (score >= 85) return 'Velmi kvalitní fond';
  if (score >= 65) return 'Solidní fond';
  if (score >= 45) return 'Průměrný fond';
  return 'Rizikovější fond';
}

function scoreOf(items) {
  const applicable = items.filter((i) => i.pass !== null);
  const total = applicable.reduce((a, i) => a + i.weight, 0);
  if (!total) return null;
  const got = applicable.filter((i) => i.pass).reduce((a, i) => a + i.weight, 0);
  return Math.round((got / total) * 100);
}

function verdictCs(items) {
  const strengths = items.filter((i) => i.pass === true).map((i) => i.label.toLowerCase());
  const gaps = items.filter((i) => i.pass === false).map((i) => i.label.toLowerCase());
  const parts = [];
  if (strengths.length) parts.push(`Silné stránky: ${strengths.slice(0, 3).join(', ')}.`);
  if (gaps.length) parts.push(`Rezervy: ${gaps.slice(0, 3).join(', ')}.`);
  if (!parts.length) parts.push('Pro toto hodnocení nejsou dostatečná data.');
  return parts.join(' ');
}

function stockProfile({ fundamentals: f, bars, currency = 'USD' }) {
  const longCagr = cagr(bars, 5);
  const de = f.debtToEquity;
  const pe = f.trailingPE;
  const pb = f.priceToBook;

  const items = [
    item('roe', 'Rentabilita vlastního kapitálu (ROE)', pct(f.returnOnEquity), '≥ 15 %', f.returnOnEquity === null ? null : f.returnOnEquity >= 0.15, 14),
    item('margin', 'Čistá marže', pct(f.profitMargins), '≥ 10 %', f.profitMargins === null ? null : f.profitMargins >= 0.1, 10),
    item('gross', 'Hrubá marže (cenová síla)', pct(f.grossMargins), '≥ 35 %', f.grossMargins === null ? null : f.grossMargins >= 0.35, 6),
    item('debt', 'Zadlužení (D/E)', de === null ? '–' : `${num(de, 2)}×`, '≤ 0,50', de === null ? null : de <= 0.5, 10),
    item('earn', 'Růst zisku (meziročně)', pct(f.earningsGrowth), '> 0 %', f.earningsGrowth === null ? null : f.earningsGrowth > 0, 10),
    item('rev', 'Růst tržeb (meziročně)', pct(f.revenueGrowth), '> 0 %', f.revenueGrowth === null ? null : f.revenueGrowth > 0, 8),
    item('fcf', 'Volný peněžní tok', bigMoney(f.freeCashflow, currency), '> 0', f.freeCashflow === null ? null : f.freeCashflow > 0, 10),
    item('pe', 'P/E (klouzavé)', num(pe, 1), '≤ 25', pe === null || pe <= 0 ? null : pe <= 25, 10),
    item('pb', 'P/B', num(pb, 2), '≤ 5', pb === null || pb <= 0 ? null : pb <= 5, 6),
    item('beta', 'Beta (stabilita)', num(f.beta, 2), '≤ 1,20', f.beta === null ? null : f.beta <= 1.2, 6),
    item('div', 'Dividenda', pct(f.dividendYield), '> 0 %', f.dividendYield === null ? null : f.dividendYield > 0, 5, 'Není podmínkou – např. Berkshire dividendu neplatí.'),
    item('cagr', 'Dlouhodobé zhodnocení (CAGR)', pct(longCagr), '≥ 8 %', longCagr === null ? null : longCagr >= 0.08, 5),
  ];

  const score = scoreOf(items);
  return {
    available: true,
    kind: 'stock',
    score,
    rating: rating(score),
    items,
    verdict: verdictCs(items),
    longTermCagr: longCagr,
    maxDrawdown: maxDrawdown(bars),
    info: {
      sector: f.sector,
      industry: f.industry,
      marketCap: f.marketCap,
      analystTarget: f.analystTarget,
      recommendation: f.recommendation,
    },
    source: f.source,
    note: 'Zjednodušený filtr. Skutečný výběr akcií zahrnuje i kvalitativní analýzu (konkurenční výhoda, management).',
  };
}

function fundProfile({ bars }) {
  const c5 = cagr(bars, 5);
  const c3 = cagr(bars, 3);
  const vol = annualVol(bars);
  const dd = maxDrawdown(bars);

  const items = [
    item('cagr5', '5leté zhodnocení (CAGR)', pct(c5), '≥ 6 %', c5 === null ? null : c5 >= 0.06, 30),
    item('cagr3', '3leté zhodnocení (CAGR)', pct(c3), '≥ 5 %', c3 === null ? null : c3 >= 0.05, 20),
    item('vol', 'Roční volatilita', pct(vol), '≤ 20 %', vol === null ? null : vol <= 0.2, 20),
    item('dd', 'Maximální propad', pct(dd), '≥ −35 %', dd >= -0.35, 20),
    item(
      'sharpe',
      'Výnos na jednotku rizika (CAGR / volatilita)',
      c5 !== null && vol ? num(c5 / vol, 2) : '–',
      '≥ 0,50',
      c5 !== null && vol ? c5 / vol >= 0.5 : null,
      10,
    ),
  ];

  const score = scoreOf(items);
  return {
    available: true,
    kind: 'fund',
    score,
    rating: fundRating(score),
    items,
    verdict: verdictCs(items),
    longTermCagr: c5,
    maxDrawdown: dd,
    info: { annualVolatility: vol },
    source: null,
    note: 'U fondu neexistují firemní fundamenty (ROE, marže). Hodnocení stojí na dlouhodobém zhodnocení, volatilitě a maximálním propadu.',
  };
}

export function buffettProfile({ type, fundamentals, bars, currency = 'USD' }) {
  if (type === 'fund') return fundProfile({ bars });
  if (!fundamentals || !fundamentals.available) {
    return {
      available: false,
      kind: 'stock',
      score: null,
      rating: 'Bez hodnocení',
      items: [],
      verdict: 'Fundamenty se nepodařilo načíst, Buffettovo skóre nelze spočítat.',
      source: null,
      note: '',
    };
  }
  return stockProfile({ fundamentals, bars, currency });
}
