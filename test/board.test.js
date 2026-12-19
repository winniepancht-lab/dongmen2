import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { splitAnnouncement, normalize, cleanText } from '../scripts/sources/board.js';

// 載入 Apps Script（不呼叫任何 Google 服務），測試布達辨識規則
const ctx = {};
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8') + ';this.G={detectAnnouncement,groupAnnouncements};', ctx);
const { detectAnnouncement, groupAnnouncements } = ctx.G;

test('布達辨識：常見寫法', () => {
  assert.ok(detectAnnouncement('@All 請各位家代協助轉達，明天下午4:00全校統一放學').score >= 4);
  assert.ok(detectAnnouncement('[轉知教務處公告]\n\n期末評量日程\n\n請各班家代協助轉發至班群').score >= 4);
  assert.ok(detectAnnouncement('以上學務處資訊, 還請家代們協助轉發至各班班群, 謝謝.\n\n#全校家代').score >= 4);
  assert.ok(detectAnnouncement('小明午安，\n經詢問學務主任，答覆是可以的喔').score < 2);
  assert.ok(detectAnnouncement('@某某家代 謝謝提問，已轉達學校').score < 2);
  assert.ok(detectAnnouncement('好的 謝謝').score < 2);
});

test('布達組合：照片併入、「以上…請轉發」接上前一則', () => {
  const t0 = Date.parse('2026-12-01T09:00:00+08:00');
  const M = (id, min, who, text) => ({ id, ts: t0 + min * 60000, who, text });
  const msgs = [
    M('1', 0, '606某某_115公關副會', '[照片]'),
    M('2', 1, '606某某_115公關副會', '@All 請各位家代協助轉達：週五停課一天'),
    M('3', 2, '101某家代', '收到'),
    M('4', 30, '309某某（115會長）', '學校作息與安全守則\n\n開學後請注意上下學時間與交通安全，詳細內容如連結\nhttps://example.com/rule'),
    M('5', 31, '309某某（115會長）', '以上學務處資訊, 還請家代們協助轉發至各班班群, 謝謝.'),
    M('6', 40, '505某家代', '@All 大家好我是新家代'),
  ];
  const g = groupAnnouncements(msgs);
  assert.equal(g.length, 2);
  assert.equal(JSON.stringify(g.map((x) => x.ids)), JSON.stringify([['1', '2'], ['4', '5']]));
  assert.match(g[1].text, /安全守則/);
});

test('整理布達原文：標籤、標題、去掉 LINE 記號', () => {
  const s = splitAnnouncement('@All [轉知學務處公告]\n\n*寒假育樂營報名*\n\n各位家代午安，\n報名至12/28截止。\n(hands together)');
  assert.equal(s.tag, '轉知學務處公告');
  assert.equal(s.title, '寒假育樂營報名');
  assert.match(s.summary, /12\/28/);
  assert.ok(!/@All|\*|hands/.test(cleanText('@All *重要* (hands together)')));
});

test('布達轉成網站資料：幹部填的欄位優先', () => {
  const items = normalize(JSON.parse(readFileSync(new URL('./fixtures/board.json', import.meta.url))));
  assert.equal(items.length, 2);
  assert.equal(items[0].unit, '家長會・轉知學務處');
  assert.equal(items[0].ai.deadline, '2026-12-28');
  assert.deepEqual(items[0].ai.grades, [2, 3, 4, 5, 6]);
  assert.equal(items[0].media[0].type, 'image');
  assert.equal(items[1].title, '（範例）聖誕節小禮物發放');
  assert.equal(items[1].ai.category, '活動');
  assert.deepEqual(items[1].ai.grades, [1, 2]);
});
