// 日期不能受手機時區影響（人在國外的家長曾經看到少一天）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const code = `
  const vm = require('vm'), fs = require('fs');
  const w = { location: { search: '', href: 'http://x/' }, URLSearchParams, Intl, Date, localStorage: { getItem() {}, setItem() {} }, document: { addEventListener() {} }, addEventListener() {} };
  w.window = w; vm.runInNewContext(fs.readFileSync('site/shared.js', 'utf8'), w);
  const D = w.DM;
  console.log(JSON.stringify([D.md('2026-12-25'), D.wd('2026-12-23'), D.days('2026-12-31', '2027-01-01'), new URL(D.calendarUrl({ title: 'x', ai: { deadline: '2026-12-31' } })).searchParams.get('dates')]));`;
for (const TZ of ['Asia/Taipei', 'UTC', 'America/Los_Angeles', 'Pacific/Auckland']) test('日期與時區無關：' + TZ, () => {
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ } })), ['12/25（五）', '三', 1, '20261231/20270101']);
});
