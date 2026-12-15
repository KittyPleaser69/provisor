// Statické kontroly dashboardu: syntaxe JS, potřebné DOM prvky, funkce.
import fs from 'node:fs';

const html = fs.readFileSync('public/index.html', 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) {
  console.error('chybí <script> blok');
  process.exit(1);
}
try {
  new Function(m[1]);
  console.log('dashboard JS: syntaxe OK');
} catch (e) {
  console.error('dashboard JS CHYBA SYNTAXE:', e.message);
  process.exit(1);
}

const ids = ['stats', 'tbody', 'stamp', 'refresh', 'banners', 'foot', 'briefing', 'list-buy', 'list-short', 'news', 'detail', 'progress', 'marketfilter'];
const missing = ids.filter((id) => !html.includes(`id="${id}"`));
if (missing.length) {
  console.error('chybí DOM id:', missing.join(', '));
  process.exit(1);
}
console.log('dashboard DOM id: OK');

for (const fn of ['render', 'boot', 'openDetail', 'renderTable', 'renderRecs', 'renderNews']) {
  if (!m[1].includes(`function ${fn}`)) {
    console.error(`chybí funkce: ${fn}`);
    process.exit(1);
  }
}
console.log('dashboard funkce: OK');

const czech = ['Doporučení', 'Ke koupi', 'Ke shortu', 'Zpravodaj', 'Buffett'];
const chybi = czech.filter((w) => !html.includes(w));
if (chybi.length) {
  console.error('chybí české sekce:', chybi.join(', '));
  process.exit(1);
}
console.log('české rozhraní: OK');
