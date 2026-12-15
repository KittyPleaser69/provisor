// Tiny on-disk JSON cache so repeat scans are fast and gentle on the data source.

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const CACHE_DIR = path.resolve('.cache');

function keyFor(name) {
  const h = crypto.createHash('sha1').update(name).digest('hex').slice(0, 16);
  return path.join(CACHE_DIR, `${h}.json`);
}

export async function readCache(name, ttlMs) {
  try {
    const raw = await fs.readFile(keyFor(name), 'utf8');
    const entry = JSON.parse(raw);
    if (entry.name !== name) return null;
    if (Date.now() - entry.savedAt > ttlMs) return null;
    return entry.value;
  } catch {
    return null;
  }
}

export async function writeCache(name, value) {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(keyFor(name), JSON.stringify({ name, savedAt: Date.now(), value }));
  } catch {
    // Cache is an optimisation only; never fail a scan because of it.
  }
}

export async function cached(name, ttlMs, producer) {
  const hit = await readCache(name, ttlMs);
  if (hit !== null) return hit;
  try {
    const value = await producer();
    await writeCache(name, value);
    return value;
  } catch (e) {
    // If the upstream is rate-limiting or flaky, prefer slightly old data over
    // no data. Every payload carries its own `asOf`/timestamp, so staleness stays visible.
    const stale = await readCache(name, Infinity);
    if (stale !== null) return stale;
    throw e;
  }
}
