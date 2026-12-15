// Fundamenty z Yahoo Finance (ROE, marže, zadlužení, P/E...).
// Bez API klíče: nejdřív se získá cookie + "crumb" a teprve pak quoteSummary.
// Výsledky se cachují na 12 h, takže se session vytváří jen zřídka.

import { DEFAULT_UA, fetchJson } from '../util/http.js';
import { cached } from '../data/cache.js';

const MODULES = 'summaryDetail,financialData,defaultKeyStatistics,summaryProfile';
const SESSION_TTL_MS = 6 * 3600 * 1000;
const DATA_TTL_MS = 12 * 3600 * 1000;

let sessionPromise = null;
let sessionAt = 0;

async function createSession() {
  const r1 = await fetch('https://fc.yahoo.com', {
    headers: { 'User-Agent': DEFAULT_UA },
    redirect: 'manual',
  });
  const cookie = (r1.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error('Yahoo nevrátil cookie pro fundamenty');

  const r2 = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
    headers: { 'User-Agent': DEFAULT_UA, Cookie: cookie },
  });
  const crumb = (await r2.text()).trim();
  if (!r2.ok || !crumb || crumb.length > 40 || crumb.includes('<')) {
    throw new Error('Yahoo nevrátil platný crumb pro fundamenty');
  }
  return { cookie, crumb };
}

function getSession() {
  if (sessionPromise && Date.now() - sessionAt < SESSION_TTL_MS) return sessionPromise;
  sessionAt = Date.now();
  sessionPromise = createSession().catch((e) => {
    sessionPromise = null;
    throw e;
  });
  return sessionPromise;
}

const num = (v) => (v && typeof v === 'object' && 'raw' in v ? v.raw : typeof v === 'number' ? v : null);
const ratio = (v) => (v === null ? null : v);

function normalize(symbol, r) {
  const sd = r.summaryDetail || {};
  const fd = r.financialData || {};
  const ks = r.defaultKeyStatistics || {};
  const sp = r.summaryProfile || {};
  const de = num(fd.debtToEquity);

  return {
    symbol,
    available: true,
    sector: sp.sector ?? null,
    industry: sp.industry ?? null,
    marketCap: num(sd.marketCap),
    trailingPE: num(sd.trailingPE),
    forwardPE: num(sd.forwardPE) ?? num(ks.forwardPE),
    priceToBook: num(ks.priceToBook),
    dividendYield: ratio(num(sd.dividendYield)),
    beta: num(sd.beta),
    returnOnEquity: ratio(num(fd.returnOnEquity)),
    profitMargins: ratio(num(fd.profitMargins)),
    grossMargins: ratio(num(fd.grossMargins)),
    operatingMargins: ratio(num(fd.operatingMargins)),
    debtToEquity: de === null ? null : de / 100,
    revenueGrowth: ratio(num(fd.revenueGrowth)),
    earningsGrowth: ratio(num(fd.earningsGrowth)),
    freeCashflow: num(fd.freeCashflow),
    currentRatio: num(fd.currentRatio),
    trailingEps: num(ks.trailingEps),
    analystTarget: num(fd.targetMeanPrice),
    recommendation: fd.recommendationKey ?? null,
    source: `https://finance.yahoo.com/quote/${symbol}/key-statistics`,
    retrievedAt: new Date().toISOString(),
  };
}

export async function getFundamentals(symbol, { ttlMs = DATA_TTL_MS } = {}) {
  return cached(`fund:${symbol}`, ttlMs, async () => {
    const s = await getSession();
    const url =
      `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}` +
      `?modules=${MODULES}&crumb=${encodeURIComponent(s.crumb)}`;
    const json = await fetchJson(url, { headers: { Cookie: s.cookie } });
    const r = json?.quoteSummary?.result?.[0];
    if (!r) throw new Error(`Fundamenty nejsou pro ${symbol} dostupné`);
    return normalize(symbol, r);
  });
}

/** Normalizované fundamenty, nebo null (např. u ETF, kde neexistují). */
export async function safeFundamentals(symbol) {
  try {
    return await getFundamentals(symbol);
  } catch {
    return null;
  }
}
