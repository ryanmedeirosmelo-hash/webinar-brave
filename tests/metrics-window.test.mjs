import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metricsWindowStart, windowCovers } from '../src/lib/metrics-window.ts';

const DAY = 86_400_000;
const now = Date.UTC(2026, 10, 29, 22, 0, 0);

test('window starts two days before the selected period', () => {
  assert.equal(metricsWindowStart('30', '', now), now - 32 * DAY);
  assert.equal(metricsWindowStart('7', '', now), now - 9 * DAY);
  assert.equal(metricsWindowStart('all', '', now), 0);
});

test('custom start date narrows the window, never widens it past the period', () => {
  assert.equal(metricsWindowStart('all', '2026-11-01', now), Date.UTC(2026, 10, 1) - 2 * DAY);
  assert.equal(metricsWindowStart('7', '2026-01-01', now), now - 9 * DAY);
});

test('loaded data covers smaller periods, not larger ones', () => {
  const thirty = metricsWindowStart('30', '', now);
  assert.equal(windowCovers(thirty, metricsWindowStart('7', '', now)), true);
  assert.equal(windowCovers(thirty, metricsWindowStart('90', '', now)), false);
  assert.equal(windowCovers(thirty, 0), false);
  assert.equal(windowCovers(0, thirty), true);
});
