// Minimal HTTP helpers: retries, timeouts, bounded concurrency.
// No external dependencies on purpose (npm is locked down on this machine).

export const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchText(url, { timeoutMs = 15000, retries = 3, headers = {} } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': DEFAULT_UA, Accept: '*/*', ...headers },
        signal: ac.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (e) {
      lastErr = e;
      if (attempt < retries) await sleep(400 * 2 ** attempt + Math.floor(Math.random() * 200));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`GET failed after ${retries + 1} attempts (${url}): ${lastErr?.message}`);
}

export async function fetchJson(url, opts) {
  const txt = await fetchText(url, opts);
  try {
    return JSON.parse(txt);
  } catch {
    throw new Error(`Invalid JSON from ${url}`);
  }
}

/** Run `fn` over items with at most `limit` in flight, preserving input order. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = cursor++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}
