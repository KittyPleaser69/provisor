import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseFeed } from '../src/util/rss.js';
import { matchesAliases, normalizeForMatch } from '../src/data/czechNews.js';
import { scoreText, aggregateSentiment } from '../src/features/sentiment.js';
import { isPragueMarketOpen, isAnyMarketOpen } from '../src/util/market.js';
import { loadConfig, loadUniverse } from '../src/predict.js';
import { buildBriefing } from '../src/analysis/briefing.js';

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel>
  <item>
    <title><![CDATA[ČEZ zvýšil zisk o 20 %]]></title>
    <link>https://example.cz/clanek-1</link>
    <pubDate>Tue, 15 Dec 2026 20:04:00 +0100</pubDate>
    <description><![CDATA[<img src="x.jpg" /> Energie &amp; zisk rostou.]]></description>
  </item>
  <item>
    <title>Moneta: pokles zisku a varování</title>
    <link>https://example.cz/clanek-2</link>
    <description>Akcie oslabily.</description>
  </item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom">
  <entry><title>Kofola roste</title><link href="https://example.cz/atom-1"/><updated>2026-12-15T10:00:00Z</updated><summary>Nápoje</summary></entry>
</feed>`;

test('parseFeed handles RSS items, CDATA and entities', () => {
  const items = parseFeed(RSS);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'ČEZ zvýšil zisk o 20 %');
  assert.equal(items[0].link, 'https://example.cz/clanek-1');
  assert.equal(items[0].publishedAt, new Date('2026-12-15T19:04:00Z').toISOString());
  assert.match(items[0].summary, /Energie & zisk rostou/);
  assert.equal(items[1].publishedAt, null);
});

test('parseFeed handles Atom entries', () => {
  const items = parseFeed(ATOM);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Kofola roste');
  assert.equal(items[0].link, 'https://example.cz/atom-1');
});

test('matchesAliases ignores diacritics and matches whole words', () => {
  assert.equal(normalizeForMatch('ČEZ'), 'cez');
  assert.equal(matchesAliases({ title: 'ČEZ oznámil výsledky', summary: '' }, ['ČEZ']), true);
  assert.equal(matchesAliases({ title: 'Kofola zvyšuje tržby', summary: '' }, ['ČEZ', 'Kofola']), true);
  assert.equal(matchesAliases({ title: 'Kofola zvyšuje tržby', summary: '' }, ['CEZ']), false);
  // "KB" nesmí chytit slovo "kb" uvnitř jiného slova.
  assert.equal(matchesAliases({ title: 'Nákup želé', summary: '' }, ['KB']), false);
});

test('Czech sentiment understands positive and negative headlines', () => {
  assert.ok(scoreText('ČEZ zvýšil zisk a překonal očekávání').score > 0.2);
  assert.ok(scoreText('Akcie prudce propadly po varování o ztrátě').score < -0.3);
  const negated = scoreText('Zisk neroste');
  assert.ok(negated.score < scoreText('Zisk roste').score);
});

test('aggregateSentiment works with Czech items', () => {
  const now = Date.now();
  const items = [
    { title: 'Komerční banka hlásí rekordní zisk', summary: '', publishedAt: new Date(now - 3600e3).toISOString(), source: 'E15' },
    { title: 'Moneta propadla po poklesu zisku', summary: '', publishedAt: new Date(now - 86400e3).toISOString(), source: 'iRozhlas' },
  ];
  const s = aggregateSentiment(items, { halfLifeDays: 2, now });
  assert.equal(s.items, 2);
  assert.equal(s.headlines[0].source, 'E15');
  assert.ok(s.score > -1 && s.score < 1);
});

test('Prague market session is in Prague time', () => {
  // 2026-12-14 je pondělí; Praha je v zimě UTC+1.
  assert.equal(isPragueMarketOpen(new Date('2026-12-14T10:00:00+01:00')), true);
  assert.equal(isPragueMarketOpen(new Date('2026-12-14T08:59:00+01:00')), false);
  assert.equal(isPragueMarketOpen(new Date('2026-12-14T16:19:00+01:00')), true);
  assert.equal(isPragueMarketOpen(new Date('2026-12-14T16:20:00+01:00')), false);
  assert.equal(isPragueMarketOpen(new Date('2026-12-12T10:00:00+01:00')), false);
  // 15:00 UTC v pondělí = 16:00 Praha → otevřeno, i když je jinde jiný čas.
  assert.equal(isPragueMarketOpen(new Date('2026-12-14T15:00:00Z')), true);
  assert.equal(isAnyMarketOpen(new Date('2026-12-14T15:00:00Z')), true);
});

test('loadUniverse marks Czech titles and keeps aliases', async () => {
  const cfg = await loadConfig();
  const universe = await loadUniverse(cfg);
  const cz = universe.filter((u) => u.market === 'cz');
  const us = universe.filter((u) => u.market === 'us');
  assert.ok(cz.length >= 8, `čekáno alespoň 8 českých titulů, je ${cz.length}`);
  assert.ok(us.length >= 80);
  assert.ok(cz.every((u) => u.symbol.endsWith('.PR')));
  const cez = cz.find((u) => u.symbol === 'CEZ.PR');
  assert.ok(cez.aliases.includes('ČEZ'));
});

test('briefing includes a Czech market line', () => {
  const mk = (symbol, market, ch) => ({
    symbol,
    market,
    type: 'stock',
    name: symbol,
    sector: 'x',
    price: 100,
    currency: market === 'cz' ? 'CZK' : 'USD',
    asOf: '2026-12-15',
    snapshot: { change1dPct: ch },
    prediction: { direction: ch >= 0 ? 'up' : 'down', probability: 0.5 + ch / 100, confidence: Math.abs(ch) / 100, combinedProbability: 0.5 },
    backtest: { metrics: { accuracy: 0.5, edgeVsMajority: 0 }, from: 'a', to: 'b', n: 10 },
    news: { score: 0, label: 'neutral', headlines: [] },
    buffett: { score: 50, rating: 'x', available: true },
    tail: { probBigDrop: 0.05, probBigRise: 0.05, dropThreshold: 0.02, sampleSize: 100 },
    reasons: { pro: ['p'], proti: ['q'], rizika: [] },
  });
  const results = [mk('SPY', 'us', 0.5), mk('CEZ.PR', 'cz', 1.5), mk('KOMB.PR', 'cz', -0.5)];
  const b = buildBriefing({
    results,
    summary: { bullish: 2, bearish: 1, averageConfidence: 0.1 },
    generatedAt: new Date().toISOString(),
    benchmarkSymbol: 'SPY',
    czechNews: [{ title: 'České noviny: trh roste', link: 'https://e15.cz', publishedAt: new Date().toISOString(), source: 'E15' }],
  });
  assert.ok(b.lines.some((l) => l.text.startsWith('Český trh')));
  assert.ok(b.news.some((n) => n.source === 'E15'));
});
