// Zpravodaj: z jednoho skenu udělá český denní přehled – trh, nejsilnější
// signály, rizika, Buffettův výběr a nejčerstvější titulky.

import { num, pct, signedPct, directionCs, sentimentCs } from './czech.js';
import { scoreText } from '../features/sentiment.js';

function dedupeNews(results, extra = [], limit = 30) {
  const seen = new Set();
  const out = [];
  for (const r of results) {
    if (r.error || !r.news?.headlines) continue;
    for (const h of r.news.headlines) {
      const key = (h.title || '').toLowerCase().slice(0, 80);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ ...h, symbol: r.symbol });
    }
  }
  for (const h of extra) {
    const key = (h.title || '').toLowerCase().slice(0, 80);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    let label = h.label;
    if (!label) {
      const s = scoreText(`${h.title}. ${h.summary || ''}`).score;
      label = s > 0.08 ? 'positive' : s < -0.08 ? 'negative' : 'neutral';
    }
    out.push({ ...h, symbol: h.symbol ?? 'CZ', label });
  }
  return out
    .sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0))
    .slice(0, limit);
}

export function buildBriefing({ results, summary, generatedAt, benchmarkSymbol, czechNews = [] }) {
  const ok = results.filter((r) => !r.error);
  const lines = [];

  const bench = ok.find((r) => r.symbol === benchmarkSymbol) || ok[0] || null;
  const breadth = ok.length
    ? Math.round((ok.filter((r) => (r.snapshot?.change1dPct ?? 0) > 0).length / ok.length) * 100)
    : null;

  if (bench) {
    lines.push({
      kind: 'market',
      text: `Trh: ${bench.symbol} ${signedPct((bench.snapshot.change1dPct ?? 0) / 100)} za poslední seanci, ` +
        `${breadth} % sledovaných titulů roste.`,
    });
  }

  // Český trh: index PX Yahoo neposkytuje, proto jde o průměr sledovaných titulů.
  const cz = ok.filter((r) => r.market === 'cz');
  if (cz.length) {
    const avg = cz.reduce((s, r) => s + (r.snapshot?.change1dPct ?? 0), 0) / cz.length / 100;
    const czBreadth = Math.round((cz.filter((r) => (r.snapshot?.change1dPct ?? 0) > 0).length / cz.length) * 100);
    lines.push({
      kind: 'market',
      text: `Český trh (průměr ${cz.length} titulů, bez indexu PX – ten Yahoo neposkytuje): ` +
        `${signedPct(avg)}, ${czBreadth} % titulů roste.`,
    });
  }

  lines.push({
    kind: 'signal',
    text: `Model dnes vidí ${summary.bullish} titulů směrem nahoru a ${summary.bearish} dolů, ` +
      `průměrná jistota ${pct(summary.averageConfidence)}.`,
  });

  const byProb = [...ok].sort((a, b) => b.prediction.probability - a.prediction.probability);
  const topUp = byProb[0];

  if (topUp) {
    lines.push({
      kind: 'bull',
      text: `Nejsilnější signál růstu: ${topUp.symbol} – P(růst) ${pct(topUp.prediction.probability)}, ` +
        `jistota ${pct(topUp.prediction.confidence)}.`,
    });
  }

  const byRisk = [...ok]
    .filter((r) => r.tail)
    .sort((a, b) => b.tail.probBigDrop - a.tail.probBigDrop);
  if (byRisk[0]) {
    lines.push({
      kind: 'risk',
      text: `Nejvyšší riziko prudkého pádu: ${byRisk[0].symbol} – P(pád ≥ ${pct(byRisk[0].tail.dropThreshold, 0)}) ` +
        `${pct(byRisk[0].tail.probBigDrop)} (${byRisk[0].tail.sampleSize} vzorků).`,
    });
  }

  const rated = ok.filter((r) => r.buffett?.score !== null && r.buffett?.available);
  const bestBuffett = rated.sort((a, b) => b.buffett.score - a.buffett.score)[0];
  if (bestBuffett) {
    lines.push({
      kind: 'buffett',
      text: `Nejvyšší Buffettovo skóre: ${bestBuffett.symbol} ${bestBuffett.buffett.score}/100 (${bestBuffett.buffett.rating}).`,
    });
  }

  const news = dedupeNews(ok, czechNews);
  if (news.length) {
    const pos = news.filter((h) => h.label === 'positive').length;
    const neg = news.filter((h) => h.label === 'negative').length;
    const mood = pos > neg ? 'pozitivní' : neg > pos ? 'negativní' : 'smíšené';
    lines.push({
      kind: 'news',
      text: `Zpravodaj: ${news.length} titulků, nálada ${mood} (${pos} pozitivních, ${neg} negativních).`,
    });
  }

  // Co dnes sledovat – konkrétní, odvozené z dat.
  const watch = [];
  for (const r of byProb.slice(0, 2)) {
    watch.push(`${r.symbol}: ${directionCs(r.prediction.direction)} ${pct(r.prediction.probability)} – ${(r.reasons?.pro ?? [])[0] ?? ''}`);
  }
  if (byRisk[0]) {
    watch.push(`${byRisk[0].symbol}: hlídat riziko pádu (${pct(byRisk[0].tail.probBigDrop)}), vysoká volatilita.`);
  }
  const worstNews = [...ok]
    .filter((r) => r.news && r.news.score < -0.12)
    .sort((a, b) => a.news.score - b.news.score)[0];
  if (worstNews) {
    watch.push(`${worstNews.symbol}: negativní titulky (skóre ${num(worstNews.news.score, 2)}).`);
  }

  const avgSentiment = ok.filter((r) => r.news).reduce((a, r) => a + r.news.score, 0) / (ok.length || 1);

  return {
    title: 'Denní zpravodaj',
    generatedAt,
    benchmarkSymbol,
    breadth,
    mood: avgSentiment > 0.1 ? 'positive' : avgSentiment < -0.1 ? 'negative' : 'neutral',
    moodCs: sentimentCs(avgSentiment > 0.1 ? 'positive' : avgSentiment < -0.1 ? 'negative' : 'neutral'),
    averageSentiment: Number(avgSentiment.toFixed(3)),
    lines,
    watch: watch.slice(0, 4),
    news,
  };
}
