import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatTime, localClock } from '../src/time.js';

test('times of day in the timezone of the instance', () => {
  const instant = Date.parse('2026-12-01T08:30:00Z');
  assert.equal(formatTime(instant, 'Europe/Helsinki'), '10:30');
  assert.equal(formatTime(instant, 'Europe/Paris'), '09:30');
  assert.equal(formatTime(null, 'Europe/Helsinki'), '');
  assert.deepEqual(localClock(instant, 'Europe/Helsinki'), { date: '2026-12-01', minutes: 630 });
  // Summer time in Helsinki: UTC+3.
  assert.equal(formatTime(Date.parse('2026-07-01T08:30:00Z'), 'Europe/Helsinki'), '11:30');
});
