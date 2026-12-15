// Měření jednotlivých endpointů: node tools/timing.js [N]
import { performance } from 'node:perf_hooks';
import { getChart, getNews } from '../src/data/yahoo.js';
import { getFundamentals } from '../src/features/fundamentals.js';

const N = Number(process.argv[2] || 6);
const symbols = ['AAPL', 'MSFT', 'KO', 'JPM', 'XOM', 'NEE', 'SPY', 'GLD'].slice(0, N);

const time = async (label, fn) => {
  const t0 = performance.now();
  try {
    const r = await fn();
    const ms = Math.round(performance.now() - t0);
    const size = Array.isArray(r) ? r.length : r ? 'ok' : 'null';
    console.log(`${label.padEnd(28)} ${String(ms).padStart(7)} ms  ${size}`);
    return ms;
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    console.log(`${label.padEnd(28)} ${String(ms).padStart(7)} ms  CHYBA: ${e.message.slice(0, 80)}`);
    return ms;
  }
};

const totals = { chart: 0, news: 0, fund: 0 };
for (const s of symbols) {
  console.log(`\n${s}`);
  totals.chart += await time('  graf (5 let)', () => getChart(s, { range: '5y' }));
  totals.news += await time('  zprávy (RSS)', () => getNews(s));
  if (!['SPY', 'GLD'].includes(s)) totals.fund += await time('  fundamenty', () => getFundamentals(s));
}
console.log('\nSoučty (ms):', totals);
