// 自動更新：內容沒變時不要產生新的更新紀錄；網站暫時出錯時重試一次
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeJsonIfChanged, fetchJson } from '../scripts/util.js';
import { buildIcs } from '../scripts/calendar.js';

test('JSON 只差 updatedAt 時不重寫', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dm-'));
  const f = join(dir, 'a.json');
  try {
    assert.equal(await writeJsonIfChanged(f, { updatedAt: '1', items: [1] }, 1), true);
    assert.equal(await writeJsonIfChanged(f, { updatedAt: '2', items: [1] }, 1), false);
    assert.equal(JSON.parse(await readFile(f, 'utf8')).updatedAt, '1');
    assert.equal(await writeJsonIfChanged(f, { updatedAt: '3', items: [1, 2] }, 1), true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('行事曆：同樣的公告產生一模一樣的檔案', async () => {
  const items = [{ id: 'school:1', title: '繳費', posted: '2026-12-01', postedAt: '2026-12-01T02:00:00.000Z', ai: { deadline: '2026-12-20', audience: 'parent', grades: [], summary: 'x' } }];
  const a = buildIcs(items, '2026-12-10', 0);
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal(buildIcs(items, '2026-12-10', 0), a);
  assert.match(a, /DTSTAMP:20261201T020000Z/);
});

test('讀取失敗會重試一次；4xx 不重試', async () => {
  const real = globalThis.fetch;
  let n = 0;
  try {
    globalThis.fetch = async () => { n++; if (n === 1) throw new Error('This operation was aborted'); return new Response('{"ok":1}'); };
    assert.deepEqual(await fetchJson('https://x.invalid/', {}, 1000, { waitMs: 1 }), { ok: 1 });
    assert.equal(n, 2);
    n = 0;
    globalThis.fetch = async () => { n++; return new Response('no', { status: 404 }); };
    await assert.rejects(fetchJson('https://x.invalid/', {}, 1000, { waitMs: 1 }), /HTTP 404/);
    assert.equal(n, 1);
  } finally { globalThis.fetch = real; }
});
