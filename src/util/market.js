// Obchodní hodiny: US akcie (New York) i český trh (Praha).
// Vždy v časovém pásmu burzy, ne podle místního času počítače.

const US = 'America/New_York';
const CZ = 'Europe/Prague';

function parts(now, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const out = {};
  for (const p of fmt.formatToParts(now)) out[p.type] = p.value;
  return out;
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const minutesOf = ({ hour, minute }) => {
  const h = Number(hour) % 24;
  return h * 60 + Number(minute);
};

export function etParts(now = new Date()) {
  return parts(now, US);
}

/** Pravidelná seance amerických akcií: po–pá 09:30–16:00 New York. */
export function isUsMarketOpen(now = new Date()) {
  const p = parts(now, US);
  if (!WEEK.includes(p.weekday)) return false;
  const m = minutesOf(p);
  return m >= 9 * 60 + 30 && m < 16 * 60;
}

/** Pravidelná seance pražské burzy (PSE): po–pá 09:00–16:20 Praha. */
export function isPragueMarketOpen(now = new Date()) {
  const p = parts(now, CZ);
  if (!WEEK.includes(p.weekday)) return false;
  const m = minutesOf(p);
  return m >= 9 * 60 && m < 16 * 60 + 20;
}

export function isAnyMarketOpen(now = new Date()) {
  return isUsMarketOpen(now) || isPragueMarketOpen(now);
}

/** Slovní popis nejbližšího otevření (přibližný, pro výpis v logu). */
export function nextOpenDescription(now = new Date()) {
  const { weekday, hour, minute } = parts(now, US);
  const minutes = minutesOf({ hour, minute });
  if (['Sat', 'Sun'].includes(weekday)) return 'v pondělí 09:30 ET';
  if (minutes < 570) return 'dnes 09:30 ET';
  if (weekday === 'Fri') return 'v pondělí 09:30 ET';
  return 'příští pracovní den 09:30 ET';
}

export function nextPragueOpenDescription(now = new Date()) {
  const { weekday, hour, minute } = parts(now, CZ);
  const minutes = minutesOf({ hour, minute });
  if (['Sat', 'Sun'].includes(weekday)) return 'v pondělí 09:00 SEČ';
  if (minutes < 540) return 'dnes 09:00 SEČ';
  if (weekday === 'Fri') return 'v pondělí 09:00 SEČ';
  return 'příští pracovní den 09:00 SEČ';
}
