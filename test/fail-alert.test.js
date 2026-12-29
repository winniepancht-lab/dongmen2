// 來源偶爾抓不到不通知；連續 3 小時才通知，之後每 24 小時一次
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { failState } from '../scripts/update.js';

const H = 3600000, T = Date.parse('2026-12-28T00:00:00Z');
const run = (hours) => {
  let prev = { state: 'ok' }; const alerts = [];
  for (const h of hours) { prev = { state: 'error', ...failState(prev, T + h * H) }; if (prev.alert) alerts.push(h); }
  return alerts;
};
test('只壞一兩次不通知', () => assert.deepEqual(run([0, 1, 2]), []));
test('連續壞 3 小時通知一次，24 小時後再提醒', () => assert.deepEqual(run([...Array(30).keys()]), [3, 27]));
test('中間好過就重新計算', () => {
  const s = failState({ state: 'ok', since: new Date(T).toISOString() }, T + 9 * H);
  assert.equal(s.alert, undefined); assert.equal(Date.parse(s.since), T + 9 * H);
});
test('第一次執行、沒有舊資料也能用', () => assert.equal(failState(undefined, T).alert, undefined));
