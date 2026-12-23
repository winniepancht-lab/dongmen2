import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs } from '../scripts/calendar.js';
import { dropDeadlines } from '../scripts/update.js';
import { config } from '../scripts/config.js';

test('noDeadline 的公告：截止日清掉、不進行事曆；其他照常', () => {
  const it = (id, title) => ({ id, title, posted: '2026-12-22', ai: { audience: 'parent', deadline: '2027-01-10', deadlineFrom: 'a.pdf', grades: [], summary: '摘要' } });
  const items = [it(config.noDeadline[0], '排除這則'), it('school:other', '保留這則')];
  dropDeadlines(items);
  assert.equal(items[0].ai.deadline, null); assert.equal('deadlineFrom' in items[0].ai, false); assert.equal(items[0].ai.summary, '摘要');
  assert.equal(items[1].ai.deadline, '2027-01-10');
  for (const g of [0, 1, 6]) { const ics = buildIcs(items, '2026-12-24', g); assert.doesNotMatch(ics, /排除這則/); assert.match(ics, /保留這則/); }
});
