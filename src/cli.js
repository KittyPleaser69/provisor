#!/usr/bin/env node
// Příkazová řádka – celé rozhraní v češtině.

import { loadConfig, loadUniverse, scan, saveScan, DISCLAIMER } from './predict.js';
import { getChart } from './data/yahoo.js';
import { buildFeatureRows, FEATURE_NAMES } from './features/technical.js';
import { walkForward } from './model/backtest.js';
import { isAnyMarketOpen, nextOpenDescription, nextPragueOpenDescription } from './util/market.js';
import { num, pct, dateCs, timeAgoCs } from './analysis/czech.js';

const args = process.argv.slice(2);
const command = args[0] || 'scan';
const hasFlag = (name) => args.includes(`--${name}`);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};

const pad = (s, n) => String(s ?? '').padEnd(n).slice(0, n);
const padL = (s, n) => String(s ?? '').padStart(n).slice(0, n);
const trunc = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

function printBriefing(result) {
  const { summary, briefing } = result;
  console.log('');
  console.log(`  PROVISOR – ${briefing.title.toUpperCase()}   ${dateCs(briefing.generatedAt)}`);
  console.log('  ' + '='.repeat(100));
  for (const line of briefing.lines) console.log(`  • ${line.text}`);
  if (briefing.watch.length) {
    console.log('\n  CO DNES SLEDOVAT');
    for (const w of briefing.watch) console.log(`   – ${trunc(w, 110)}`);
  }
  console.log('\n  ' + '-'.repeat(100));
  console.log(
    `  Titulů: ${summary.analyzed}/${summary.symbols} (${summary.stocks} akcií, ${summary.funds} fondů, z toho ${summary.czech ?? 0} českých)   ` +
      `Býčí: ${summary.bullish}   Medvědí: ${summary.bearish}   ` +
      `Ø jistota: ${pct(summary.averageConfidence)}   Ø přesnost: ${pct(summary.averageBacktestAccuracy)}   ` +
      `Ø převaha: ${pct(summary.averageBacktestEdge)}`,
  );
  console.log('  ' + '-'.repeat(100));
}

function printSide(list, title, side) {
  console.log(`\n  ${title}`);
  if (!list.length) {
    console.log('   (žádný kandidát nad prahem pravděpodobnosti)');
    return;
  }
  console.log(
    `  ${pad('#', 3)}${pad('SYMBOL', 8)}${pad('SEKTOR', 20)}${padL('CENA', 10)}${padL(side === 'long' ? 'P(RŮST)' : 'P(PÁD)', 9)}${padL('SKÓRE', 7)}${padL('TŘ', 4)}  DŮVOD`,
  );
  list.forEach((c, i) => {
    const color = side === 'long' ? '+' : '-';
    console.log(
      `  ${pad(i + 1, 3)}${pad(c.symbol, 8)}${pad(trunc((c.market === 'cz' ? 'CZ · ' : '') + (c.sector ?? ''), 20), 20)}${padL(num(c.price, 2), 10)}` +
        `${padL(pct(c.probability, 1), 9)}${padL(c.score, 7)}${padL(c.tier, 4)}  ${color} ${trunc(c.why[0] ?? '', 52)}`,
    );
  });
}

function printRecommendations(result) {
  const rec = result.recommendations;
  printSide(rec.buy, 'KE KOUPI (kandidáti k prověření, nikoli pokyn)', 'long');
  printSide(rec.short, 'KE SHORTU (kandidáti k prověření, nikoli pokyn)', 'short');
  if (rec.warning) console.log(`\n  ! ${rec.warning}`);
  console.log(`\n  ${rec.note}`);
  console.log(`  ${DISCLAIMER}\n`);
}

async function runScan() {
  const cfg = await loadConfig();
  const universe = await loadUniverse(cfg);
  process.stdout.write(`\n  Skenuji ${universe.length} titulů (akcie + fondy)…\n`);
  let last = 0;
  const result = await scan(cfg, {
    onProgress: ({ done, total }) => {
      if (done - last >= 10 || done === total) {
        last = done;
        process.stdout.write(`    ${done}/${total}\n`);
      }
    },
  });
  const file = await saveScan(result);
  printBriefing(result);
  printRecommendations(result);
  console.log(`  Uloženo → ${file}\n`);
  return result;
}

async function runBacktest() {
  const cfg = await loadConfig();
  const universe = await loadUniverse(cfg);
  console.log(`\n  Walk-forward validace (${universe.length} titulů, model se přeučuje před každým testovacím dnem)\n`);
  for (const entry of universe) {
    try {
      const chart = await getChart(entry.symbol, { range: cfg.historyRange });
      const rows = buildFeatureRows(chart.bars).filter((r) => r.y !== null);
      const bt = walkForward(rows, {
        ...cfg.model,
        featureNames: FEATURE_NAMES,
        momentumFeatureIndex: FEATURE_NAMES.indexOf('ret_5d'),
      });
      const m = bt.metrics;
      console.log(
        `  ${pad(entry.symbol, 7)} ${bt.from} → ${bt.to}  n=${padL(bt.n, 4)}  ` +
          `přesnost ${pct(m.accuracy)}  základ ${pct(m.baseRate)}  převaha ${pct(m.edgeVsMajority)}  AUC ${m.auc ?? '–'}`,
      );
    } catch (e) {
      console.log(`  ${pad(entry.symbol, 7)}  ! ${e.message}`);
    }
  }
  console.log(`\n  ${DISCLAIMER}\n`);
}

async function runScanIfOpen() {
  if (!isAnyMarketOpen()) {
    const now = new Date().toISOString();
    console.log(
      `[${now}] trhy uzavřeny – přeskakuji (New York otevírá ${nextOpenDescription()}, Praha ${nextPragueOpenDescription()})`,
    );
    return;
  }
  await runScan();
}

async function runWatch() {
  const cfg = await loadConfig();
  const minutes = Number(flag('interval', cfg.scanIntervalMinutes));
  console.log(`  Sleduji trh každých ${minutes} min. Ctrl+C ukončí.`);
  process.on('SIGINT', () => {
    console.log('\n  ukončeno.');
    process.exit(0);
  });
  for (;;) {
    try {
      await runScan();
    } catch (e) {
      console.error(`  sken selhal: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, minutes * 60 * 1000));
  }
}

async function runServe() {
  const { startServer } = await import('./server.js');
  const cfg = await loadConfig();
  startServer(cfg, Number(flag('port', cfg.server.port)));
}

async function runStatus() {
  try {
    const raw = await import('node:fs/promises').then((fs) =>
      fs.readFile(new URL('../data/last-scan.json', import.meta.url), 'utf8'),
    );
    const d = JSON.parse(raw);
    printBriefing(d);
    printRecommendations(d);
    console.log(`  Poslední sken: ${timeAgoCs(d.summary.generatedAt)}\n`);
  } catch {
    console.log('\n  Zatím žádný uložený sken. Spusťte: node src/cli.js scan\n');
  }
}

const commands = {
  scan: runScan,
  backtest: runBacktest,
  serve: runServe,
  watch: runWatch,
  'scan-if-open': runScanIfOpen,
  status: runStatus,
};

if (!commands[command]) {
  console.log(`  použití: node src/cli.js <${Object.keys(commands).join('|')}> [--interval=15] [--port=8787]`);
  process.exit(1);
}

commands[command]().catch((e) => {
  console.error(`\n  chyba: ${e.message}\n`);
  process.exit(1);
});
