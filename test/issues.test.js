// 家長提問：公開資料只留白名單欄位；後台程式能在 Node 裡載入
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { cleanIssues, cleanSite } from '../scripts/sources/board.js';

test('cleanIssues 不帶出提問人、班級、原文', () => {
  const d = cleanIssues({ cats: [{ name: '其他', color: '#000', subs: [], secret: 1 }], issues: [{ id: 'A', title: 't', asker: '王小明', cls: '102', question: '原文', note: 'x', replies: [{ by: '學校', text: '好', at: '2026-12-01', src: 'LINE' }], related: [], media: [{ id: 'abc1234567890', type: 'image', pub: true, from: 'rep' }] }] });
  const s = JSON.stringify(d);
  for (const bad of ['王小明', '102', '原文', 'LINE', 'secret', 'from']) assert.ok(!s.includes(bad), bad);
  assert.equal(d.issues[0].replies[0].text, '好');
});

test('cleanSite 只留有網址的連結', () => {
  const d = cleanSite({ links: [{ name: 'a', url: 'https://x.tw', note: '', on: true }, { name: 'b', url: '' }, { name: 'c', url: 'javascript:alert(1)' }] });
  assert.deepEqual(d.links.map((l) => l.name), ['a']);
});

test('Code.gs 是由 src 產生的最新版，且能載入', () => {
  const code = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  for (const f of ['00-config.js', '25-issues.js', '95-pages.js']) {
    const part = readFileSync(new URL('../apps-script/src/' + f, import.meta.url), 'utf8').trim().slice(0, 200);
    assert.ok(code.includes(part), f + ' 沒有合併進 Code.gs，請執行 node apps-script/build.mjs');
  }
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(code + ';this.ok = typeof doGet === "function" && typeof apiAskSubmit === "function" && Object.keys(UI).length >= 11;', ctx);
  assert.ok(ctx.ok);
  // 前端程式語法檢查
  for (const k of Object.keys(ctx.UI || {})) if (/\.js$/.test(k)) new vm.Script(ctx.UI[k], { filename: k });
});
