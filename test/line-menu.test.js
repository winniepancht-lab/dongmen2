// LINE 進來的試菜回報要自動帶入教育部菜單（假 Apps Script＋編造的菜單）
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const PORT = 18769, URL_ = `http://localhost:${PORT}/exec`, PIN = 'test-pin';
let srv, key, n = 1;
const post = async (b, q = '') => { const t = await (await fetch(URL_ + q, { method: 'POST', body: JSON.stringify(b) })).text(); return t === 'OK' ? t : JSON.parse(t); };
const state = () => post({ op: 'state', key: PIN });
const ev = (o, day) => post({ events: [{ timestamp: Date.UTC(2026, 11, day, 4), source: { type: 'group', groupId: 'G1', userId: 'U-a' }, ...o }] }, '?key=' + key);
const say = (day, text) => ev({ type: 'message', message: { id: 'm' + n++, type: 'text', text } }, day);

before(async () => {
  srv = spawn(process.execPath, [fileURLToPath(new URL('../apps-script/dev/fake-gas.mjs', import.meta.url)), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, FAKE_MOE: '1' } });
  await once(srv.stdout, 'data');
  await post({ fn: 'apiInit', args: [PIN] });
  key = (await post({ fn: 'apiLineSave', args: [PIN, { token: 'good-token' }, 't'] })).result.key;
  await ev({ type: 'join' }, 1); await post({ fn: 'apiLineGroup', args: [PIN, 'G1', 'lunch', 't'] });
  await post({ op: 'rep_add', key: PIN, name: '測試甲', cls: '102' });
});
after(() => srv.kill());

test('收到回報就帶入當天菜單，公開頁看得到', async () => {
  assert.equal(await say(22, '12/22 102家代試菜\n白飯：好吃'), 'OK');
  const s = await state(), m = s.menu.filter((x) => x.日期 === '2026-12-22');
  assert.equal(m.length, 1); assert.match(m[0].平台菜色, /測試雞腿/); assert.match(m[0].食材, /測試食材/);
  const pub = await (await fetch(URL_ + '?action=public')).json();
  assert.match(pub.l.find((x) => x.日期 === '2026-12-22').平台菜色, /測試白飯/);
});
test('重貼不會多一列菜單，幹部手動改的菜色不會被蓋掉', async () => {
  await post({ op: 'menu_set', key: PIN, date: '2026-12-21', dishes: '幹部寫的菜', source: '幹部' });
  await say(21, '12/21 102家代試菜\n白飯：好吃'); await say(21, '12/21 102家代試菜\n白飯：偏硬');
  const m = (await state()).menu.filter((x) => x.日期 === '2026-12-21');
  assert.equal(m.length, 1); assert.equal(m[0].菜色, '幹部寫的菜'); assert.match(m[0].平台菜色, /測試白飯/);
});
test('平台查不到時，試菜紀錄照樣存好；一般聊天不會去查菜單', async () => {
  await say(25, '12/25 102家代試菜\n白飯：好吃'); await say(24, '大家早安');
  const s = await state();
  assert.equal(s.records.filter((r) => r.日期 === '2026-12-25').length, 1);
  assert.equal(s.menu.filter((x) => x.日期 >= '2026-12-24').length, 0);
});
test('葷食、素食分開：主菜單與熱量以葷食為準，素食另外標記', async () => {
  await say(18, '12/18 102家代試菜\n白飯：好吃');
  const m = (await state()).menu.find((x) => x.日期 === '2026-12-18'), p = JSON.parse(m.平台菜色), nut = JSON.parse(m.營養);
  assert.equal(m.菜色, '測試白飯、測試雞腿'); assert.equal(nut.cal, 650); assert.equal(nut.veg.cal, 580);
  assert.deepEqual(p.map((x) => x.n + (x.v ? '素' : '')), ['測試白飯', '測試雞腿', '測試白飯素', '測試豆包素']);
});
