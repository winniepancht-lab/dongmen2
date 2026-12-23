import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enrichFromAttachments } from '../scripts/attachments.js';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('從 PDF 附件找截止日（用假的文字取代下載）', async () => {
  // 在暫存資料夾裡測，才不會動到正式的 data/attach-cache.json
  const dir = await mkdtemp(join(tmpdir(), 'attach-')); await mkdir(join(dir, 'data')); process.chdir(dir);
  const items = [
    { source: 'school', posted: '2026-12-15', attachments: [{ name: '簡章.pdf', url: 'https://x/1.pdf' }], ai: { deadline: null, audience: 'parent' } },
    { source: 'school', posted: '2026-12-15', attachments: [{ name: '計畫.pdf', url: 'https://x/2.pdf' }], ai: { deadline: null, audience: 'staff' } },
    { source: 'pa', posted: '2026-12-15', attachments: [], ai: { deadline: null, audience: 'parent' } },
  ];
  const extract = async () => '一、報名日期：即日起至115年12月28日（一）止，請家長上網填寫。';
  const r = await enrichFromAttachments(items, '2026-12-20', { extract });
  assert.equal(r.found, 1);
  assert.equal(items[0].ai.deadline, '2026-12-28');
  assert.equal(items[0].ai.deadlineFrom, '簡章.pdf');
  assert.equal(items[1].ai.deadline, null);
});
