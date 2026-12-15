import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUsMarketOpen, nextOpenDescription } from '../src/util/market.js';

// 2026-12-14 is a Monday. Times below are New York local (EST, UTC-5).
const at = (iso) => new Date(iso);

test('open during a weekday regular session', () => {
  assert.equal(isUsMarketOpen(at('2026-12-14T10:00:00-05:00')), true);
  assert.equal(isUsMarketOpen(at('2026-12-14T09:30:00-05:00')), true);
  assert.equal(isUsMarketOpen(at('2026-12-14T15:59:00-05:00')), true);
});

test('closed before the open, at the close, and overnight', () => {
  assert.equal(isUsMarketOpen(at('2026-12-14T09:29:00-05:00')), false);
  assert.equal(isUsMarketOpen(at('2026-12-14T16:00:00-05:00')), false);
  assert.equal(isUsMarketOpen(at('2026-12-14T22:00:00-05:00')), false);
  assert.equal(isUsMarketOpen(at('2026-12-14T03:00:00-05:00')), false);
});

test('closed on weekends', () => {
  assert.equal(isUsMarketOpen(at('2026-12-12T12:00:00-05:00')), false); // Saturday
  assert.equal(isUsMarketOpen(at('2026-12-13T12:00:00-05:00')), false); // Sunday
});

test('weekday open is evaluated in New York time, not local time', () => {
  // 15:00 UTC on a Monday is 10:00 in New York (open) but 16:00 in Prague.
  assert.equal(isUsMarketOpen(at('2026-12-14T15:00:00Z')), true);
});

test('next-open description never returns empty text', () => {
  for (const iso of [
    '2026-12-12T12:00:00-05:00',
    '2026-12-14T08:00:00-05:00',
    '2026-12-14T18:00:00-05:00',
    '2026-12-18T18:00:00-05:00',
  ]) {
    const d = nextOpenDescription(at(iso));
    assert.equal(typeof d, 'string');
    assert.ok(d.length > 3);
  }
});
