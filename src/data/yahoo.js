// Keyless data access: Yahoo Finance chart API + per-ticker RSS headlines.
// Both endpoints are public and require no API key or account.

import { fetchJson, fetchText } from '../util/http.js';
import { parseFeed } from '../util/rss.js';
import { cached } from './cache.js';

const CHART_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const RSS_BASE = 'https://feeds.finance.yahoo.com/rss/2.0/headline';

/**
 * Daily OHLCV bars, oldest first.
 * @returns {Promise<{symbol:string, currency:string, exchange:string, timezone:string,
 *   bars: Array<{t:number, date:string, open:number, high:number, low:number,
 *   close:number, adjClose:number, volume:number}>, meta:object}>}
 */
export async function getChart(symbol, { range = '3y', interval = '1d', ttlMs = 10 * 60 * 1000 } = {}) {
  const sym = encodeURIComponent(symbol);
  const url = `${CHART_BASE}${sym}?interval=${interval}&range=${range}&includePrePost=false`;
  return cached(`chart:${symbol}:${range}:${interval}`, ttlMs, async () => {
    const json = await fetchJson(url);
    const result = json?.chart?.result?.[0];
    if (!result) {
      const msg = json?.chart?.error?.description || 'no chart result';
      throw new Error(`Chart unavailable for ${symbol}: ${msg}`);
    }
    const ts = result.timestamp || [];
    const q = result.indicators?.quote?.[0] || {};
    const adj = result.indicators?.adjclose?.[0]?.adjclose || [];

    const bars = [];
    for (let i = 0; i < ts.length; i++) {
      const close = q.close?.[i];
      if (!Number.isFinite(close)) continue; // Yahoo pads holidays with nulls
      const open = Number.isFinite(q.open?.[i]) ? q.open[i] : close;
      const high = Number.isFinite(q.high?.[i]) ? q.high[i] : Math.max(open, close);
      const low = Number.isFinite(q.low?.[i]) ? q.low[i] : Math.min(open, close);
      bars.push({
        t: ts[i],
        date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
        open,
        high,
        low,
        close,
        adjClose: Number.isFinite(adj[i]) ? adj[i] : close,
        volume: Number.isFinite(q.volume?.[i]) ? q.volume[i] : 0,
      });
    }
    if (bars.length < 60) throw new Error(`Not enough history for ${symbol} (${bars.length} bars)`);

    return {
      symbol,
      currency: result.meta?.currency || 'USD',
      exchange: result.meta?.exchangeName || '',
      timezone: result.meta?.exchangeTimezoneName || 'America/New_York',
      longName: result.meta?.longName || result.meta?.shortName || symbol,
      regularMarketPrice: result.meta?.regularMarketPrice ?? bars.at(-1).close,
      fiftyTwoWeekHigh: result.meta?.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: result.meta?.fiftyTwoWeekLow ?? null,
      bars,
    };
  });
}

/** Headlines for a ticker from Yahoo Finance RSS. */
export async function getNews(symbol, { ttlMs = 15 * 60 * 1000 } = {}) {
  return cached(`news:${symbol}`, ttlMs, async () => {
    const url = `${RSS_BASE}?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`;
    const xml = await fetchText(url);
    return parseFeed(xml).map((n) => ({ ...n, symbol }));
  });
}

/** Quote-only snapshot (uses the chart endpoint's meta, which is keyless). */
export async function getQuote(symbol) {
  const chart = await getChart(symbol, { range: '5d' });
  const last = chart.bars.at(-1);
  const prev = chart.bars.at(-2) || last;
  return {
    symbol,
    price: chart.regularMarketPrice ?? last.close,
    previousClose: prev.close,
    changePct: ((last.close - prev.close) / prev.close) * 100,
    currency: chart.currency,
    asOf: last.date,
  };
}
