// LINE 小幫手整段流程：用本機的假 Apps Script 重播（全是編造資料）
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const PORT = 18768, URL_ = `http://localhost:${PORT}/exec`, PIN = 'test-pin';
let srv, key, mid = 1, day = 0, ts, uid = 'U-a';
const post = async (b, q = '') => { const t = await (await fetch(URL_ + q, { method: 'POST', body: JSON.stringify(b) })).text(); return t === 'OK' ? t : JSON.parse(t); };
const fn = async (f, ...args) => { const r = await post({ fn: f, args }); assert.ok(r.ok, r.error); return r.result; };
const op = async (o, b = {}) => { const r = await post({ op: o, key: PIN, ...b }); assert.equal(r.status, 'success', r.message); return r; };
const ev = (o) => post({ events: [{ timestamp: (ts += 60000), source: { type: 'group', groupId: 'G1', userId: uid }, ...o }] }, '?key=' + key);
const say = async (text) => { const id = 'm' + mid++; await ev({ type: 'message', message: { id, type: 'text', text } }); return id; };
const pic = async () => { const id = 'm' + mid++; await ev({ type: 'message', message: { id, type: 'image' } }); return id; };
const unsend = (messageId) => ev({ type: 'unsend', unsend: { messageId } });
let D;   // 每個測試用不同的日子（平日），互不影響
const nextDay = () => { ts = Date.UTC(2026, 11, 7 + day++, 4); D = '12/' + (6 + day); };
const recs = async () => (await op('state')).records.filter((r) => r.日期 === '2026-12-' + String(6 + day).padStart(2, '0'));
const live = async () => (await recs()).filter((r) => r.狀態 === '已發布'), wait = async () => (await recs()).filter((r) => r.狀態 === '待審');
const photos = (r) => r.照片連結.split(',').filter(Boolean).length;

before(async () => {
  srv = spawn(process.execPath, [fileURLToPath(new URL('../apps-script/dev/fake-gas.mjs', import.meta.url)), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await once(srv.stdout, 'data');
  await fn('apiInit', PIN);
  key = (await fn('apiLineSave', PIN, { token: 'good-token' }, 't')).key;
  ts = Date.UTC(2026, 11, 1); await ev({ type: 'join' }); await fn('apiLineGroup', PIN, 'G1', 'lunch', 't');
  await op('rep_add', { name: '測試甲', cls: '102' }); await op('rep_add', { name: '測試乙', cls: '206' });
});
after(() => srv.kill());

test('只重貼標題：已上線的內容不變', async () => {
  nextDay(); await say(D + ' 102家代試菜\n白飯：好吃'); await say(D + ' 102家代試菜\n試菜 102');
  assert.deepEqual((await recs()).map((r) => [r.狀態, r.試菜內容]), [['已發布', '白飯：好吃']]);
  ts += 40 * 60000; await pic(); await say(D + ' 102家代試菜\n試菜 102');   // 隔 40 分鐘補傳照片再貼標題
  const l = await recs(); assert.equal(l.length, 1); assert.equal(l[0].試菜內容, '白飯：好吃'); assert.equal(photos(l[0]), 1);
});
test('確定是本人的修正版：照舊直接取代', async () => {
  nextDay(); await say(D + ' 102家代試菜\n白飯：好吃'); await say(D + ' 102家代試菜\n白飯：偏硬');
  assert.deepEqual((await recs()).map((r) => [r.狀態, r.試菜內容]), [['已發布', '白飯：偏硬']]);
});
test('班級對不起來的重貼：先待審，核可後才取代，照片都留著', async () => {
  nextDay(); await say(D + ' 102測試甲試菜\n白飯：好吃'); await pic();
  await say(D + ' 206 測試甲試菜\n白飯：很硬'); await pic();
  assert.equal((await live())[0].試菜內容, '白飯：好吃');
  const w = await wait(); assert.equal(w.length, 1); assert.match(w[0].審核備註, /修正版/);
  await op('approve', { ids: [w[0].ID] });
  const l = await live(); assert.equal(l.length, 1); assert.equal(l[0].試菜內容, '白飯：很硬'); assert.equal(photos(l[0]), 2);
  assert.equal((await wait()).length, 0);
});
test('待審的修正版之後又貼了正確的：直接上線，不留兩筆', async () => {
  nextDay(); await say(D + ' 102測試甲試菜\n白飯：好吃'); await say(D + ' 206 測試甲試菜\n白飯：很硬'); await say(D + ' 102測試甲試菜\n白飯：軟硬適中');
  const l = await live(); assert.equal(l.length, 1); assert.equal(l[0].試菜內容, '白飯：軟硬適中'); assert.equal((await wait()).length, 0);
});
test('一律先待審：核可後的重貼、補充、照片都要再審', async () => {
  nextDay(); await fn('apiLineAuto', PIN, false, 't');
  try {
    await say(D + ' 102測試甲試菜\n白飯：好吃'); await op('approve', { all: true });
    await say('補充：湯太鹹了'); await say('補充：青菜很脆'); await pic();
    let l = await live(); assert.equal(l[0].試菜內容, '白飯：好吃'); assert.equal(photos(l[0]), 0);
    let w = await wait(); assert.equal(w.length, 1); assert.equal(w[0].試菜內容, '白飯：好吃\n\n補充：湯太鹹了\n\n補充：青菜很脆'); assert.equal(photos(w[0]), 1);
    await op('rec_status', { id: w[0].ID, status: '已發布' });
    l = await live(); assert.equal(l.length, 1); assert.match(l[0].試菜內容, /青菜很脆/); assert.equal(photos(l[0]), 1);
    await say(D + ' 102測試甲試菜\n白飯：新的內容'); assert.match((await live())[0].試菜內容, /青菜很脆/);
    w = await wait(); await op('rec_bulk', { ids: [w[0].ID], status: '已發布' });
    l = await live(); assert.equal(l.length, 1); assert.equal(l[0].試菜內容, '白飯：新的內容');
  } finally { await fn('apiLineAuto', PIN, true, 't'); }
});
test('修正版退回：原本那筆照常上線', async () => {
  nextDay(); await say(D + ' 102測試甲試菜\n白飯：好吃'); await say(D + ' 206 測試甲試菜\n白飯：很硬');
  await op('rec_status', { id: (await wait())[0].ID, status: '退回' });
  assert.deepEqual((await live()).map((r) => r.試菜內容), ['白飯：好吃']);
});
test('原本那筆下架後才核可修正版：修正版自己上線', async () => {
  nextDay(); await say(D + ' 102測試甲試菜\n白飯：好吃'); await say(D + ' 206 測試甲試菜\n白飯：很硬');
  await op('rec_status', { id: (await live())[0].ID, status: '隱藏' }); await op('approve', { all: true });
  assert.deepEqual((await live()).map((r) => r.試菜內容), ['白飯：很硬']);
});
test('收回訊息：下架的不會回到待審；收回原文時補充的修正版一起拿掉', async () => {
  nextDay(); await say(D + ' 102測試甲試菜\n白飯：好吃'); const s = await say('補充：湯太鹹了');
  await op('rec_status', { id: (await live())[0].ID, status: '隱藏' }); await unsend(s);
  assert.deepEqual((await recs()).map((r) => r.狀態), ['隱藏']);
  nextDay(); await fn('apiLineAuto', PIN, false, 't');
  try {
    const a = await say(D + ' 102測試甲試菜\n白飯：好吃'); await op('approve', { all: true }); await say('補充：湯太鹹了');
    await unsend(a); assert.ok((await recs()).every((r) => r.狀態 === '隱藏'));
  } finally { await fn('apiLineAuto', PIN, true, 't'); }
});
