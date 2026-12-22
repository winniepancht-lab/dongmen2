// LINE 小幫手（試菜群）：哪些訊息算試菜回報、日期與名冊怎麼對
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = readFileSync(new URL('../apps-script/src/50-lunch.js', import.meta.url), 'utf8');
const ctx = {}; vm.createContext(ctx); vm.runInContext(src.slice(src.indexOf('// ---- LINE-LUNCH-BEGIN'), src.indexOf('// ---- LINE-LUNCH-END')), ctx);

test('試菜回報判斷', () => {
  const yes = ['12/18 102家代試菜\n白飯：軟硬適中\n主菜：好吃', '115/11/20 206 測試乙\n\n糙米飯（主食）：口感不錯', '試菜 測試甲\n野菇白醬義大利麵-醬濃郁\n蒜香花椰-好吃\n南瓜湯-偏甜',
    '206測試乙試吃\n\n兩道蔬菜的烹調清淡，不會太鹹。\n湯很好喝', '2026/11/12\n蘿蔔菇菇很好吃\n冬瓜湯超好喝\n蔬菜保有脆度'];
  const no = ['請試菜人員要記得試完簽名喔', '@All 請各位協助試菜的家代，入校時請至警衛室領取背心', '謝謝大家今天的協助喔，明天見', '請問今天合作社沒開試菜的家長要到哪兒試菜跟簽名呢？',
    '午安，\n\n經與學校確認，下次入校試菜時補簽。\n也請提早入校簽到與試菜。'];
  yes.forEach((t) => assert.ok(ctx.llIsTrial_(t), t));
  no.forEach((t) => assert.ok(!ctx.llIsTrial_(t), t));
});
test('日期：寫的日期在一週內才採用', () => {
  assert.equal(ctx.llDate_('11/12\n106 試菜', '2026-11-11'), '2026-11-12');
  assert.equal(ctx.llDate_('115/11/20 102 試菜', '2026-11-20'), '2026-11-20');
  assert.equal(ctx.llDate_('1/3 試菜', '2026-12-30'), '2027-01-03');
  assert.equal(ctx.llDate_('115年1月11日 試餐', '2026-12-11'), '2026-12-11');   // 打錯月份：用傳訊息的日子
});
test('名冊：內文名字 > 顯示名稱 > 班級', () => {
  const ros = [{ 姓名: '測試甲', 班級: '102' }, { 姓名: '測試乙', 班級: '206' }, { 姓名: '王小明', 班級: '305' }];
  const w0 = ctx.llWho_('12/1 試菜 測試乙', '某某', ros); assert.equal(w0.name, '測試乙'); assert.equal(w0.cls, '206'); assert.ok(w0.sure);
  assert.equal(ctx.llWho_('12/1 試菜', '測試甲媽媽', ros).name, '測試甲');
  assert.equal(ctx.llWho_('12/1 305家代試菜', 'Mia', ros).name, '王小明');
  assert.equal(ctx.llWho_('12/1 小明試菜', 'Mia', ros).name, '王小明');
  assert.equal(ctx.llWho_('12/1 試菜', 'Mia', ros).name, '');
});
test('名冊：同班兩位家代時看當天輪值', () => {
  const ros = [{ 姓名: '測試甲', 班級: '102' }, { 姓名: '測試丁', 班級: '102' }, { 姓名: '測試戊', 班級: '309/505' }];
  assert.equal(ctx.llWho_('12/18 102家代試菜', 'Mia', ros, []).name, '');
  assert.equal(ctx.llWho_('12/18 102家代試菜', 'Mia', ros, ['測試丁']).name, '測試丁');
  assert.equal(ctx.llWho_('12/18 505家代試菜', 'Mia', ros, []).name, '測試戊');
});
test('公開前去識別：標頭、姓名、班級', () => {
  const names = ['測試甲', '王小明'];
  assert.equal(ctx.llClean_('12/18 102家代試菜\n白飯：軟硬適中\n主菜：好吃', names), '白飯：軟硬適中\n主菜：好吃');
  assert.equal(ctx.llClean_('115/11/20 102 測試甲\n\n糙米飯（主食）：不錯', names), '糙米飯（主食）：不錯');
  assert.equal(ctx.llClean_('12/15 309/505試餐\n11:50 飯菜溫度微溫\n湯：好喝', names), '11:50 飯菜溫度微溫\n湯：好喝');
  assert.equal(ctx.llClean_('11/9 試菜 小明\n白飯：正常，100度熱', names), '白飯：正常，100度熱');
  const c = ctx.llClean_('12/4\n307家代試菜，我坐在合作社旁邊和工作人員一起吃\n白飯：好吃', names);
  assert.ok(!/307/.test(c) && /合作社/.test(c), c);
});

test('不是回報的：通知、時間說明；短回報要收', () => {
  ['但當然啦 現在有兩位家長一起試 時間上可以微調沒問題\n\n但解釋一下11:30試菜的原因', '12/22 試菜的家長請提早到11:20入校簽到喔，謝謝', '12/22 試菜提醒\n請記得簽到\n背心在警衛室\n謝謝大家'].forEach((t) => assert.ok(!ctx.llIsTrial_(t), t));
  assert.ok(ctx.llIsTrial_('12/22 102家代試菜\n白飯：好吃'));
});
test('班級 310、411、610 這類也要認得，民國年不能當班級', () => {
  const ros = [{ 姓名: '測試己', 班級: '610' }, { 姓名: '測試庚', 班級: '203B/511B' }];
  assert.equal(ctx.llWho_('12/18 610家代試菜', 'Mia', ros, []).name, '測試己');
  assert.equal(ctx.llWho_('12/18 511家代試菜', 'Mia', ros, []).name, '測試庚');
  assert.equal(ctx.llWho_('115/11/20 試菜', 'Mia', ros, []).cls, '');
  assert.ok(!/511|610/.test(ctx.llClean_('12/18 610家代試菜\n湯：511 班也覺得好喝', [])));
});
test('後兩字相同時先看全名；幫別班代貼要待審', () => {
  const ros = [{ 姓名: '黃小怡', 班級: '406' }, { 姓名: '施小怡', 班級: '308' }, { 姓名: '王會長', 班級: '309/505' }, { 姓名: '林一', 班級: '606' }];
  let w = ctx.llWho_('12/10 406黃小怡試菜', '王會長', ros, []); assert.equal(w.name, '黃小怡'); assert.ok(w.sure);
  w = ctx.llWho_('12/21 606家代試菜', '王會長', ros, []); assert.equal(w.name, '林一'); assert.equal(w.cls, '606'); assert.ok(!w.sure);
  w = ctx.llWho_('2026/12/14\n()供菜廠商：某某\n\n601試菜:\n麵很乾', '王會長', ros, []); assert.equal(w.name, ''); assert.equal(w.cls, '601'); assert.ok(!w.sure);
  w = ctx.llWho_('12/1 308 黃小怡試菜', 'x', ros, []); assert.ok(!w.sure);
});
test('寫的日期和傳訊息的日子不同', () => {
  const duty = { '2026-12-10': ['測試甲'], '2026-12-17': ['測試乙'] }, of = (d) => duty[d] || [];
  const p = (a, b, n) => JSON.parse(JSON.stringify(ctx.llPickDate_(a, b, n, of)));
  assert.deepEqual(p('2026-12-10', '2026-12-14', '測試甲'), { d: '2026-12-10', ok: true });   // 真的是補貼
  assert.deepEqual(p('2026-12-11', '2026-12-17', '測試乙'), { d: '2026-12-17', ok: true });   // 打錯日期
  assert.deepEqual(p('2026-12-11', '2026-12-17', '某某'), { d: '2026-12-11', ok: false });
  assert.deepEqual(p('2026-11-12', '2026-11-11', '某某'), { d: '2026-11-11', ok: true });
  assert.deepEqual(p('2026-11-01', '2026-11-02', '某某'), { d: '2026-11-02', ok: true });
});
test('去識別：民國年月日標頭、名冊外的名字標頭', () => {
  assert.equal(ctx.llClean_('115年1月11日/206家代試餐\n\n白飯\nQ甜', []), '白飯\nQ甜');
  assert.equal(ctx.llClean_('12/9\n綿羊班家代小明試菜，時間11:40。\n\n湯：好喝', []), '湯：好喝');
  assert.equal(ctx.llClean_('12/15 510試餐\n(right)湯：好喝', []), '湯：好喝');
});
test('去識別：心得裡的數量要留著，班級號碼要拿掉', () => {
  const c = (t) => ctx.llClean_('前面的心得內容\n' + t, []).split('\n').pop();
  ['湯：滿分100分', '飯量約200克', '分數 100', '熱量600大卡', '共有105人吃', '約 305 公克', '花了 205 元', '湯 250ml', '湯 205ml'].forEach((t) => assert.equal(c(t), t));
  ['湯：511 班也覺得好喝', '102分享：很好吃', '206/305 都說好', '孩子在 610', '102 家代'].forEach((t) => assert.ok(!/[1-6][01]\d/.test(c(t)), c(t)));
});
