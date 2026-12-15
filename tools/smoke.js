// Smoke test serveru. Použití: node tools/smoke.js [port]
import { sleep } from '../src/util/http.js';

const port = Number(process.argv[2] || 8787);
const base = `http://127.0.0.1:${port}`;

async function waitUp() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error('server nenaběhl');
}

const checks = [];
const check = (name, ok, note = '') => {
  checks.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? '  — ' + note : ''}`);
};

await waitUp();

const home = await fetch(`${base}/`);
check('GET / vrací HTML', home.ok && (home.headers.get('content-type') || '').includes('text/html'));

const health = await fetch(`${base}/api/health`);
const healthJson = await health.json();
check('GET /api/health', health.ok && healthJson.ok === true);

const status0 = await (await fetch(`${base}/api/status`)).json();
check('GET /api/status', typeof status0.running === 'boolean');

const scan = await fetch(`${base}/api/scan`);
const scanJson = await scan.json();
check('GET /api/scan odpovídá', scan.ok || scan.status === 202);

// Pokud sken běží, počkáme na dokončení.
let tries = 0;
let st = await (await fetch(`${base}/api/status`)).json();
while (st.running && tries < 240) {
  await sleep(2000);
  st = await (await fetch(`${base}/api/status`)).json();
  tries++;
}
check('sken dokončen', !st.running, `${st.done}/${st.total}`);

const last = await fetch(`${base}/api/last`);
const lastJson = await last.json();
const results = lastJson.results || [];
check('GET /api/last má výsledky', last.ok && Array.isArray(results) && results.length > 10, `${results.length} titulů`);

const ok = results.filter((r) => !r.error);
check('více než 90 % titulů analyzováno', ok.length / results.length > 0.9, `${ok.length}/${results.length}`);

check(
  'predikce a doporučení jsou konzistentní',
  ok.every(
    (r) =>
      Number.isFinite(r.prediction.probability) &&
      r.prediction.probability >= 0 &&
      r.prediction.probability <= 1 &&
      (typeof r.buffett?.score === 'number' || r.buffett?.score === null),
  ),
);

const rec = lastJson.recommendations;
check('doporučení obsahují koupi i short', Array.isArray(rec?.buy) && Array.isArray(rec?.short), `koupit ${rec?.buy?.length}, short ${rec?.short?.length}`);
check('každé doporučení má důvod', [...(rec?.buy || []), ...(rec?.short || [])].every((c) => c.why.length > 0));

check('briefing má řádky', Array.isArray(lastJson.briefing?.lines) && lastJson.briefing.lines.length > 0);

const missing = await fetch(`${base}/api/nope`);
check('neznámé API → 404', missing.status === 404);

const trav = await fetch(`${base}/../config.json`);
const travText = await trav.text();
check('path traversal blokován', trav.status === 403 || !travText.includes('universeFile'));

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} kontrol prošlo`);
process.exit(failed ? 1 : 0);
