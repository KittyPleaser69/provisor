// Rychlá kontrola jednoho titulu: node tools/inspect-symbol.js AAPL stock
import { loadConfig, analyzeSymbol } from '../src/predict.js';
import { buildRecommendations } from '../src/analysis/recommend.js';
import { pct, num } from '../src/analysis/czech.js';

const symbol = process.argv[2] || 'AAPL';
const type = process.argv[3] === 'fund' ? 'fund' : 'stock';

const cfg = await loadConfig();
const r = await analyzeSymbol(symbol, cfg, { type, sector: null });

console.log(`\n${r.symbol} (${r.type})  ${r.price} ${r.currency}  as of ${r.asOf}`);
console.log(`P(růst) ${pct(r.prediction.probability)}  směr ${r.prediction.direction}  jistota ${pct(r.prediction.confidence)}`);
console.log(`Riziko pádu ≥2 %: ${r.tail ? pct(r.tail.probBigDrop) + ` (n=${r.tail.sampleSize})` : 'n/a'}`);
console.log(`Buffett: ${r.buffett.score ?? 'n/a'}/100 – ${r.buffett.rating}`);
console.log('\nPro růst:');
for (const p of r.reasons.pro) console.log('  +', p);
console.log('Proti růstu:');
for (const p of r.reasons.proti) console.log('  -', p);
console.log('Rizika:');
for (const p of r.reasons.rizika) console.log('  !', p);
console.log('\nBuffettovy položky:');
for (const i of r.buffett.items) console.log(`  ${i.pass === true ? '✓' : i.pass === false ? '✗' : '·'} ${i.label}: ${i.value} (práh ${i.threshold}, váha ${i.weight})`);

const rec = buildRecommendations([r], { minProbability: 0.5, maxPerSide: 5 });
console.log(`\nDoporučení: koupit ${rec.buy.length}, shortovat ${rec.short.length}`);
if (rec.buy[0]) console.log('  BUY ', rec.buy[0].symbol, rec.buy[0].score, rec.buy[0].tier, rec.buy[0].why[0]);
if (rec.short[0]) console.log('  SHORT', rec.short[0].symbol, rec.short[0].score, rec.short[0].tier, rec.short[0].why[0]);
console.log('');
