// US equity market session check, timezone-correct regardless of local clock.

const ET = 'America/New_York';

export function etParts(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: ET,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const out = {};
  for (const p of fmt.formatToParts(now)) out[p.type] = p.value;
  return out;
}

/** Regular session only: Mon–Fri 09:30–16:00 New York time. */
export function isUsMarketOpen(now = new Date()) {
  const { weekday, hour, minute } = etParts(now);
  if (!['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(weekday)) return false;
  const minutes = Number(hour) * 60 + Number(minute);
  return minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}

/** Seconds until the next regular session open (approximate, for messaging). */
export function nextOpenDescription(now = new Date()) {
  const { weekday, hour, minute } = etParts(now);
  const minutes = Number(hour) * 60 + Number(minute);
  if (['Sat', 'Sun'].includes(weekday)) return 'Monday 09:30 ET';
  if (minutes < 570) return 'today 09:30 ET';
  if (weekday === 'Fri') return 'Monday 09:30 ET';
  return 'the next weekday 09:30 ET';
}
