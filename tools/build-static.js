// Vytvoří statickou verzi dashboardu pro GitHub Pages: vloží poslední sken
// přímo do HTML, takže stránka funguje bez serveru.
// Použití: node tools/build-static.js [data/last-scan.json] [dist]

import fs from 'node:fs/promises';
import path from 'node:path';

const dataFile = process.argv[2] || path.join('data', 'last-scan.json');
const outDir = process.argv[3] || 'dist';

const data = JSON.parse(await fs.readFile(dataFile, 'utf8'));
const html = await fs.readFile(path.join('public', 'index.html'), 'utf8');

// Zeštíhlení: UI nepoužívá equity křivku a stačí mu prvních pár titulků na titul.
const slim = structuredClone(data);
for (const r of slim.results ?? []) {
  if (r.backtest) delete r.backtest.equityCurve;
  if (r.news) {
    delete r.news.drivers;
    if (r.news.headlines) r.news.headlines = r.news.headlines.slice(0, 8);
  }
  if (r.model) delete r.model.weights;
}

const marker = '<script>\nconst state = {';
const idx = html.indexOf(marker);
if (idx < 0) throw new Error('V public/index.html chybí hlavní <script> blok.');

// </script> uvnitř dat by rozbil HTML – escapujeme.
const safeJson = JSON.stringify(slim).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const injection = `<script>window.__PROVISOR_DATA__ = ${safeJson};</script>\n\n`;

const out = html.slice(0, idx) + injection + html.slice(idx);

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, 'index.html'), out, 'utf8');
await fs.writeFile(path.join(outDir, '.nojekyll'), '', 'utf8');

const kb = (Buffer.byteLength(out) / 1024).toFixed(1);
console.log(`Statická stránka: ${path.join(outDir, 'index.html')} (${kb} kB)`);
console.log(`Titulů v datech: ${data.summary?.analyzed ?? '?'} | sken: ${data.summary?.generatedAt ?? '?'}`);
