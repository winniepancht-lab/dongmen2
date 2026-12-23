import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs } from '../scripts/calendar.js';
import { config } from '../scripts/config.js';

test('calendarSkip 裡的公告不放進行事曆（全校、各年級都是），其他照常', () => {
  const it = (id, title) => ({ id, title, posted: '2026-12-22', ai: { audience: 'parent', deadline: '2027-01-10', grades: [], summary: '' } });
  const items = [it(config.site.calendarSkip[0], '排除這則'), it('school:other', '保留這則')];
  for (const g of [0, 1, 6]) { const ics = buildIcs(items, '2026-12-24', g); assert.doesNotMatch(ics, /排除這則/); assert.match(ics, /保留這則/); }
});
