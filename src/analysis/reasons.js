// České odůvodnění pravděpodobnosti. Každý bod vychází z konkrétního čísla
// (faktor modelu, technický indikátor, titulky, historická četnost) – nic není
// "vycucané z prstu", aby se dalo dohledat a zkontrolovat.

import { FEATURE_NAMES } from '../features/technical.js';
import { cap, num, pct, signedNum, signedPct } from './czech.js';

const idx = (name) => FEATURE_NAMES.indexOf(name);

function describe(name, x) {
  const v = x[idx(name)];
  switch (name) {
    case 'ret_1d':
      return `1denní výnos ${signedPct(v)}`;
    case 'ret_5d':
      return `5denní výnos ${signedPct(v)}`;
    case 'ret_20d':
      return `20denní výnos ${signedPct(v)}`;
    case 'sma20_dist':
      return `cena ${signedPct(v)} od SMA20`;
    case 'sma50_dist':
      return `cena ${signedPct(v)} od SMA50`;
    case 'sma20_sma50':
      return `SMA20 ${signedPct(v)} vůči SMA50`;
    case 'rsi14':
      return `RSI14 ${num(v * 50 + 50, 0)}`;
    case 'macd_hist':
      return `MACD histogram ${signedNum(v * 100, 2)} % ceny`;
    case 'atr_pct':
      return `ATR ${pct(v)} ceny`;
    case 'volume_z20':
      return `objem ${signedNum(v, 2)} σ od průměru`;
    case 'stoch20':
      return `stochastik ${num((v + 0.5) * 100, 0)}`;
    case 'gap_pct':
      return `overnight gap ${signedPct(v)}`;
    case 'range_pct':
      return `denní rozpětí ${pct(v)}`;
    case 'dist_60d_high':
      return `cena ${signedPct(v)} od 60denního maxima`;
    default:
      return `${name} ${signedNum(v)}`;
  }
}

/**
 * @returns {{pro: string[], proti: string[], rizika: string[]}}
 */
export function buildReasons({ x, contributions = [], snapshot, news, tail }) {
  const pro = [];
  const proti = [];
  const rizika = [];

  const rsi = x[idx('rsi14')] * 50 + 50;
  const ret20 = x[idx('ret_20d')];
  const sma50 = x[idx('sma50_dist')];
  const gap = x[idx('gap_pct')];
  const volZ = x[idx('volume_z20')];
  const atr = x[idx('atr_pct')];
  const dist60 = x[idx('dist_60d_high')];
  const ret1 = x[idx('ret_1d')];

  // 1) Nejsilnější faktory samotného modelu (vysvětlitelné log-odds).
  const usedFeat = new Set();
  const ordered = [...contributions].sort((a, b) => Math.abs(b.logOdds) - Math.abs(a.logOdds));
  for (const c of ordered) {
    if (Math.abs(c.logOdds) < 0.08) continue;
    usedFeat.add(c.feature);
    const text =
      `${cap(describe(c.feature, x))} → příspěvek ${signedNum(c.logOdds)} log-odds ` +
      `(${c.logOdds > 0 ? 'pro růst' : 'proti růstu'}).`;
    (c.logOdds > 0 ? pro : proti).push(text);
    if (pro.length + proti.length >= 6) break;
  }

  // 2) Klasická technická pravidla – jen k faktorům, které model nezmínil.
  if (rsi > 70) proti.push(`RSI14 ${num(rsi, 0)} – překoupený trh, zvýšené riziko korekce.`);
  if (rsi < 30) pro.push(`RSI14 ${num(rsi, 0)} – přeprodaný trh, prostor k odrazu.`);
  if (ret20 > 0.05 && !usedFeat.has('ret_20d')) pro.push(`Za 20 seancí ${signedPct(ret20)} – silný trend.`);
  if (ret20 < -0.05 && !usedFeat.has('ret_20d')) proti.push(`Za 20 seancí ${signedPct(ret20)} – klesající trend.`);
  if (sma50 > 0.02 && !usedFeat.has('sma50_dist')) {
    pro.push(`Cena ${signedPct(sma50)} nad SMA50 – rostoucí střednědobý trend.`);
  }
  if (sma50 < -0.02 && !usedFeat.has('sma50_dist')) {
    proti.push(`Cena ${signedPct(sma50)} pod SMA50 – střednědobý trend dolů.`);
  }
  if (gap > 0.015) pro.push(`Otevřelo se ${signedPct(gap)} výš – pozitivní reakce na zprávy.`);
  if (gap < -0.015) proti.push(`Otevřelo se ${signedPct(gap)} níž – negativní reakce na zprávy.`);
  if (dist60 < -0.1 && !usedFeat.has('dist_60d_high')) {
    proti.push(`Cena ${signedPct(dist60)} pod 60denním maximem.`);
  }
  if (volZ > 1.5 && !usedFeat.has('volume_z20')) {
    (ret1 > 0 ? pro : proti).push(`Objem ${signedNum(volZ, 2)} σ nad průměrem – neobvyklá aktivita.`);
  }

  // 3) Titulky.
  if (news && news.score > 0.12) {
    pro.push(`Titulky převažují pozitivně (skóre ${signedNum(news.score, 2)}, ${news.items} článků).`);
  } else if (news && news.score < -0.12) {
    proti.push(`Titulky převažují negativně (skóre ${signedNum(news.score, 2)}, ${news.items} článků).`);
  }

  // 4) Rizika.
  if (tail) {
    rizika.push(
      `P(pád ≥ ${pct(tail.dropThreshold, 0)}) = ${pct(tail.probBigDrop)} – ` +
        `${tail.sampleSize} historických seancí ve stejném pásmu volatility.`,
    );
    rizika.push(`P(růst ≥ ${pct(tail.dropThreshold, 0)}) = ${pct(tail.probBigRise)}.`);
  }
  if (atr > 0.035) rizika.push(`Nadprůměrná volatilita: ATR ${pct(atr)} ceny.`);
  if (snapshot && Number.isFinite(snapshot.rsi14) && snapshot.rsi14 > 75) {
    rizika.push('RSI vysoko nad 70 – krátkodobé přehřátí.');
  }

  const trim = (list) => [...new Set(list)].slice(0, 5);

  return {
    pro: trim(pro).length
      ? trim(pro)
      : ['Bez výrazných býčích signálů – model se opírá o celkový trend a zprávy.'],
    proti: trim(proti).length
      ? trim(proti)
      : ['Bez výrazných medvědích signálů v technických ukazatelích.'],
    rizika: trim(rizika),
  };
}

export function oneLineSummary({ direction, probability, reasons }) {
  const first = direction === 'up' ? reasons.pro[0] : reasons.proti[0];
  return `${direction === 'up' ? 'Růst' : 'Pokles'} s pravděpodobností ${pct(probability)} – ${first}`;
}
