import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cached, writeCache } from '../src/data/cache.js';

test('cached returns fresh values without calling the producer twice', async () => {
  const name = `test:fresh:${Date.now()}`;
  let calls = 0;
  const a = await cached(name, 60_000, async () => ({ v: ++calls }));
  const b = await cached(name, 60_000, async () => ({ v: ++calls }));
  assert.deepEqual(a, { v: 1 });
  assert.deepEqual(b, { v: 1 });
  assert.equal(calls, 1);
});

test('cached falls back to a stale value when the upstream fails', async () => {
  const name = `test:stale:${Date.now()}`;
  await writeCache(name, { v: 42 });
  const v = await cached(name, -1, async () => {
    throw new Error('upstream 429');
  });
  assert.deepEqual(v, { v: 42 });
});

test('cached rethrows when there is nothing to fall back to', async () => {
  await assert.rejects(
    cached(`test:none:${Date.now()}`, -1, async () => {
      throw new Error('boom');
    }),
    /boom/,
  );
});
