// České noviny: finanční a ekonomické RSS kanály (Ekonomický deník, E15,
// iRozhlas, CzechCrunch, Seznam Zprávy). Bez API klíče.
// Zprávy se přiřazují k titulům podle názvů firem (aliases v universe.json).

import { fetchText, mapLimit } from '../util/http.js';
import { parseFeed } from '../util/rss.js';
import { cached } from './cache.js';

export async function getCzechNews(feeds, { ttlMs = 30 * 60 * 1000, maxAgeDays = 14 } = {}) {
  const key = 'czech-news:' + feeds.map((f) => f.url).join('|');
  return cached(key, ttlMs, async () => {
    const lists = await mapLimit(feeds, 3, async (feed) => {
      try {
        const xml = await fetchText(feed.url, { timeoutMs: 12000, retries: 2 });
        return parseFeed(xml).map((item) => ({ ...item, source: feed.name }));
      } catch {
        return []; // jeden nedostupný zdroj nesmí shodit celý sken
      }
    });
    const cutoff = Date.now() - maxAgeDays * 86400000;
    return lists
      .flat()
      .filter((it) => !it.publishedAt || Date.parse(it.publishedAt) >= cutoff)
      .sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
  });
}

/** Odstraní diakritiku a sjednotí velikost písmen pro porovnávání. */
export function normalizeForMatch(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Zda titulek zmiňuje daný titul (podle názvů firmy). */
export function matchesAliases(item, aliases) {
  if (!aliases || !aliases.length) return false;
  const text = normalizeForMatch(`${item.title} ${item.summary || ''}`);
  return aliases.some((alias) => {
    const a = normalizeForMatch(alias).trim();
    if (!a) return false;
    return new RegExp(`(^|[^a-z0-9])${escapeRe(a)}([^a-z0-9]|$)`).test(text);
  });
}
