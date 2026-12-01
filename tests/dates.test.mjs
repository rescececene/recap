import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTakeoutDate } from '../src/takeout/dates.js';

test('korean format', () => {
  assert.equal(parseTakeoutDate('2026. 11. 30. 오후 11:42:05 KST'), Date.UTC(2026, 10, 30, 14, 42, 5));
  assert.equal(parseTakeoutDate('2026. 1. 1. 오전 12:05:00 KST'), Date.UTC(2025, 11, 31, 15, 5, 0));
  assert.equal(parseTakeoutDate('2026. 6. 1. 오후 12:00:00 KST'), Date.UTC(2026, 5, 1, 3, 0, 0));
});
test('english format and zones', () => {
  assert.equal(parseTakeoutDate('Nov 30, 2026, 11:42:05\u202fPM KST'), Date.UTC(2026, 10, 30, 14, 42, 5));
  assert.equal(parseTakeoutDate('Nov 30, 2026, 2:42:05 PM UTC'), Date.UTC(2026, 10, 30, 14, 42, 5));
  assert.equal(parseTakeoutDate('Nov 30, 2026, 6:42:05 AM PST'), Date.UTC(2026, 10, 30, 14, 42, 5));
  assert.equal(parseTakeoutDate('Nov 30, 2026, 9:42:05 AM EDT'), Date.UTC(2026, 10, 30, 13, 42, 5));
  assert.equal(parseTakeoutDate('Nov 30, 2026, 3:42:05 PM CET'), Date.UTC(2026, 10, 30, 14, 42, 5));
  assert.equal(parseTakeoutDate('Nov 30, 2026, 4:42:05 PM CEST'), Date.UTC(2026, 10, 30, 14, 42, 5));
  assert.equal(parseTakeoutDate('Nov 30, 2026, 7:12:05 PM GMT+5:30'), Date.UTC(2026, 10, 30, 13, 42, 5));
  assert.equal(parseTakeoutDate('Nov 30, 2026, 11:42:05 PM GMT+9'), Date.UTC(2026, 10, 30, 14, 42, 5));
});
test('missing tz is KST; unknown is null', () => {
  assert.equal(parseTakeoutDate('2026. 11. 30. 오후 11:42:05'), Date.UTC(2026, 10, 30, 14, 42, 5));
  assert.equal(parseTakeoutDate('30.11.2026, 23:42:05 MEZ'), null);
  assert.equal(parseTakeoutDate('hello'), null);
});
