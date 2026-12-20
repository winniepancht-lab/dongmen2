// 家代群對話 → 議題：挑出問題與回覆、併同一件事、遮蔽姓名、不收幹部公告與閒聊
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const ctx = {}; vm.createContext(ctx); vm.runInContext(readFileSync(new URL('../site/js/linechat.js', import.meta.url), 'utf8'), ctx);
const LC = ctx.LC;

test('家代群對話整理成議題', () => {
  const msgs = LC.parse(readFileSync(new URL('./fixtures/line-group.txt', import.meta.url), 'utf8'));
  const r = LC.discuss(msgs, { officer: /會長|副會/, cat: (t) => ({ main: /午餐|湯/.test(t) ? '午餐與食安' : /停車|導護/.test(t) ? '校園安全與設施' : '其他', sub: '' }) });
  assert.equal(r.length, 3, JSON.stringify(r.map((x) => x.title)));
  const gate = r.find((x) => /側門/.test(x.summary)), soup = r.find((x) => /湯/.test(x.summary)), fee = r.find((x) => /會費/.test(x.summary));
  assert.equal(gate.asks, 2); assert.match(gate.reply, /導護志工/); assert.equal(gate.main, '校園安全與設施');
  assert.match(soup.reply, /保溫桶/);
  assert.equal(fee.reply, '');   // 後面那則是校慶公告，不是回覆
  const all = JSON.stringify(r.map((x) => [x.title, x.summary, x.reply]));   // 公開的欄位
  assert.ok(!JSON.stringify(r.map((x) => x.raw)).match(/測試[甲乙丙丁戊]/), '原始對話也要遮蔽姓名');
  for (const bad of ['測試甲', '測試乙', '測試丙', '測試丁', '哈哈', '早安', '謝謝大家']) assert.ok(!all.includes(bad), bad);
});
