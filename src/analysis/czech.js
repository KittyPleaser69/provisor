// České popisky a formátování na jednom místě.

export const FEATURE_LABELS_CS = {
  ret_1d: '1denní výnos',
  ret_5d: '5denní výnos',
  ret_20d: '20denní výnos',
  sma20_dist: 'odchylka od SMA20',
  sma50_dist: 'odchylka od SMA50',
  sma20_sma50: 'SMA20 vs. SMA50',
  rsi14: 'RSI14',
  macd_hist: 'MACD histogram',
  atr_pct: 'ATR (% ceny)',
  volume_z20: 'objem vs. průměr',
  stoch20: 'stochastik 20',
  gap_pct: 'overnight gap',
  range_pct: 'denní rozpětí',
  dist_60d_high: 'vzdálenost od 60denního maxima',
};

export const na = '–';

export const num = (v, d = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? na : v.toFixed(d).replace('.', ',');

export const pct = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? na : `${num(v * 100, d)} %`);

export const signedPct = (v, d = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? na : `${v > 0 ? '+' : ''}${num(v * 100, d)} %`;

export const signedNum = (v, d = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? na : `${v > 0 ? '+' : ''}${num(v, d)}`;

export function money(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return na;
  const abs = Math.abs(v);
  if (abs >= 1e12) return `${num(v / 1e12, 2)} bil.`;
  if (abs >= 1e9) return `${num(v / 1e9, 2)} mld.`;
  if (abs >= 1e6) return `${num(v / 1e6, 2)} mil.`;
  return num(v, 0);
}

export function bigMoney(v, currency = 'USD') {
  if (v === null || v === undefined || !Number.isFinite(v)) return na;
  const abs = Math.abs(v);
  if (abs >= 1e12) return `${num(v / 1e12, 2)} bil. ${currency}`;
  if (abs >= 1e9) return `${num(v / 1e9, 1)} mld. ${currency}`;
  if (abs >= 1e6) return `${num(v / 1e6, 0)} mil. ${currency}`;
  return `${num(v, 0)} ${currency}`;
}

export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function dateCs(iso) {
  if (!iso) return na;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function timeAgoCs(iso) {
  if (!iso) return na;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return na;
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return 'právě teď';
  if (mins < 60) return `před ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `před ${hours} h`;
  const days = Math.round(hours / 24);
  return `před ${days} d`;
}

export const directionCs = (dir) => (dir === 'up' ? 'růst' : 'pokles');
export const sentimentCs = (label) =>
  label === 'positive' ? 'pozitivní' : label === 'negative' ? 'negativní' : 'neutrální';
export const typeCs = (type) => (type === 'fund' ? 'fond / ETF' : 'akcie');
