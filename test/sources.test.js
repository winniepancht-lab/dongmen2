import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize as school } from '../scripts/sources/school.js';
import { normalize as pa } from '../scripts/sources/pa.js';
import { parseCsv } from '../scripts/sources/manual.js';
import { guessDeadline, guessGrades, guessAudience, sanitize } from '../scripts/heuristics.js';

const fx = (n) => JSON.parse(readFileSync(new URL('./fixtures/' + n, import.meta.url)));

test('學校官網：轉成統一格式', () => {
  const items = school(fx('school.json'));
  assert.ok(items.length > 5);
  const it = items[0];
  assert.match(it.id, /^school:/);
  assert.match(it.url, /^https:\/\/www\.tmps\.tp\.edu\.tw\/nss\/main\/freeze\//);
  assert.match(it.posted, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(it.attachments[0].url.startsWith('https://'));
});

test('家長會網站：過濾太舊的', () => {
  const items = pa(fx('pa.json'), '2027-01-01');
  assert.ok(items.every((x) => x.id.startsWith('pa:')));
  assert.ok(!items.find((x) => x.title.includes('新生開學日')));
});

test('規則：截止日、年級、對象', () => {
  assert.equal(guessDeadline('活動報名時間：即日起至12/21享早鳥優惠', '2026-12-09'), '2026-12-21');
  assert.equal(guessDeadline('報名時間：115年12月7日起至116年1月13日止', '2026-12-08'), '2027-01-13');
  assert.deepEqual(guessGrades('招募對象：國小三至六年級學生'), [3, 4, 5, 6]);
  assert.equal(guessAudience('研習', '國小教師均可報名參與研習'), 'staff');
  assert.equal(guessAudience('冬令營', '歡迎家長與學生參加'), 'parent');
  assert.equal(guessAudience('轉知 荒野保護協會課程', '因應環境污染'), 'external');
});

test('AI 輸出檢查', () => {
  const s = sanitize({ summary: 'x', category: '亂寫', audience: 'x', grades: [0, 3, 9], deadline: '2030-01-01', urgent: 1 }, { posted: '2026-12-09' });
  assert.equal(s.category, '資訊');
  assert.equal(s.audience, 'parent');
  assert.deepEqual(s.grades, [3]);
  assert.equal(s.deadline, null);
  assert.equal(s.urgent, true);
});

test('CSV 解析（含逗號與換行）', () => {
  const rows = parseCsv('標題,摘要\n"a,b","第一行\n第二行"\n');
  assert.deepEqual(rows, [['標題', '摘要'], ['a,b', '第一行\n第二行']]);
});

test('家長會網站：文章圖片與網址', async () => {
  const { config } = await import('../scripts/config.js');
  const posts = [{ id: 99, title: '範例文章', content: '<p>短</p><img src="https://example.org/a.jpg"><img src="https://example.org/b.jpg">', postedAt: '2026-12-01T00:00:00Z' }];
  let [it] = pa(posts, '2026-12-02');
  assert.deepEqual(it.images, ['https://example.org/a.jpg', 'https://example.org/b.jpg']);
  assert.equal(it.url, config.pa.postUrl ? config.pa.postUrl.replace('{id}', 99) : config.pa.pageUrl);
  const keep = config.pa.postUrl; config.pa.postUrl = 'https://example.org/posts/{id}';
  [it] = pa(posts, '2026-12-02'); assert.equal(it.url, 'https://example.org/posts/99'); config.pa.postUrl = keep;
});

test('課後社團報名：給家長，截止日是報名期間的最後一天', () => {
  const text = '二、第一階段報名與繳費日期： \n 1. 報名： 116.01.04(一)12:30至116.01.06(三)12:30，依報名先後錄取之。 \n 2. 繳費： 116.01.08(五)至116.01.11(一)。 五、參加課後社團之學生，如未能遵守任課教師之指導';
  assert.equal(guessAudience('115學年度第2學期臺北市東門國小課後社團報名與繳費說明', text), 'parent');
  assert.equal(guessDeadline(text, '2026-12-29'), '2027-01-06');
  assert.equal(guessAudience('課後社團開課申請', '校內教師開設之社團'), 'staff');
});
