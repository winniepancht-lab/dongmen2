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
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.llWho_('12/1 試菜 測試乙', '某某', ros))), { name: '測試乙', cls: '206' });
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
