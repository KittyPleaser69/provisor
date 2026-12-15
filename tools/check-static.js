// Ověří, že se statická stránka z dist/index.html opravdu vykreslí bez serveru:
// spustí oba <script> bloky v Node s minimální náhradou DOM a reálnými daty.
import fs from 'node:fs';

const html = fs.readFileSync('dist/index.html', 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
if (scripts.length !== 2) {
  console.error(`Očekávány 2 script bloky, nalezeno ${scripts.length}`);
  process.exit(1);
}

function element(id) {
  return {
    id,
    _html: '',
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    textContent: '',
    style: {},
    dataset: {},
    disabled: false,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    showModal() { this._open = true; },
    close() { this._open = false; },
  };
}

const els = new Map();
const document = {
  getElementById: (id) => {
    if (!els.has(id)) els.set(id, element(id));
    return els.get(id);
  },
  querySelectorAll: () => [],
  addEventListener() {},
};

const sandbox = { window: {}, document, setInterval: () => 0, setTimeout, console, Date, Math, JSON, Number, String, Array, Object, Boolean, Intl, parseFloat, parseInt, isNaN };
void sandbox;

const fn = new Function('window', 'document', 'setInterval', `${scripts[0]}\n${scripts[1]}\nreturn { render, state };`);
const api = fn(sandbox.window, document, () => 0);

await new Promise((r) => setTimeout(r, 50));

const problems = [];
if (!api.state.data) problems.push('state.data zůstalo prázdné – data se nenačetla');
for (const id of ['briefing', 'stats', 'list-buy', 'list-short', 'tbody', 'news', 'foot']) {
  const el = els.get(id);
  if (!el || !el._html) problems.push(`#${id} se nevykreslil`);
}
const tbody = els.get('tbody')?._html ?? '';
const rows = (tbody.match(/<tr/g) || []).length;
if (rows < 50) problems.push(`tabulka má jen ${rows} řádků`);
if ((els.get('list-buy')?._html ?? '').includes('Žádný kandidát')) problems.push('seznam koupi je prázdný');

if (problems.length) {
  for (const p of problems) console.error('CHYBA:', p);
  process.exit(1);
}

console.log(`statická stránka se vykreslila: ${rows} řádků tabulky, ${api.state.data.summary.analyzed} titulů`);
console.log('seznamy koupi/short i zpravodaj mají obsah');
