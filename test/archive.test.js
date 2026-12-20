// 歷史公告：學校下架的留著、布達以最新為準、只留本學期；學校公告判斷能不能直接顯示全文
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { updateArchive } from '../scripts/archive.js';
import { normalize } from '../scripts/sources/school.js';

const F = 'site/data/archive.json';
const it = (id, source, posted, title) => ({ id, source, posted, postedAt: posted + 'T01:00:00.000Z', title, text: title, ai: { category: '資訊', grades: [], audience: 'parent' } });

test('歷史公告的保留規則', async () => {
  const keep = await readFile(F, 'utf8').catch(() => null);
  try {
    await writeFile(F, JSON.stringify({ since: '2026-08-01', backfill: { since: '2026-08-01' }, items: [it('school:a', 'school', '2026-09-01', '舊的學校公告'), it('board:x', 'board', '2026-10-01', '已刪除的布達'), it('school:z', 'school', '2026-07-01', '上學期')] }));
    await updateArchive([it('school:b', 'school', '2026-12-01', '新的學校公告'), it('board:y', 'board', '2026-12-02', '布達')], { since: '2026-08-01' });
    const ids = JSON.parse(await readFile(F, 'utf8')).items.map((x) => x.id);
    assert.deepEqual(ids, ['board:y', 'school:b', 'school:a']);
  } finally { if (keep) await writeFile(F, keep); else await rm(F, { force: true }); }
});

test('學校公告：有內文才顯示全文', () => {
  const raw = (name, content) => ({ data: { result: [{ _id: name, data: { name, content, stime: Date.now() } }] } });
  assert.equal(normalize(raw('寒假育樂營', '<p>本校將於 1/26 至 1/30 辦理寒假育樂營，請有興趣的家長於 1/10 前填寫報名表。</p>'))[0].full, true);
  assert.equal(normalize(raw('一月菜單', '詳見附件。'))[0].full, false);
});
