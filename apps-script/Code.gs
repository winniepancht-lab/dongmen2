/**
 * 東門資訊站：管理後台（Google Apps Script）
 *
 * ⚠️ 這份 Code.gs 是由 apps-script/src/ 底下的原始檔自動合併產生的（node apps-script/build.mjs），
 *    要修改請改 src/ 裡的檔案再重新產生。使用時整份貼進 Apps Script 即可。
 *
 * 2.0 起：網站（GitHub Pages）的管理頁、家代頁都直接呼叫這支程式；試菜網後端整套併入（50-lunch.js）。
 *
 * 功能：
 *   0. 營養午餐試菜紀錄：家代輪值填寫、審核、補登、排班、統計、教育部平台菜單
 *   1. 布達管理：幹部新增、修改、下架、刪除家長會布達，可上傳圖片、影片、附件；可匯入 LINE 對話紀錄
 *   2. 家長提問議題：家代用個人連結（QR Code）提問；幹部審核、回覆、關聯公告、合併、統計
 *   3. 網站設定：相關網站連結、家代名冊與 QR Code
 *   4. 提供網站讀取的公開資料（只輸出已發佈／已公開的內容，不含提問人個資）
 *   5. 預留：LINE 小幫手（加進家代群後自動辨識幹部布達）
 */

// 版本：網站與後端要一致，後台上方會檢查（改版時兩邊一起改：這裡、site/js/version.js）
var APP_VERSION = '2.3.2';

// ======================= 可調整的設定 =======================
var CONFIG = {
  SHEET: '布達',
  BUFFER_SHEET: '_LINE暫存',
  FOLDER: '東門資訊站-布達圖片影片',
  // 家代群裡，顯示名稱含這些字的人視為幹部（例如「606王小明_115公關副會」「309/505 李美麗（115會長）」）
  OFFICER_PATTERN: '會長|副會',
  // LINE 小幫手抓到的布達：false＝先放「待審」，由真人確認；運作穩定後改成 true＝直接發佈
  LINE_AUTO_PUBLISH: false,
  // 布達前後幾分鐘內，同一位幹部傳的照片／影片會併成同一則
  MEDIA_WINDOW_MIN: 15,
  STATUS: ['發佈', '待審', '下架'],
  SITE_URL: 'https://winniepancht-lab.github.io/dongmen2/',
  // 網站底部的製作資訊（後台「網站設定」可以改）
  CREDIT: '115 學年度 東門國小家長會 製作',
  CATEGORIES: ['繳費', '回條', '報名', '異動', '活動', '會議', '榮譽', '行政', '資訊'],

  // ---------- 家長提問議題 ----------
  // 分類依 115 學年度家代群 6～12 月的提問整理（約 350 則提問、66 位家代）：午餐與食安約占一半，其次是家長會事務
  ISSUE_CATS: [
    { name: '午餐與食安', color: '#C2410C', subs: ['廠商與合約', '食安與衛生', '溫度與供餐', '菜色與份量', '特殊飲食／過敏'] },
    { name: '家長會事務', color: '#9A3412', subs: ['捐款與募款', '會務與經費', '家代與會議'] },
    { name: '活動與志工', color: '#9A2659', subs: ['校慶與節慶', '講座與親職', '校外教學與營隊', '志工'] },
    { name: '課程與課後', color: '#1F4E8C', subs: ['課後照顧與社團', '課程與評量', '幼兒園'] },
    { name: '校園安全與設施', color: '#0E5249', subs: ['上下學與交通', '安全與防災', '設施與環境'] },
    { name: '健康衛生', color: '#17663F', subs: ['傳染病與防疫', '身體健康與保健'] },
    { name: '其他', color: '#46505C', subs: ['行政與溝通', '其他'] },
  ],
  // 處理進度：待審核（只有幹部與提問的家代看得到）→ 處理中 → 已轉達 → 已回覆 → 結案；不處理＝不公開並結束
  ISSUE_STATUS: ['待審核', '處理中', '已轉達', '已回覆', '結案', '不處理'],
  REPLY_BY: ['學校', '家長會', '營養師', '廠商', '其他'],
  ASK_DAILY_LIMIT: 5,          // 每位家代每天最多提問幾則
  ASK_FILE_MB: 20,             // 家代每個附件的大小上限
  SEMESTER_START: '2026-08-01', // 統計「本學期」的起點
  // 試菜網（舊的議題系統）公開資料，用來一次搬移舊議題
  LUNCH_GAS_URL: 'https://script.google.com/macros/s/AKfycbymrsDtI_45T7y_NVqJCksr6sDNBczAZqGdTWN__in9tVqz3IxSDStY1aQxr54vugCj/exec',
  // 網站上「相關網站」的預設連結（之後在後台「網站設定」修改，這裡只是第一次的內容）
  DEFAULT_LINKS: [
    { name: '學校官網', url: 'https://www.tmps.tp.edu.tw/nss/p/index', note: '東門國小校園資訊網' },
    { name: '家長會官網', url: 'https://uschoolnet.ai/pa/3', note: '家長會公告、募款、檔案' },
    { name: '學校粉絲頁', url: '', note: '學校 Facebook 粉絲專頁' },
    { name: '家長會粉絲頁', url: '', note: '家長會 Facebook 粉絲專頁' },
    { name: '教育部校園食材登錄平台', url: 'https://fatraceschool.k12ea.gov.tw/frontend/search.html?school=353606', note: '東門國小每日官方菜單與食材來源' },
  ],
};
var COLS = ['ID', '建立時間', '來源', '發布者', '狀態', '標題', '內容', '圖片影片', '連結', '類別', '年級', '截止日', '緊急', '最後修改', 'LINE訊息', '修改者'];
var DEL_SHEET = '已刪除', LOG_SHEET = '操作紀錄';
var BUF_COLS = ['訊息ID', '時間', '使用者ID', '名稱', '類型', '文字', '檔案ID'];
var ISS_SHEET = '議題', ISS_DEL_SHEET = '已刪除議題', ROSTER_SHEET = '家代名冊', LINKS_SHEET = '網站連結';
var ISS_COLS = ['ID', '建立時間', '事件日期', '來源', '提問人', '班級', '年級', '主分類', '子分類', '標題', '提問原文', '公開摘要',
  '狀態', '公開', '回覆', '關聯公告', '附件', '合併至', '置頂', '給提問人說明', '首次回覆時間', '最後修改', '修改者', '匯入鍵',
  '時間軸', '問答', '重大', '反映人數'];
// 時間軸的種類（重大事件用前四段：通報 → 查核 → 說明 → 改善）
var TL_KINDS = ['通報', '查核', '說明', '改善', '進度', '提問'];
var ROSTER_COLS = ['姓名', '班級', '年級', 'Token', '啟用', '建立時間', '最後使用'];
var LINK_COLS = ['名稱', '網址', '說明', '顯示', '排序'];

// ======================= 試算表選單與初始設定 =======================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('東門資訊站')
    .addItem('① 初始設定', 'setup')
    .addItem('② 設定／更換管理密碼', 'setPin')
    .addSeparator()
    .addItem('網站立即更新', 'menuTriggerSite')
    .addItem('設定網站立即更新（GitHub）', 'setupGitHub')
    .addSeparator()
    .addItem('設定 LINE 小幫手（之後再用）', 'setupLine')
    .addToUi();
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  setupSheet_(ss);
  var ui = SpreadsheetApp.getUi();
  if (!PropertiesService.getScriptProperties().getProperty('PIN')) setPin();
  ui.alert('初始設定完成',
    '下一步：右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」\n' +
    '執行身分：我　／　誰可以存取：所有人\n\n' +
    '部署後會拿到一個網址：\n・加到手機主畫面，就是「貼公告」管理頁\n・網址後面加上 ?api=items 就是網站讀取用的網址，請填到 GitHub 的 BOARD_URL',
    ui.ButtonSet.OK);
}

// 建立或整理「布達」工作表（不需要畫面，手機上第一次登入時也會自動執行）
function setupSheet_(ss) {
  var sh = ss.getSheetByName(CONFIG.SHEET) || ss.insertSheet(CONFIG.SHEET, 0);
  sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#FFF2DC');
  sh.setFrozenRows(1);
  var n = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, col_('狀態'), n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CONFIG.STATUS, true).build());
  sh.getRange(2, col_('類別'), n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CONFIG.CATEGORIES, true).setAllowInvalid(true).build());
  sh.getRange(2, col_('緊急'), n, 1).insertCheckboxes();
  sh.getRange(2, col_('截止日'), n, 1).setNumberFormat('yyyy-mm-dd');
  sh.getRange(2, col_('建立時間'), n, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  sh.getRange(2, col_('最後修改'), n, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  sh.setColumnWidth(col_('內容'), 420);
  sh.getRange(1, col_('年級')).setNote('只限特定年級時填數字，例如 1 或 3,4；全校留空');
  sh.getRange(1, col_('狀態')).setNote('發佈＝顯示在網站；待審＝還沒確認；下架＝從網站拿掉但保留紀錄。刪除請用管理頁，會移到「已刪除」工作表');
  sh.getRange(1, col_('標題')).setNote('留空會自動抓內容的第一行');
  var def = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (def && def.getName() !== CONFIG.SHEET && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  folder_();
  return sh;
}

// 試算表：已記錄就打開；沒有的話（獨立專案、在手機上建立）自動新建一份
function spreadsheet_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  var active = null;
  try { active = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  var ss = active || SpreadsheetApp.create('東門資訊站-布達管理');
  p.setProperty('SHEET_ID', ss.getId());
  setupSheet_(ss);
  return ss;
}

function setPin() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('設定管理密碼', '幹部登入管理頁用的密碼（至少 6 個字，請私下告訴幹部）：', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pin = r.getResponseText().trim();
  if (pin.length < 6) { ui.alert('密碼至少要 6 個字'); return; }
  PropertiesService.getScriptProperties().setProperty('PIN', pin);
  ui.alert('已設定。換密碼後，大家需要重新登入。');
}

function setupGitHub() {
  var ui = SpreadsheetApp.getUi();
  var repo = ui.prompt('網站立即更新（選用）', 'GitHub repo，例如 winniepancht-lab/dongmen2：', ui.ButtonSet.OK_CANCEL);
  if (repo.getSelectedButton() !== ui.Button.OK) return;
  var tok = ui.prompt('網站立即更新（選用）', 'GitHub 權杖（Fine-grained token，只勾這個 repo 的 Actions：Read and write）：', ui.ButtonSet.OK_CANCEL);
  if (tok.getSelectedButton() !== ui.Button.OK) return;
  var p = PropertiesService.getScriptProperties();
  p.setProperty('GITHUB_REPO', repo.getResponseText().trim());
  p.setProperty('GITHUB_TOKEN', tok.getResponseText().trim());
  var ok = triggerSite_();
  ui.alert(ok ? '設定完成，之後每次儲存布達，網站約 1～2 分鐘內更新。' : '設定已存，但測試沒有成功，請檢查 repo 名稱和權杖權限。');
}

function menuTriggerSite() {
  SpreadsheetApp.getUi().alert(triggerSite_() ? '已通知網站更新，約 1～2 分鐘後完成。' : '還沒設定 GitHub，網站會在下一個整點自動更新。');
}

// ======================= 網頁：管理頁與資料 =======================
function publicItems_() {
  var rows = readAll_();
  return {
    updatedAt: new Date().toISOString(),
    items: rows.filter(function (r) { return r['狀態'] === '發佈'; }).map(function (r) {
      return {
        id: String(r['ID']),
        created: iso_(r['建立時間']),
        edited: iso_(r['最後修改']),
        source: r['來源'] || '人工',
        title: String(r['標題'] || ''),
        text: String(r['內容'] || ''),
        media: parseMedia_(r['圖片影片']),
        links: splitList_(r['連結']),
        category: String(r['類別'] || ''),
        grades: String(r['年級'] || '').split(/[,，、\s]+/).map(Number).filter(function (n) { return n >= 1 && n <= 6; }),
        deadline: r['截止日'] ? Utilities.formatDate(new Date(r['截止日']), 'Asia/Taipei', 'yyyy-MM-dd') : '',
        urgent: r['緊急'] === true,
      };
    }),
  };
}

// ---------- 給管理頁呼叫（都要密碼） ----------
function checkPin_(pin) {
  var real = PropertiesService.getScriptProperties().getProperty('PIN');
  if (!real || String(pin) !== real) throw new Error('密碼不對');
}

function apiLogin(pin) { checkPin_(pin); return true; }

// 第一次使用：還沒有密碼時，可以直接在管理頁設定，並自動建立試算表與圖片資料夾
function apiStatus() { return { ready: !!PropertiesService.getScriptProperties().getProperty('PIN') }; }
function apiInit(pin) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var p = PropertiesService.getScriptProperties();
    if (p.getProperty('PIN')) throw new Error('已經設定過密碼了，請直接登入');
    pin = String(pin || '').trim();
    if (pin.length < 6) throw new Error('密碼至少要 6 個字');
    var ss = spreadsheet_();
    p.setProperty('PIN', pin);
    return { sheetUrl: ss.getUrl() };
  } finally { lock.releaseLock(); }
}
function apiSheetUrl(pin) { checkPin_(pin); return spreadsheet_().getUrl(); }

function apiList(pin) {
  checkPin_(pin);
  ensureSchema_();
  var pack = function (r, deleted) {
    return {
      id: String(r['ID']), created: iso_(r['建立時間']), modified: iso_(deleted ? r['刪除時間'] : r['最後修改']), modifiedBy: String((deleted ? r['刪除者'] : r['修改者']) || ''),
      source: r['來源'], author: r['發布者'], status: deleted ? '已刪除' : normStatus_(r['狀態']),
      title: String(r['標題'] || ''), text: String(r['內容'] || ''), media: parseMedia_(r['圖片影片']),
      category: String(r['類別'] || ''), grades: String(r['年級'] || ''),
      deadline: r['截止日'] ? Utilities.formatDate(new Date(r['截止日']), 'Asia/Taipei', 'yyyy-MM-dd') : '',
      urgent: r['緊急'] === true,
    };
  };
  var rows = readAll_().map(function (r) { return pack(r, false); });
  var del = spreadsheet_().getSheetByName(DEL_SHEET);
  if (del && del.getLastRow() > 1) {
    var v = del.getDataRange().getValues(), h = v[0];
    v.slice(1).forEach(function (row) { var o = {}; h.forEach(function (k, i) { o[k] = row[i]; }); rows.push(pack(o, true)); });
  }
  return rows.sort(function (a, b) { return String(b.created).localeCompare(String(a.created)); }).slice(0, 600);
}

function apiLog(pin) {
  checkPin_(pin);
  var sh = spreadsheet_().getSheetByName(LOG_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(100, sh.getLastRow() - 1);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, 5).getValues().reverse().map(function (r) { return { at: iso_(r[0]), who: r[1], action: r[2], id: String(r[3]), title: r[4] }; });
}

// 一次上傳一個檔案（避免超過單次 50MB 的限制），回傳 {id,type,name}
function apiUpload(pin, name, mime, base64) {
  checkPin_(pin);
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), mime, name);
  var f = folder_().createFile(blob);
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { id: f.getId(), type: /^image\//.test(mime) ? 'image' : /^video\//.test(mime) ? 'video' : 'file', name: name };
}

function apiSave(pin, item, author) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = sheet_();
    var now = new Date();
    var text = String(item.text || '').trim();
    if (!text && !(item.media || []).length) throw new Error('內容是空的');
    var values = {
      '來源': item.id ? undefined : '人工',
      '發布者': item.id ? undefined : String(author || '').slice(0, 20),
      '狀態': CONFIG.STATUS.indexOf(item.status) >= 0 ? item.status : '發佈',
      '標題': String(item.title || '').trim(),
      '內容': text,
      '圖片影片': JSON.stringify(item.media || []),
      '連結': extractLinks_(text).join('\n'),
      '類別': item.category || '',
      '年級': item.grades || '',
      '截止日': item.deadline ? new Date(item.deadline + 'T00:00:00+08:00') : '',
      '緊急': !!item.urgent,
      '最後修改': now,
      '修改者': String(author || '').slice(0, 20),
    };
    var id = item.id;
    if (id) {
      var r = findRow_(id);
      if (!r) throw new Error('找不到這則布達，可能已被刪除');
      writeRow_(sh, r, values);
    } else {
      id = Utilities.formatDate(now, 'Asia/Taipei', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10);
      values['ID'] = id; values['建立時間'] = now;
      sh.appendRow(COLS.map(function (c) { return values[c] === undefined ? '' : values[c]; }));
    }
    log_(author, item.id ? '修改（' + values['狀態'] + '）' : '新增（' + values['狀態'] + '）', id, values['標題'] || text.split('\n')[0]);
  } finally { lock.releaseLock(); }
  return { id: id, instant: triggerSite_() };
}

function apiSetStatus(pin, id, status, who) {
  checkPin_(pin);
  if (CONFIG.STATUS.indexOf(status) < 0) throw new Error('狀態不對');
  var r = findRow_(id); if (!r) throw new Error('找不到這則布達');
  var sh = sheet_();
  writeRow_(sh, r, { '狀態': status, '最後修改': new Date(), '修改者': String(who || '').slice(0, 20) });
  log_(who, status === '下架' ? '下架' : status === '發佈' ? '發佈' : '改為' + status, id, sh.getRange(r, col_('標題')).getValue() || String(sh.getRange(r, col_('內容')).getValue()).split('\n')[0]);
  return { instant: triggerSite_() };
}

// 刪除：不真的刪掉，移到「已刪除」工作表（圖片影片保留），需要時可以還原
function apiDelete(pin, id, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = sheet_(), r = findRow_(id); if (!r) return { instant: false };
    var row = sh.getRange(r, 1, 1, COLS.length).getValues()[0];
    var del = sideSheet_(DEL_SHEET, COLS.concat(['刪除時間', '刪除者']));
    del.appendRow(row.concat([new Date(), String(who || '').slice(0, 20)]));
    sh.deleteRow(r);
    log_(who, '刪除', id, row[col_('標題') - 1] || String(row[col_('內容') - 1]).split('\n')[0]);
  } finally { lock.releaseLock(); }
  return { instant: triggerSite_() };
}

function apiRestore(pin, id, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var del = spreadsheet_().getSheetByName(DEL_SHEET); if (!del) throw new Error('找不到已刪除的紀錄');
    var v = del.getDataRange().getValues();
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][0]) === String(id)) {
        var row = v[i].slice(0, COLS.length);
        row[col_('狀態') - 1] = '下架'; row[col_('最後修改') - 1] = new Date(); row[col_('修改者') - 1] = String(who || '').slice(0, 20);
        sheet_().appendRow(row);
        del.deleteRow(i + 1);
        log_(who, '還原（下架狀態）', id, row[col_('標題') - 1] || String(row[col_('內容') - 1]).split('\n')[0]);
        return true;
      }
    }
    throw new Error('找不到這則');
  } finally { lock.releaseLock(); }
}

// ---------- 匯入 LINE 對話紀錄 ----------
// 分析在使用者的手機上完成，只有勾選的布達會送到這裡，其他人的訊息不會離開手機
function apiImportedKeys(pin) {
  checkPin_(pin);
  var sh = sheet_(), last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, col_('LINE訊息'), last - 1, 1).getValues().map(function (r) { return String(r[0]); }).filter(String);
}

function apiImport(pin, list, status, who) {
  checkPin_(pin);
  if (CONFIG.STATUS.indexOf(status) < 0) status = '待審';
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var added = 0, skipped = 0;
  try {
    var sh = sheet_(), last = sh.getLastRow();
    var known = {};
    if (last >= 2) sh.getRange(2, col_('LINE訊息'), last - 1, 1).getValues().forEach(function (r) { if (r[0]) known[String(r[0])] = 1; });
    var now = new Date(), rows = [];
    (list || []).slice(0, 300).forEach(function (a, i) {
      var key = String(a.key || '');
      if (!key || known[key]) { skipped++; return; }
      known[key] = 1;
      var text = String(a.text || '').replace(/@All/gi, '').trim().slice(0, 8000);
      if (!text) { skipped++; return; }
      var v = { 'ID': Utilities.formatDate(now, 'Asia/Taipei', 'yyMMddHHmmss') + ('0' + (i % 100)).slice(-2) + Math.floor(Math.random() * 10),
        '建立時間': new Date(a.ts), '來源': 'LINE匯入', '發布者': String(a.who || '').slice(0, 30), '狀態': status, '標題': '', '內容': text,
        '圖片影片': '[]', '連結': extractLinks_(text).join('\n'), '類別': '', '年級': '', '截止日': '', '緊急': false, '最後修改': now, 'LINE訊息': key };
      rows.push(COLS.map(function (c) { return v[c] === undefined ? '' : v[c]; }));
      added++;
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, COLS.length).setValues(rows);
    if (added) log_(who, '匯入 LINE 紀錄 ' + added + ' 則（' + status + '）', '', '');
  } finally { lock.releaseLock(); }
  return { added: added, skipped: skipped, instant: added && status === '發佈' ? triggerSite_() : false };
}

// ======================= 家長提問議題 =======================
// 三種角色：
//   前台（所有家長）：網站的「家長提問」專區，只看公開的議題，沒有提問人姓名、班級
//   中台（家代）：用個人連結（QR Code）提問、看自己提問的進度與回覆
//   後台（幹部）：審核、整理成議題、回覆、關聯公告、合併、統計

// ---------- 通用的工作表讀寫（欄位用標題對應，之後加欄位不會亂掉） ----------
function tbl_(name, cols) {
  var ss = spreadsheet_(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#FFF2DC'); sh.setFrozenRows(1); }
  var c = sh.getLastColumn(), hs = c ? sh.getRange(1, 1, 1, c).getValues()[0].map(function (x) { return String(x).trim(); }) : [];
  cols.forEach(function (k) { if (hs.indexOf(k) < 0) { sh.getRange(1, hs.length + 1).setValue(k).setFontWeight('bold'); hs.push(k); } });
  return { sh: sh, hs: hs };
}
function trows_(t) {
  var n = t.sh.getLastRow();
  if (n < 2) return [];
  return t.sh.getRange(2, 1, n - 1, t.hs.length).getValues().map(function (r, i) {
    var o = { _r: i + 2 }; t.hs.forEach(function (h, j) { o[h] = r[j]; }); return o;
  }).filter(function (o) { return String(o[t.hs[0]]) !== ''; });
}
function tadd_(t, obj) { t.sh.appendRow(t.hs.map(function (h) { return obj[h] === undefined || obj[h] === null ? '' : obj[h]; })); }
function tset_(t, r, obj) {
  var row = t.sh.getRange(r, 1, 1, t.hs.length).getValues()[0];
  t.hs.forEach(function (h, j) { if (obj[h] !== undefined) row[j] = obj[h]; });
  t.sh.getRange(r, 1, 1, t.hs.length).setValues([row]);
}
function jsonOf_(v, d) { try { return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function ymd_(v) { return v ? Utilities.formatDate(new Date(v), 'Asia/Taipei', 'yyyy-MM-dd') : ''; }
function gradeOf_(cls) { var m = String(cls || '').match(/^\s*([1-6])\d{2}/); return m ? Number(m[1]) : ''; }
function issueId_() { return 'Q' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10); }
function catOk_(main, sub) {
  var c = CONFIG.ISSUE_CATS.filter(function (x) { return x.name === main; })[0];
  if (!c) return { main: '其他', sub: '其他' };
  return { main: main, sub: c.subs.indexOf(sub) >= 0 ? sub : '' };
}
function cleanTl_(a) {
  return (a || []).slice(0, 60).map(function (x) { return { d: String(x.d || '').slice(0, 10), k: TL_KINDS.indexOf(x.k) >= 0 ? x.k : '進度', t: String(x.t || '').slice(0, 3000) }; })
    .filter(function (x) { return x.t.trim(); }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
}
function cleanQa_(a) { return (a || []).slice(0, 40).map(function (x) { return { q: String(x.q || '').slice(0, 500), a: String(x.a || '').slice(0, 3000) }; }).filter(function (x) { return x.q.trim(); }); }
function cleanMedia_(a) {
  return (a || []).filter(function (m) { return m && m.id; }).slice(0, 30).map(function (m) {
    return { id: String(m.id), type: ['image', 'video', 'file'].indexOf(m.type) >= 0 ? m.type : 'file', name: String(m.name || '').slice(0, 80), cap: String(m.cap || '').slice(0, 100), pub: !!m.pub, from: m.from || '' };
  });
}
// 公開的進度名稱：家長在前台看到的
function pubStatus_(st) { return st === '已回覆' ? '已回覆' : st === '結案' ? '已結案' : '追蹤中'; }
function isPublic_(r) { return r['公開'] === '是' && !r['合併至'] && r['狀態'] !== '待審核' && r['狀態'] !== '不處理'; }

// 給管理頁的一筆議題（含提問人等私有欄位）
function issueOut_(r) {
  return {
    id: String(r['ID']), created: iso_(r['建立時間']), date: ymd_(r['事件日期']), source: r['來源'] || '',
    asker: String(r['提問人'] || ''), cls: String(r['班級'] || ''), grade: r['年級'] || '',
    main: r['主分類'] || '其他', sub: r['子分類'] || '', title: String(r['標題'] || ''), question: String(r['提問原文'] || ''),
    summary: String(r['公開摘要'] || ''), status: r['狀態'] || '待審核', pub: r['公開'] === '是',
    replies: jsonOf_(r['回覆'], []), related: jsonOf_(r['關聯公告'], []), media: jsonOf_(r['附件'], []),
    mergedTo: String(r['合併至'] || ''), pinned: r['置頂'] === '是', note: String(r['給提問人說明'] || ''),
    firstReply: iso_(r['首次回覆時間']), modified: iso_(r['最後修改']), modifiedBy: String(r['修改者'] || ''), key: String(r['匯入鍵'] || ''),
    tl: jsonOf_(r['時間軸'], []), qa: jsonOf_(r['問答'], []), major: r['重大'] === '是',
  };
}

// ---------- 網站讀取的公開資料：沒有提問人、班級、原文、來源 ----------
function publicIssues_() {
  var rows = trows_(tbl_(ISS_SHEET, ISS_COLS));
  var askCount = {};
  rows.forEach(function (r) { if (r['合併至']) askCount[r['合併至']] = (askCount[r['合併至']] || 0) + 1; });
  return {
    updatedAt: new Date().toISOString(),
    cats: CONFIG.ISSUE_CATS,
    issues: rows.filter(isPublic_).map(function (r) {
      return {
        id: String(r['ID']), date: ymd_(r['事件日期'] || r['建立時間']), created: ymd_(r['建立時間']), updated: ymd_(r['最後修改']),
        main: r['主分類'] || '其他', sub: r['子分類'] || '', title: String(r['標題'] || ''), summary: String(r['公開摘要'] || ''),
        status: pubStatus_(r['狀態']),
        replies: jsonOf_(r['回覆'], []).filter(function (x) { return x && x.text && x.pub !== false; }).map(function (x) { return { by: x.by, text: x.text, at: x.at }; }),
        related: jsonOf_(r['關聯公告'], []),
        media: jsonOf_(r['附件'], []).filter(function (m) { return m && m.id && m.pub; }).map(function (m) { return { id: m.id, type: m.type, name: m.name || '', cap: m.cap || '' }; }),
        tl: cleanTl_(jsonOf_(r['時間軸'], [])), qa: cleanQa_(jsonOf_(r['問答'], [])), major: r['重大'] === '是',
        pinned: r['置頂'] === '是' || r['重大'] === '是', asks: Math.max(1, Number(r['反映人數']) || 1) + (askCount[r['ID']] || 0),
      };
    }),
  };
}

// 試菜紀錄頁、週報要顯示的「家長反映與校方回覆」：公開的午餐與食安議題，轉成舊試菜網的格式
function lunchQa_() {
  var back = { '溫度與供餐': '溫度與供餐時間', '廠商與合約': '制度與流程' };
  return publicIssues_().issues.filter(function (x) { return x.main === '午餐與食安'; }).map(function (x) {
    var last = x.replies[x.replies.length - 1];
    return { 'ID': x.id, '日期': x.date, '標題': x.title, '反映摘要': x.summary,
      '營養師回覆': last ? (last.by && last.by !== '營養師' ? last.by + '：' : '') + last.text : '',
      '狀態': x.status, '照片連結': '', '分類': back[x.sub] || x.sub || '其他',
      '時間軸': JSON.stringify(x.tl.map(function (t) { return { d: t.d, k: t.k === '提問' ? '提報' : t.k, t: t.t }; })), '問答': JSON.stringify(x.qa),
      '佐證': JSON.stringify(x.media.filter(function (m) { return m.type === 'image'; }).map(function (m) { return { u: 'https://drive.google.com/thumbnail?id=' + m.id + '&sz=w800', c: m.cap || '' }; })),
      '置頂': x.pinned ? '是' : '', '重大': x.major ? '是' : '', '更新時間': x.updated };
  });
}

// ======================= 中台：家代個人連結 =======================
function repByToken_(t) {
  t = String(t || '');
  if (t.length < 16) return null;
  var rt = tbl_(ROSTER_SHEET, ROSTER_COLS);
  return trows_(rt).filter(function (r) { return r['Token'] === t && r['啟用'] !== '否'; })[0] || null;
}
function needRep_(t) { var r = repByToken_(t); if (!r) throw new Error('連結已失效，請向家長會索取新的提問連結'); return r; }

function askView_(r) {
  var o = issueOut_(r), parent = null;
  if (o.mergedTo) {
    parent = trows_(tbl_(ISS_SHEET, ISS_COLS)).filter(function (x) { return String(x['ID']) === o.mergedTo; })[0];
  }
  var src = parent || r, pub = isPublic_(src);
  var st = o.status === '待審核' ? '家長會確認中' : o.status === '不處理' ? '已處理完畢' : (parent ? pubStatus_(parent['狀態']) : pubStatus_(o.status));
  return {
    id: o.id, created: o.created, main: o.main, sub: o.sub, title: o.title, question: o.question, media: o.media,
    status: st, editable: o.status === '待審核' && !o.mergedTo, note: o.note,
    replies: jsonOf_(src['回覆'], []).filter(function (x) { return x && x.text && x.pub !== false; }),
    publicId: pub ? String(src['ID']) : '', publicTitle: pub ? String(src['標題'] || '') : '',
  };
}

function apiAskInfo(t) {
  var rep = needRep_(t);
  var mine = trows_(tbl_(ISS_SHEET, ISS_COLS)).filter(function (r) { return r['提問人'] === rep['姓名'] && r['來源'] === '家代提問'; })
    .sort(function (a, b) { return new Date(b['建立時間']) - new Date(a['建立時間']); }).slice(0, 50).map(askView_);
  return { name: rep['姓名'], cls: String(rep['班級'] || ''), cats: CONFIG.ISSUE_CATS, mine: mine, siteUrl: CONFIG.SITE_URL, fileMb: CONFIG.ASK_FILE_MB, limit: CONFIG.ASK_DAILY_LIMIT };
}

function apiAskUpload(t, name, mime, base64) {
  needRep_(t);
  var bytes = Utilities.base64Decode(base64);
  if (bytes.length > CONFIG.ASK_FILE_MB * 1024 * 1024) throw new Error('檔案超過 ' + CONFIG.ASK_FILE_MB + 'MB');
  var f = folder_().createFile(Utilities.newBlob(bytes, mime, String(name).slice(0, 80)));
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { id: f.getId(), type: /^image\//.test(mime) ? 'image' : /^video\//.test(mime) ? 'video' : 'file', name: String(name).slice(0, 80), pub: false };
}

function apiAskSubmit(t, d) {
  var rep = needRep_(t);
  var text = String(d.question || '').trim();
  if (text.length < 5) throw new Error('請多寫一點內容');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), all = trows_(it), today = ymd_(new Date());
    if (d.id) {
      var r = all.filter(function (x) { return String(x['ID']) === String(d.id) && x['提問人'] === rep['姓名']; })[0];
      if (!r) throw new Error('找不到這則提問');
      if (r['狀態'] !== '待審核') throw new Error('家長會已經開始處理，無法再修改；有補充請另外提問');
      var c0 = catOk_(d.main, d.sub);
      tset_(it, r._r, { '主分類': c0.main, '子分類': c0.sub, '標題': String(d.title || '').slice(0, 60), '提問原文': text.slice(0, 4000), '事件日期': d.date ? new Date(d.date + 'T00:00:00+08:00') : '', '附件': JSON.stringify((d.media || []).slice(0, 6)), '關聯公告': JSON.stringify((d.related || []).slice(0, 3)), '最後修改': new Date(), '修改者': rep['姓名'] });
      log_(rep['姓名'], '家代修改提問', d.id, d.title || text.slice(0, 30));
      return { id: d.id };
    }
    var n = all.filter(function (x) { return x['提問人'] === rep['姓名'] && ymd_(x['建立時間']) === today && x['來源'] === '家代提問'; }).length;
    if (n >= CONFIG.ASK_DAILY_LIMIT) throw new Error('今天已經提問 ' + n + ' 則，明天再來，或直接聯絡家長會');
    var c = catOk_(d.main, d.sub), id = issueId_();
    tadd_(it, {
      'ID': id, '建立時間': new Date(), '事件日期': d.date ? new Date(d.date + 'T00:00:00+08:00') : '', '來源': '家代提問', '提問人': rep['姓名'],
      '班級': String(rep['班級'] || ''), '年級': rep['年級'] || gradeOf_(rep['班級']), '主分類': c.main, '子分類': c.sub,
      '標題': String(d.title || '').slice(0, 60), '提問原文': text.slice(0, 4000), '公開摘要': '', '狀態': '待審核', '公開': '否',
      '回覆': '[]', '關聯公告': JSON.stringify((d.related || []).slice(0, 3)), '附件': JSON.stringify((d.media || []).slice(0, 6)),
      '最後修改': new Date(), '修改者': rep['姓名'],
    });
    var rt = tbl_(ROSTER_SHEET, ROSTER_COLS);
    tset_(rt, rep._r, { '最後使用': new Date() });
    log_(rep['姓名'], '家代提問', id, d.title || text.slice(0, 30));
    return { id: id };
  } finally { lock.releaseLock(); }
}

function apiAskWithdraw(t, id) {
  var rep = needRep_(t);
  var it = tbl_(ISS_SHEET, ISS_COLS);
  var r = trows_(it).filter(function (x) { return String(x['ID']) === String(id) && x['提問人'] === rep['姓名']; })[0];
  if (!r) throw new Error('找不到這則提問');
  if (r['狀態'] !== '待審核') throw new Error('家長會已經開始處理，無法撤回');
  archiveIssue_(it, r, rep['姓名'] + '（家代撤回）');
  log_(rep['姓名'], '家代撤回提問', id, r['標題'] || String(r['提問原文']).slice(0, 30));
  return true;
}

// 最近的公告標題，讓家代提問時可以選「跟哪一則公告有關」
function apiAskRecent(t) {
  needRep_(t);
  return recentPosts_();
}
function apiPosts(pin) {
  checkPin_(pin);
  return recentPosts_();
}
function recentPosts_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('recentPosts');
  if (hit) return JSON.parse(hit);
  var out = [];
  try {
    var res = UrlFetchApp.fetch(CONFIG.SITE_URL + 'data/items.json', { muteHttpExceptions: true });
    if (res.getResponseCode() === 200) {
      out = (JSON.parse(res.getContentText()).items || []).filter(function (x) { return x.ai && x.ai.audience !== 'staff'; }).slice(0, 80)
        .map(function (x) { return { id: x.id, title: x.title, src: x.source === 'school' ? '學校' : '家長會', date: x.posted, url: x.url || '' }; });
    }
  } catch (e) {}
  cache.put('recentPosts', JSON.stringify(out), 600);
  return out;
}

// ======================= 後台：議題管理 =======================
function apiIssueList(pin) {
  checkPin_(pin);
  var rows = trows_(tbl_(ISS_SHEET, ISS_COLS)).map(issueOut_);
  var del = spreadsheet_().getSheetByName(ISS_DEL_SHEET), deleted = [];
  if (del) deleted = trows_(tbl_(ISS_DEL_SHEET, ISS_COLS.concat(['刪除時間', '刪除者']))).map(function (r) { var o = issueOut_(r); o.deleted = true; o.status = '已刪除'; o.modified = iso_(r['刪除時間']); o.modifiedBy = String(r['刪除者'] || ''); return o; });
  return { issues: rows.concat(deleted), cats: CONFIG.ISSUE_CATS, statuses: CONFIG.ISSUE_STATUS, replyBy: CONFIG.REPLY_BY, semester: CONFIG.SEMESTER_START };
}

function apiIssueSave(pin, d, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), c = catOk_(d.main, d.sub);
    var replies = (d.replies || []).filter(function (x) { return x && String(x.text || '').trim(); }).map(function (x) {
      return { by: CONFIG.REPLY_BY.indexOf(x.by) >= 0 ? x.by : '其他', text: String(x.text).trim().slice(0, 4000), at: x.at || ymd_(new Date()), src: x.src || '後台', pub: x.pub !== false };
    });
    var status = CONFIG.ISSUE_STATUS.indexOf(d.status) >= 0 ? d.status : '處理中';
    if (replies.length && (status === '處理中' || status === '已轉達' || status === '待審核')) status = '已回覆';
    var v = {
      '事件日期': d.date ? new Date(d.date + 'T00:00:00+08:00') : '', '主分類': c.main, '子分類': c.sub,
      '標題': String(d.title || '').trim().slice(0, 80), '公開摘要': String(d.summary || '').trim().slice(0, 2000), '狀態': status,
      '公開': d.pub ? '是' : '否', '回覆': JSON.stringify(replies), '關聯公告': JSON.stringify((d.related || []).slice(0, 8)),
      '附件': JSON.stringify(cleanMedia_(d.media)), '置頂': d.pinned ? '是' : '', '給提問人說明': String(d.note || '').slice(0, 1000),
      '時間軸': JSON.stringify(cleanTl_(d.tl)), '問答': JSON.stringify(cleanQa_(d.qa)), '重大': d.major ? '是' : '',
      '最後修改': new Date(), '修改者': String(who || '').slice(0, 20),
    };
    if (d.pub && !v['標題']) throw new Error('公開前請填標題');
    if (d.pub && !v['公開摘要']) throw new Error('公開前請寫公開摘要（不要放提問人姓名、班級）');
    var id = d.id;
    if (id) {
      var r = trows_(it).filter(function (x) { return String(x['ID']) === String(id); })[0];
      if (!r) throw new Error('找不到這則議題');
      if (replies.length && !r['首次回覆時間']) v['首次回覆時間'] = new Date();
      if (d.question !== undefined && r['來源'] !== '家代提問') v['提問原文'] = String(d.question).slice(0, 4000);
      if (d.asker !== undefined && r['來源'] !== '家代提問') { v['提問人'] = String(d.asker || '').slice(0, 30); v['班級'] = String(d.cls || ''); v['年級'] = gradeOf_(d.cls); }
      tset_(it, r._r, v);
      log_(who, '修改議題（' + status + (d.pub ? '・公開' : '') + '）', id, v['標題'] || String(r['提問原文']).slice(0, 30));
    } else {
      id = issueId_();
      v['ID'] = id; v['建立時間'] = new Date(); v['來源'] = d.source || '幹部新增'; v['提問原文'] = String(d.question || '').slice(0, 4000);
      v['提問人'] = String(d.asker || '').slice(0, 30); v['班級'] = String(d.cls || ''); v['年級'] = gradeOf_(d.cls);
      if (replies.length) v['首次回覆時間'] = new Date();
      tadd_(it, v);
      log_(who, '新增議題（' + status + '）', id, v['標題'] || v['提問原文'].slice(0, 30));
    }
  } finally { lock.releaseLock(); }
  return { id: id, instant: d.pub ? triggerSite_() : false };
}

// 快速動作：公開／不公開、改進度、合併、取消合併、不處理（結案）、刪除、還原
function apiIssueAction(pin, id, action, who, extra) {
  checkPin_(pin);
  extra = extra || {};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), all = trows_(it);
    var r = all.filter(function (x) { return String(x['ID']) === String(id); })[0];
    if (action === 'restore') return restoreIssue_(id, who);
    if (!r) throw new Error('找不到這則議題');
    var now = new Date(), title = r['標題'] || String(r['提問原文']).slice(0, 30), patch = { '最後修改': now, '修改者': String(who || '').slice(0, 20) };
    if (action === 'publish') {
      if (!r['標題'] || !r['公開摘要']) throw new Error('請先按「編輯」填好標題與公開摘要');
      patch['公開'] = '是'; if (r['狀態'] === '待審核') patch['狀態'] = '處理中';
    } else if (action === 'unpublish') patch['公開'] = '否';
    else if (action === 'status') {
      if (CONFIG.ISSUE_STATUS.indexOf(extra.status) < 0) throw new Error('進度不對');
      patch['狀態'] = extra.status;
    } else if (action === 'reject') {
      patch['狀態'] = '不處理'; patch['公開'] = '否'; patch['給提問人說明'] = String(extra.note || '').slice(0, 1000);
    } else if (action === 'merge') {
      var p = all.filter(function (x) { return String(x['ID']) === String(extra.into); })[0];
      if (!p || String(p['ID']) === String(id)) throw new Error('請選另一則議題');
      if (p['合併至']) throw new Error('那一則已經併入別的議題，請選主議題');
      patch['合併至'] = String(p['ID']); patch['公開'] = '否'; if (r['狀態'] === '待審核') patch['狀態'] = '處理中';
      all.filter(function (x) { return String(x['合併至']) === String(id); }).forEach(function (c) { tset_(it, c._r, { '合併至': String(p['ID']) }); });
      tset_(it, p._r, { '最後修改': now, '修改者': patch['修改者'] });
    } else if (action === 'unmerge') patch['合併至'] = '';
    else if (action === 'delete') {
      all.filter(function (x) { return String(x['合併至']) === String(id); }).forEach(function (c) { tset_(it, c._r, { '合併至': '', '狀態': '結案', '公開': '否' }); });
      archiveIssue_(it, r, who);
      log_(who, '刪除議題', id, title);
      return { instant: triggerSite_() };
    } else throw new Error('不認得的動作');
    tset_(it, r._r, patch);
    log_(who, { publish: '公開議題', unpublish: '取消公開', status: '進度改為' + extra.status, reject: '不處理（結案）', merge: '併入 ' + extra.into, unmerge: '取消合併' }[action], id, title);
  } finally { lock.releaseLock(); }
  return { instant: triggerSite_() };
}

function archiveIssue_(it, r, who) {
  var del = tbl_(ISS_DEL_SHEET, ISS_COLS.concat(['刪除時間', '刪除者']));
  var o = {}; it.hs.forEach(function (h) { o[h] = r[h]; }); o['刪除時間'] = new Date(); o['刪除者'] = String(who || '').slice(0, 30);
  tadd_(del, o);
  it.sh.deleteRow(r._r);
}
function restoreIssue_(id, who) {
  var del = tbl_(ISS_DEL_SHEET, ISS_COLS.concat(['刪除時間', '刪除者'])), r = trows_(del).filter(function (x) { return String(x['ID']) === String(id); })[0];
  if (!r) throw new Error('找不到已刪除的這則');
  var it = tbl_(ISS_SHEET, ISS_COLS), o = {};
  ISS_COLS.forEach(function (h) { o[h] = r[h]; });
  o['公開'] = '否'; o['最後修改'] = new Date(); o['修改者'] = String(who || '').slice(0, 20);
  tadd_(it, o); del.sh.deleteRow(r._r);
  log_(who, '還原議題（不公開）', id, r['標題'] || '');
  return { instant: false };
}

// LINE 對話匯入的提問（分析在手機上完成，只送來勾選的；姓名已遮蔽）
// 家代群對話匯入：新增議題（可直接上架），或補充到既有議題（加回覆與時間軸）
function apiIssueImport(pin, list, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var added = 0, merged = 0, updated = 0, skipped = 0;
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), all = trows_(it), keys = {}, byId = {};
    all.forEach(function (r) { if (r['匯入鍵']) keys[r['匯入鍵']] = 1; byId[r['ID']] = r; });
    var st = function (s) { return CONFIG.ISSUE_STATUS.indexOf(s) >= 0 && s !== '待審核' ? s : ''; };
    (list || []).slice(0, 200).forEach(function (a) {
      if (!a.key || keys[a.key]) { skipped++; return; }
      keys[a.key] = 1;
      var day = new Date(a.ts), ds = ymd_(day);
      var replies = (a.replies || []).filter(function (x) { return x && String(x.text || '').trim(); }).map(function (x) { return { by: CONFIG.REPLY_BY.indexOf(x.by) >= 0 ? x.by : '家長會', text: String(x.text).slice(0, 4000), at: x.at || ds, src: 'LINE匯入', pub: true }; });
      var old = a.into ? byId[a.into] : null;
      if (old) {   // 補充到既有議題
        var tl = jsonOf_(old['時間軸'], []);
        if (String(a.summary || '').trim()) tl.push({ d: ds, k: '提問', t: String(a.summary).slice(0, 3000) });
        replies.forEach(function (r) { tl.push({ d: r.at, k: '說明', t: r.by + '：' + r.text.slice(0, 3000) }); });
        var v = { '時間軸': JSON.stringify(cleanTl_(tl)), '回覆': JSON.stringify(jsonOf_(old['回覆'], []).concat(replies)), '反映人數': Number(old['反映人數'] || 1) + Number(a.asks || 1),
          '最後修改': new Date(), '修改者': String(who || '').slice(0, 20) };
        if (st(a.status)) v['狀態'] = st(a.status);
        if (replies.length && !old['首次回覆時間']) v['首次回覆時間'] = day;
        tset_(it, old._r, v); updated++;
        return;
      }
      var c = catOk_(a.main, a.sub), pub = !!a.pub && String(a.title || '').trim() && String(a.summary || '').trim();
      var v2 = { 'ID': issueId_() + added, '建立時間': day, '事件日期': day, '來源': 'LINE匯入', '提問人': String(a.asker || '').slice(0, 30),
        '班級': String(a.cls || ''), '年級': gradeOf_(a.cls), '主分類': c.main, '子分類': c.sub, '標題': String(a.title || '').slice(0, 80),
        '提問原文': String(a.question || '').slice(0, 4000), '公開摘要': String(a.summary || '').slice(0, 2000), '狀態': st(a.status) || (replies.length ? '已回覆' : '處理中'),
        '公開': pub ? '是' : '否', '回覆': JSON.stringify(replies), '關聯公告': '[]', '附件': '[]', '合併至': a.mergeInto || '', '反映人數': Math.max(1, Number(a.asks) || 1),
        '首次回覆時間': replies.length ? new Date(a.replyTs || a.ts) : '', '最後修改': new Date(), '修改者': String(who || '').slice(0, 20), '匯入鍵': a.key };
      tadd_(it, v2);
      if (a.mergeInto) merged++; else added++;
    });
    if (added + merged + updated) log_(who, '家代群對話匯入：新增 ' + added + ' 則、補充 ' + updated + ' 則', '', '');
  } finally { lock.releaseLock(); }
  return { added: added, merged: merged, updated: updated, skipped: skipped };
}

// 家代改名時，提問人一起改（試菜後台改名會呼叫）
function renameAsker_(oldName, name, cls) {
  var it = tbl_(ISS_SHEET, ISS_COLS);
  trows_(it).forEach(function (x) { if (x['提問人'] === oldName) tset_(it, x._r, { '提問人': name, '班級': cls, '年級': gradeOf_(cls) }); });
}

// 舊試菜網備份裡的議題 → 家長提問（午餐與食安）。照片、圖說、隱藏、時間軸、Q&A、重大事件、合併、家代提報都保留
function importLunchIssues_(list, who) {
  var it = tbl_(ISS_SHEET, ISS_COLS), keys = {}, n = 0;
  trows_(it).forEach(function (r) { if (r['匯入鍵']) keys[r['匯入鍵']] = r; });
  var sub = { '食安與衛生': '食安與衛生', '菜色與份量': '菜色與份量', '溫度與供餐時間': '溫度與供餐', '特殊飲食／過敏': '特殊飲食／過敏', '制度與流程': '廠商與合約' };
  var prog = function (r) {
    var p = r['進度']; if (['待查證', '已轉達', '已回覆', '持續追蹤', '結案'].indexOf(p) < 0) p = r['狀態'] === '追蹤中' ? '已轉達' : r['狀態'] === '已結案' ? '結案' : r['狀態'] ? '已回覆' : '待查證';
    return p;
  };
  // 1.x 用「試菜網議題搬移」搬過的議題 ID 不同：合併對照用實際的 ID
  var idOf = function (x) { var old = keys['lunch:' + x]; return old ? String(old['ID']) : 'L' + String(x).replace(/[^\w]/g, ''); };
  var day = function (v) { var m = String(v || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? new Date(m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) + 'T12:00:00+08:00') : ''; };
  var fileId = function (u) { var m = String(u || '').match(/[?&]id=([\w-]{20,})|\/d\/([\w-]{20,})/); return m ? (m[1] || m[2]) : ''; };
  list.forEach(function (r) {
    if (!r || !r['ID']) return;
    var key = 'lunch:' + r['ID'], had = keys[key];
    var p = prog(r), rep = r['來源'] === '家代提報', orig = jsonOf_(r['原始提報'], null);
    var st = p === '待查證' ? (rep ? '待審核' : '處理中') : p === '持續追蹤' ? '處理中' : p;
    var pub = r['公開'] !== '否' && !r['合併至'] && p !== '待查證';
    var cats = String(r['分類'] || '').split(',').filter(Boolean);
    var ev = String(r['照片連結'] || '').split(',').filter(Boolean).map(function (u) { return { u: u, c: '' }; }).concat(jsonOf_(r['佐證'], []));
    var media = ev.map(function (e) { var id = fileId(e.u); return id ? { id: id, type: 'image', name: '', cap: String(e.c || ''), pub: !e.h, from: e.f === '家代' ? 'rep' : '' } : null; }).filter(Boolean);
    var reply = String(r['回覆'] || '').trim(), upd = day(r['更新時間']) || day(r['日期']);
    if (had) {
      // 已經搬過（1.x 只搬了文字）：補上照片、時間軸、Q&A、重大事件、提問人等，不動幹部後來改過的標題摘要回覆
      if (had === true) return;
      var fill = {};
      if (!jsonOf_(had['附件'], []).length && media.length) fill['附件'] = JSON.stringify(media);
      if (!jsonOf_(had['時間軸'], []).length) fill['時間軸'] = JSON.stringify(cleanTl_(jsonOf_(r['時間軸'], []).map(function (x) { return { d: x.d, k: x.k === '提報' ? '提問' : x.k, t: x.t }; })));
      if (!jsonOf_(had['問答'], []).length) fill['問答'] = JSON.stringify(cleanQa_(jsonOf_(r['問答'], [])));
      if (r['重大'] === '是') fill['重大'] = '是';
      if (!had['提問人'] && r['提報人']) { fill['提問人'] = String(r['提報人']); fill['班級'] = String(r['班級'] || ''); fill['年級'] = gradeOf_(r['班級']); }
      if (!had['子分類'] && sub[cats[0]]) fill['子分類'] = sub[cats[0]];
      if (r['合併至'] && !had['合併至']) { fill['合併至'] = idOf(r['合併至']); fill['公開'] = '否'; }
      if (!had['給提問人說明'] && r['處理說明']) fill['給提問人說明'] = String(r['處理說明']);
      if (Object.keys(fill).length) { fill['最後修改'] = new Date(); fill['修改者'] = String(who || '').slice(0, 20); tset_(it, had._r, fill); n++; }
      keys[key] = true;
      return;
    }
    keys[key] = true;
    tadd_(it, {
      'ID': idOf(r['ID']), '建立時間': day(r['建立時間']) || day(r['日期']) || new Date(), '事件日期': day(r['日期']),
      '來源': rep ? '家代提問' : '試菜網' + (r['來源'] && r['來源'] !== '幹部' ? '・' + r['來源'] : ''), '提問人': String(r['提報人'] || ''), '班級': String(r['班級'] || ''), '年級': gradeOf_(r['班級']),
      '主分類': '午餐與食安', '子分類': sub[cats[0]] || '', '標題': String(r['標題'] || ''), '提問原文': orig ? String(orig.text || '') : String(r['摘要'] || ''),
      '公開摘要': String(r['摘要'] || ''), '狀態': st, '公開': pub ? '是' : '否',
      '回覆': JSON.stringify(reply ? [{ by: '營養師', text: reply, at: upd ? ymd_(upd) : '', src: '試菜網', pub: true }] : []),
      '關聯公告': '[]', '附件': JSON.stringify(media), '合併至': r['合併至'] ? idOf(r['合併至']) : '', '置頂': r['置頂'] === '是' ? '是' : '',
      '給提問人說明': String(r['處理說明'] || ''), '首次回覆時間': reply ? upd : '', '最後修改': new Date(), '修改者': String(who || '').slice(0, 20), '匯入鍵': key,
      '時間軸': JSON.stringify(cleanTl_(jsonOf_(r['時間軸'], []).map(function (x) { return { d: x.d, k: x.k === '提報' ? '提問' : x.k, t: x.t }; }))),
      '問答': JSON.stringify(cleanQa_(jsonOf_(r['問答'], []))), '重大': r['重大'] === '是' ? '是' : '',
    });
    n++;
  });
  if (n) log_(who, '從試菜網備份搬入議題 ' + n + ' 則', '', '');
  return n;
}

// （舊版）試菜網的公開議題一次搬過來。2.0 起改用「試菜 → 設定 → 從舊試菜網搬資料」整份搬，這裡保留給還沒搬的人
function apiLunchImport(pin, who) {
  checkPin_(pin);
  var res = UrlFetchApp.fetch(CONFIG.LUNCH_GAS_URL + '?action=public', { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('試菜網讀取失敗（' + res.getResponseCode() + '）');
  var q = (JSON.parse(res.getContentText()).q || []);
  var map = { '食安與衛生': '食安與衛生', '菜色與份量': '菜色與份量', '溫度與供餐時間': '溫度與供餐', '特殊飲食／過敏': '特殊飲食／過敏', '制度與流程': '廠商與合約' };
  var stMap = { '追蹤中': '處理中', '已回覆': '已回覆', '已改善結案': '結案' };
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var added = 0, skipped = 0;
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), keys = {};
    trows_(it).forEach(function (r) { if (r['匯入鍵']) keys[r['匯入鍵']] = 1; });
    q.forEach(function (x) {
      var key = 'lunch:' + x['ID'];
      if (keys[key]) { skipped++; return; }
      var cat = String(x['分類'] || '').split(/[,，、]/)[0];
      var reply = String(x['營養師回覆'] || '').trim();
      var media = jsonOf_(x['佐證'], []).map(function (p) { var m = String(p.u || '').match(/[-\w]{25,}/); return m ? { id: m[0], type: 'image', name: p.c || '', pub: true } : null; }).filter(Boolean);
      tadd_(it, { 'ID': issueId_() + added, '建立時間': x['日期'] ? new Date(x['日期'] + 'T12:00:00+08:00') : new Date(), '事件日期': x['日期'] ? new Date(x['日期'] + 'T12:00:00+08:00') : '',
        '來源': '試菜網匯入', '主分類': '午餐與食安', '子分類': map[cat] || '', '標題': x['標題'] || '', '提問原文': x['反映摘要'] || '', '公開摘要': x['反映摘要'] || '',
        '狀態': stMap[x['狀態']] || '處理中', '公開': '是', '回覆': JSON.stringify(reply ? [{ by: '營養師', text: reply, at: x['更新時間'] || x['日期'] || '', src: '試菜網', pub: true }] : []),
        '關聯公告': '[]', '附件': JSON.stringify(media), '置頂': x['置頂'] === '是' ? '是' : '', '首次回覆時間': reply ? (x['更新時間'] ? new Date(String(x['更新時間']).slice(0, 10) + 'T12:00:00+08:00') : (x['日期'] ? new Date(x['日期'] + 'T12:00:00+08:00') : new Date())) : '',
        '最後修改': new Date(), '修改者': String(who || '').slice(0, 20), '匯入鍵': key });
      added++;
    });
    if (added) log_(who, '從試菜網匯入議題 ' + added + ' 則', '', '');
  } finally { lock.releaseLock(); }
  return { added: added, skipped: skipped, instant: added ? triggerSite_() : false };
}

// ======================= 後台：家代名冊與個人連結 =======================
function apiRoster(pin) {
  checkPin_(pin);
  var counts = {};
  trows_(tbl_(ISS_SHEET, ISS_COLS)).forEach(function (r) { if (r['提問人']) counts[r['提問人']] = (counts[r['提問人']] || 0) + 1; });
  return trows_(tbl_(ROSTER_SHEET, ROSTER_COLS)).map(function (r) {
    return { name: String(r['姓名']), cls: String(r['班級'] || ''), grade: r['年級'] || '', token: String(r['Token'] || ''), on: r['啟用'] !== '否', lastUsed: iso_(r['最後使用']), asks: counts[r['姓名']] || 0 };
  }).sort(function (a, b) { return a.cls < b.cls ? -1 : a.cls > b.cls ? 1 : a.name < b.name ? -1 : 1; });
}

// lines：[{cls, name}]；mode：add＝只新增沒有的，replace＝名冊以這份為準（沒列到的停用）
function apiRosterImport(pin, lines, mode, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  var added = 0, updated = 0, off = 0;
  try {
    var t = tbl_(ROSTER_SHEET, ROSTER_COLS), rows = trows_(t), seen = {};
    (lines || []).forEach(function (l) {
      var name = String(l.name || '').trim(), cls = String(l.cls || '').trim();
      if (!name) return;
      seen[name] = 1;
      var r = rows.filter(function (x) { return x['姓名'] === name; })[0];
      if (r) { tset_(t, r._r, { '班級': cls || r['班級'], '年級': gradeOf_(cls || r['班級']), '啟用': '是' }); updated++; }
      else { tadd_(t, { '姓名': name, '班級': cls, '年級': gradeOf_(cls), 'Token': newToken_(), '啟用': '是', '建立時間': new Date() }); added++; }
    });
    if (mode === 'replace') rows.forEach(function (r) { if (!seen[r['姓名']] && r['啟用'] !== '否') { tset_(t, r._r, { '啟用': '否' }); off++; } });
    log_(who, '家代名冊匯入：新增 ' + added + '、更新 ' + updated + (off ? '、停用 ' + off : ''), '', '');
  } finally { lock.releaseLock(); }
  return { added: added, updated: updated, off: off };
}

// action：reset（換新連結，舊 QR 失效）、on、off、delete、rename（extra.name、extra.cls）、resetAll
function apiRosterAction(pin, name, action, who, extra) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var t = tbl_(ROSTER_SHEET, ROSTER_COLS), rows = trows_(t);
    if (action === 'resetAll') {
      rows.forEach(function (r) { tset_(t, r._r, { 'Token': newToken_() }); });
      log_(who, '全部家代換新提問連結（舊 QR 失效）', '', rows.length + ' 位');
      return true;
    }
    var r = rows.filter(function (x) { return x['姓名'] === name; })[0];
    if (!r) throw new Error('找不到這位家代');
    if (action === 'reset') tset_(t, r._r, { 'Token': newToken_() });
    else if (action === 'on' || action === 'off') tset_(t, r._r, { '啟用': action === 'on' ? '是' : '否' });
    else if (action === 'delete') t.sh.deleteRow(r._r);
    else if (action === 'rename') {
      var nn = String(extra.name || '').trim(), nc = String(extra.cls || '').trim();
      if (!nn) throw new Error('姓名不能空白');
      if (nn !== name && rows.some(function (x) { return x['姓名'] === nn; })) throw new Error('已經有同名的家代');
      tset_(t, r._r, { '姓名': nn, '班級': nc, '年級': gradeOf_(nc) });
      if (nn !== name) {
        var it = tbl_(ISS_SHEET, ISS_COLS);
        trows_(it).forEach(function (x) { if (x['提問人'] === name) tset_(it, x._r, { '提問人': nn, '班級': nc, '年級': gradeOf_(nc) }); });
      }
    } else throw new Error('不認得的動作');
    log_(who, { reset: '換新提問連結', on: '啟用家代', off: '停用家代', delete: '刪除家代', rename: '修改家代資料' }[action], '', name);
  } finally { lock.releaseLock(); }
  return true;
}
function newToken_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); }
function apiExecUrl(pin) { checkPin_(pin); return ScriptApp.getService().getUrl(); }

// ======================= 網站設定：相關連結 =======================
function linksAll_() {
  var t = tbl_(LINKS_SHEET, LINK_COLS), rows = trows_(t);
  if (!rows.length) {
    CONFIG.DEFAULT_LINKS.forEach(function (l, i) { tadd_(t, { '名稱': l.name, '網址': l.url, '說明': l.note, '顯示': l.url ? '是' : '否', '排序': i + 1 }); });
    rows = trows_(t);
  }
  return rows.map(function (r) { return { name: String(r['名稱']), url: String(r['網址'] || ''), note: String(r['說明'] || ''), on: r['顯示'] === '是', order: Number(r['排序']) || 99 }; })
    .sort(function (a, b) { return a.order - b.order; });
}
function apiLinks(pin) { checkPin_(pin); return linksAll_(); }
function apiLinksSave(pin, list, who) {
  checkPin_(pin);
  var t = tbl_(LINKS_SHEET, LINK_COLS), n = t.sh.getLastRow();
  if (n > 1) t.sh.getRange(2, 1, n - 1, t.hs.length).clearContent();
  (list || []).filter(function (l) { return String(l.name || '').trim(); }).slice(0, 30).forEach(function (l, i) {
    var url = String(l.url || '').trim();
    if (url && !/^https?:\/\//.test(url)) throw new Error('「' + l.name + '」的網址要以 https:// 開頭');
    tadd_(t, { '名稱': String(l.name).trim().slice(0, 20), '網址': url, '說明': String(l.note || '').slice(0, 60), '顯示': l.on && url ? '是' : '否', '排序': i + 1 });
  });
  log_(who, '修改網站相關連結', '', '');
  return { instant: triggerSite_() };
}
function publicSite_() {
  var st = settings_();
  return { updatedAt: new Date().toISOString(), version: APP_VERSION, credit: st.credit, contact: st.contact, vapidPublic: pushCfg_().pub,
    links: linksAll_().filter(function (l) { return l.on && l.url && !/115dmpa?slunch/.test(l.url); }).map(function (l) { return { name: l.name, url: l.url, note: l.note }; }), issueCats: CONFIG.ISSUE_CATS };
}

// ======================= LINE 小幫手（預留） =======================
// 啟用方式見 README：在 LINE Developers 建立 Messaging API，Webhook 網址填「部署網址?key=你的密鑰」
// 2.2：設定改在後台「⚙️ 網站設定 → LINE 小幫手」（手機也能操作），這裡只放共用的部分。
// 群組角色：lunch＝試菜群（整理試菜回報，見 32-line-lunch.js）、board＝家代群（只記錄幹部布達）、空白＝不處理。
var LINE_P = function () { return PropertiesService.getScriptProperties(); };
function lineGroups_() { try { return JSON.parse(LINE_P().getProperty('LINE_GROUPS') || '{}'); } catch (e) { return {}; } }
function lineGroupsSave_(g) { LINE_P().setProperty('LINE_GROUPS', JSON.stringify(g)); }
function lineStat_(o) {
  var s; try { s = JSON.parse(LINE_P().getProperty('LINE_STAT') || '{}'); } catch (e) { s = {}; }
  if (o) { Object.keys(o).forEach(function (k) { s[k] = o[k]; }); LINE_P().setProperty('LINE_STAT', JSON.stringify(s)); }
  return s;
}
function lineApi_(path, data) {
  var o = { headers: { Authorization: 'Bearer ' + LINE_P().getProperty('LINE_TOKEN') }, muteHttpExceptions: true };
  return UrlFetchApp.fetch((data ? 'https://api-data.line.me' : 'https://api.line.me') + path, o);
}
function lineGroupName_(gid) {
  var r = lineApi_('/v2/bot/group/' + gid + '/summary');
  return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()).groupName : '';
}

// ---- 後台 API ----
function apiLine(pin) {
  checkPin_(pin);
  var p = LINE_P(), g = lineGroups_();
  return { hasToken: !!p.getProperty('LINE_TOKEN'), hasSecret: !!p.getProperty('LINE_SECRET'), key: p.getProperty('LINE_KEY') || '',
    groups: Object.keys(g).map(function (id) { return { id: id, name: g[id].name || '', role: g[id].role || '', at: g[id].at || '', left: !!g[id].left }; }),
    stat: lineStat_(), autoLunch: p.getProperty('LINE_AUTO_LUNCH') !== '0' };
}
function apiLineSave(pin, o, who) {
  checkPin_(pin);
  var p = LINE_P(); o = o || {};
  if (o.token) p.setProperty('LINE_TOKEN', String(o.token).trim());
  if (o.secret) p.setProperty('LINE_SECRET', String(o.secret).trim());
  if (!p.getProperty('LINE_KEY')) p.setProperty('LINE_KEY', Utilities.getUuid().replace(/-/g, ''));
  var bot = null;
  if (p.getProperty('LINE_TOKEN')) {
    var r = lineApi_('/v2/bot/info');
    if (r.getResponseCode() !== 200) throw new Error('LINE 不接受這組 Channel access token（' + r.getResponseCode() + '），請確認是「長期」的那組、整串都有複製到');
    bot = JSON.parse(r.getContentText());
  }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'cleanupLine') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('cleanupLine').timeBased().everyDays(1).atHour(3).create();
  log_(who, '設定 LINE 小幫手', '', '');
  var res = apiLine(pin); res.bot = bot ? (bot.displayName || '') : ''; return res;
}
function apiLineGroup(pin, id, role, who) {
  checkPin_(pin);
  var g = lineGroups_(); if (!g[id]) throw new Error('找不到這個群組');
  g[id].role = ['lunch', 'board'].indexOf(role) >= 0 ? role : '';
  if (!g[id].name) g[id].name = lineGroupName_(id);
  lineGroupsSave_(g); log_(who, 'LINE 群組設定：' + (g[id].name || id) + ' → ' + (g[id].role || '不處理'), '', '');
  return apiLine(pin);
}
function apiLineAuto(pin, on, who) {
  checkPin_(pin); LINE_P().setProperty('LINE_AUTO_LUNCH', on ? '1' : '0'); log_(who, 'LINE 試菜回報：' + (on ? '對到名冊就直接上線' : '一律先待審'), '', ''); return apiLine(pin);
}
function apiLineKeyReset(pin, who) {
  checkPin_(pin); LINE_P().setProperty('LINE_KEY', Utilities.getUuid().replace(/-/g, '')); log_(who, '重設 LINE Webhook 網址', '', ''); return apiLine(pin);
}

// 檢查連線：讀 LINE 那邊設定的 Webhook 網址與開關，必要時幫忙填好，再請 LINE 送一次測試
function apiLineCheck(pin, hook, fix, who) {
  checkPin_(pin);
  if (!LINE_P().getProperty('LINE_TOKEN')) throw new Error('請先完成第 1 步（貼上金鑰）');
  hook = String(hook || ''); if (hook.indexOf('?key=' + LINE_P().getProperty('LINE_KEY')) < 0) throw new Error('Webhook 網址不對，請重新整理後台再試');
  if (fix) {
    var w = UrlFetchApp.fetch('https://api.line.me/v2/bot/channel/webhook/endpoint', { method: 'put', contentType: 'application/json', payload: JSON.stringify({ endpoint: hook }),
      headers: { Authorization: 'Bearer ' + LINE_P().getProperty('LINE_TOKEN') }, muteHttpExceptions: true });
    if (w.getResponseCode() !== 200) throw new Error('LINE 不讓我們填網址（' + w.getResponseCode() + '）：' + w.getContentText().slice(0, 120));
    log_(who, '自動設定 LINE Webhook 網址', '', '');
  }
  var g = lineApi_('/v2/bot/channel/webhook/endpoint'), info = g.getResponseCode() === 200 ? JSON.parse(g.getContentText()) : {};
  var cache = CacheService.getScriptCache(), before = cache.get('line_ping') || '';
  var t = UrlFetchApp.fetch('https://api.line.me/v2/bot/channel/webhook/test', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ endpoint: hook }),
    headers: { Authorization: 'Bearer ' + LINE_P().getProperty('LINE_TOKEN') }, muteHttpExceptions: true });
  var test = t.getResponseCode() === 200 ? JSON.parse(t.getContentText()) : { success: false, reason: 'HTTP ' + t.getResponseCode() };
  var reached = false;
  for (var i = 0; i < 4 && !reached; i++) { if (i) Utilities.sleep(1000); reached = (cache.get('line_ping') || '') !== before; }
  return { endpoint: info.endpoint || '', active: !!info.active, same: info.endpoint === hook, test: test, reached: reached, line: apiLine(pin) };
}

// 由 95-pages.js 的 doPost 轉過來（網址上有 ?key= 的才是 LINE）
function lineWebhook_(e) {
  var p = LINE_P();
  // Apps Script 讀不到 LINE 的簽章標頭，所以用網址上的密鑰確認是 LINE 送來的
  if (!p.getProperty('LINE_KEY') || !e || !e.parameter || e.parameter.key !== p.getProperty('LINE_KEY')) return ContentService.createTextOutput('forbidden');
  // 記下「LINE 有連到這裡」（用快取，後台檢查時才讀得到最新的；指令碼屬性在同一次執行中可能讀到舊值）
  try { CacheService.getScriptCache().put('line_ping', String(Date.now()), 21600); } catch (x) {}
  var body; try { body = JSON.parse(e.postData.contents || '{}'); } catch (x) { return ContentService.createTextOutput('OK'); }
  var evs = body.events || [], g = lineGroups_(), changed = false, board = false, n = 0;
  try {
    evs.forEach(function (ev) {
      var src = ev.source || {}, gid = src.groupId; if (src.type !== 'group' || !gid) return;
      if (!g[gid]) { g[gid] = { name: '', role: '', at: new Date().toISOString() }; changed = true; }
      if (ev.type === 'join') { g[gid].name = lineGroupName_(gid) || g[gid].name; g[gid].left = false; g[gid].at = new Date(ev.timestamp).toISOString(); changed = true; return; }
      if (ev.type === 'leave') { g[gid].left = true; changed = true; return; }
      if (ev.type === 'unsend') { if (g[gid].role === 'lunch') LUNCH.lineUnsend(ev); return; }
      if (ev.type !== 'message') return;
      n++;
      if (g[gid].role === 'lunch') LUNCH.lineEvent(ev);
      else if (g[gid].role === 'board') { if (lineBoardEvent_(ev)) board = true; }
      // 沒設定角色的群組：什麼都不留
    });
    if (changed) lineGroupsSave_(g);
    if (board) processLineBuffer_();
    if (evs.length) lineStat_({ last: new Date().toISOString(), events: (lineStat_().events || 0) + n });
    else lineStat_({ ping: new Date().toISOString() });   // LINE 的連線測試（沒有事件）
  } catch (err) { console.error(err); lineStat_({ lastErr: new Date().toISOString() + ' ' + (err.message || err) }); }
  try { LUNCH.fillLineMenus(); } catch (err) { console.error(err); }   // 紀錄都存好了，最後才去查教育部菜單
  return ContentService.createTextOutput('OK');
}

// 家代群：只記錄幹部（顯示名稱含會長／副會）的訊息，組成布達放「待審」
function lineBoardEvent_(ev) {
  var name = lineName_(ev.source.groupId, ev.source.userId);
  if (!new RegExp(CONFIG.OFFICER_PATTERN).test(name)) return false;
  var m = ev.message, text = '', fileId = '';
  if (m.type === 'text') text = m.text;
  else if (m.type === 'image' || m.type === 'video') { text = m.type === 'image' ? '[照片]' : '[影片]'; fileId = saveLineContent_(m.id, m.type); }
  else if (m.type === 'file') { text = '[檔案]'; fileId = saveLineContent_(m.id, 'file', m.fileName); }
  else return false;
  buffer_().appendRow([m.id, new Date(ev.timestamp), ev.source.userId, name, m.type, text, fileId]);
  return true;
}

function lineName_(groupId, userId) {
  var cache = CacheService.getScriptCache(), k = 'n:' + userId;
  var hit = cache.get(k); if (hit) return hit;
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/group/' + groupId + '/member/' + userId, {
    headers: { Authorization: 'Bearer ' + PropertiesService.getScriptProperties().getProperty('LINE_TOKEN') }, muteHttpExceptions: true,
  });
  var name = res.getResponseCode() === 200 ? JSON.parse(res.getContentText()).displayName : '';
  cache.put(k, name, 21600);
  return name;
}

function saveLineContent_(messageId, type, fileName) {
  var res = UrlFetchApp.fetch('https://api-data.line.me/v2/bot/message/' + messageId + '/content', {
    headers: { Authorization: 'Bearer ' + PropertiesService.getScriptProperties().getProperty('LINE_TOKEN') }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return '';
  var blob = res.getBlob().setName(fileName || ('line-' + messageId + (type === 'video' ? '.mp4' : '.jpg')));
  var f = folder_().createFile(blob);
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return f.getId();
}

// 把最近 3 小時幹部的訊息重新組合，有新的布達就新增，已存在的就補上後來傳的照片或文字
function processLineBuffer_() {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var b = buffer_(), vals = b.getDataRange().getValues().slice(1), since = Date.now() - 3 * 3600000;
    var msgs = vals.filter(function (r) { return new Date(r[1]).getTime() >= since; }).map(function (r) {
      return { id: String(r[0]), ts: new Date(r[1]).getTime(), who: String(r[3]), text: String(r[5]), fileId: String(r[6] || ''), type: String(r[4]) };
    }).sort(function (a, b) { return a.ts - b.ts; });
    var byId = {}; msgs.forEach(function (m) { byId[m.id] = m; });
    var groups = groupAnnouncements(msgs, { windowMin: CONFIG.MEDIA_WINDOW_MIN, isOfficer: function () { return true; } });
    var sh = sheet_();
    groups.forEach(function (g) {
      var key = 'line:' + g.ids[0];
      var media = g.ids.map(function (id) { return byId[id]; }).filter(function (m) { return m && m.fileId; })
        .map(function (m) { return { id: m.fileId, type: m.type === 'video' ? 'video' : m.type === 'file' ? 'file' : 'image', name: '' }; });
      var text = g.text.replace(/@All/gi, '').trim();
      var row = findRowBy_('LINE訊息', key);
      if (row) {
        writeRow_(sh, row, { '內容': text, '圖片影片': JSON.stringify(media), '連結': extractLinks_(text).join('\n') });
      } else {
        var now = new Date();
        var v = { 'ID': Utilities.formatDate(now, 'Asia/Taipei', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10), '建立時間': new Date(g.ts), '來源': 'LINE小幫手',
          '發布者': g.who.slice(0, 30), '狀態': CONFIG.LINE_AUTO_PUBLISH && g.score >= 4 ? '發佈' : '待審', '標題': '', '內容': text,
          '圖片影片': JSON.stringify(media), '連結': extractLinks_(text).join('\n'), '類別': '', '年級': '', '截止日': '', '緊急': false, '最後修改': now, 'LINE訊息': key };
        sh.appendRow(COLS.map(function (c) { return v[c] === undefined ? '' : v[c]; }));
      }
    });
  } finally { lock.releaseLock(); }
  if (CONFIG.LINE_AUTO_PUBLISH) triggerSite_();
}

// 每天清掉 2 天前的暫存訊息，以及沒有被任何布達用到的檔案
function cleanupLine() {
  try { LUNCH.cleanupLine(); } catch (e) { console.error(e); }
  try { LUNCH.fillRecentMenus(); } catch (e) { console.error(e); }
  var b = buffer_(), vals = b.getDataRange().getValues(), cut = Date.now() - 2 * 86400000;
  var used = {}; readAll_().forEach(function (r) { parseMedia_(r['圖片影片']).forEach(function (m) { used[m.id] = 1; }); });
  for (var i = vals.length - 1; i >= 1; i--) {
    if (new Date(vals[i][1]).getTime() < cut) {
      var fid = String(vals[i][6] || '');
      if (fid && !used[fid]) { try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) {} }
      b.deleteRow(i + 1);
    }
  }
}

// ======================= 布達辨識（和網站程式共用規則） =======================
// 依會長、副會長過去半年在家代群的發文習慣整理：@All、【轉知○○處】開頭、「請各班家代協助轉發」、
// 「以上○○資訊…請轉發」（內容在前幾則）、問候全體家代的長文等。分數 >=4 視為布達，2～3 待審。
var MEDIA_RE = /^\[(照片|影片|檔案|相簿|記事本)\]$/;
function detectAnnouncement(text) {
  var t = String(text || '').trim();
  var r = [], s = 0;
  if (MEDIA_RE.test(t) || /^\[(貼圖|語音訊息|通話)\]/.test(t)) return { score: 0, reasons: ['media'], pointer: false, forward: false };
  var head = t.replace(/@All/ig, '').replace(/^[\s\*]+/, '').trim();
  var add = function (n, why) { s += n; r.push(why); };
  if (/@All/i.test(t)) add(3, '@All');
  if (/^[\[［【《].{2,30}?[\]］】》]/.test(head)) add(3, '標籤開頭');
  if (/#全校家代/.test(t)) add(3, '#全校家代');
  if (/(協助|麻煩|請|再).{0,12}(轉達|轉發|轉傳|轉知|佈達|布達|分享)/.test(t)) add(2, '請轉發');
  if (/(分享|轉發|轉傳)(至|到|給)(各班)?(班群|班級|班上|家長)/.test(t)) add(2, '轉班群');
  if (/^(各位|親愛的|全校)(的)?(家代|家長|家長代表)/.test(head) || /^家代們/.test(head)) add(t.length >= 80 ? 2 : 1, '問候全體');
  if (/^(轉知|轉發|轉達|協助)?.{0,2}(教務處|學務處|總務處|輔導室|人事室|學校|家長會聯合會|營養師)/.test(head) || /(轉知|轉發|轉達).{0,3}(教務處|學務處|總務處|輔導室|人事室|家長會聯合會|營養師)/.test(t)) add(1, '轉知處室');
  if (/(報名|開跑|截止|預購|講座|說明會|招募|招生|問卷|開放登記|溫馨提醒|徵件|繳費|放學|停課|活動)/.test(t)) add(1, '公告用語');
  var first = head.split('\n')[0].trim();
  if (t.length >= 150 && first.length > 0 && first.length <= 40 && /\n\s*\n/.test(head.slice(0, first.length + 4))) add(1, '有標題行');
  if (t.length >= 120 && /(\d{1,2}\/\d{1,2}|\d+月\d+日|https?:\/\/|[📣📍📅🗓⏰✅①]|1️⃣)/.test(t)) add(2, '長文含日期或連結');
  if (/^@(?!All)\S/.test(t)) add(-4, '回覆@個人');
  if (/^[\u4e00-\u9fff]{2,3}(您好|你好|早安|午安|晚安|謝謝)/.test(head) && !/^(各位|家代|大家|親愛)/.test(head)) add(-4, '稱呼個人');
  if (/(感謝|謝謝)(您的|大家的)?(詢問|提問|回饋|反映|討論)/.test(t.slice(0, 50)) || /^(針對|關於)(以上|上述|家長)?.{0,6}(討論|詢問|提問)/.test(head)) add(-2, '回覆提問');
  if (t.length < 30 && !/https?:\/\//.test(t) && s < 3) add(-2, '短訊');
  // explicit：「以上…」明確指前面的訊息（往前找 60 分鐘）；implicit：短短一句「請轉發」，內容多半是剛剛傳的（往前找 15 分鐘）
  var pointer = (/^(以上|上則|上述|上面|如上|前則)/.test(head) || /(以上|上則|上述).{0,15}(資訊|訊息|公告|連結|圖卡|檔案).{0,15}(轉發|轉傳|轉達|分享)/.test(t)) ? 'explicit'
    : (t.length < 60 && /(轉發|轉傳|轉達|轉知|轉回|回傳|分享)/.test(t)) ? 'implicit' : false;
  return { score: s, reasons: r, pointer: pointer, forward: /^以下/.test(head) };
}

// msgs：[{id, ts, who, text}]，依時間排序。同一位幹部前後的照片影片、「以上…」指向的前幾則文字，組成一則
function groupAnnouncements(msgs, opts) {
  opts = opts || {};
  var isOfficer = opts.isOfficer || function (who) { return new RegExp(CONFIG.OFFICER_PATTERN).test(who); };
  var WIN = (opts.windowMin || 15) * 60000;
  var out = [], used = {};
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i];
    if (!isOfficer(m.who) || MEDIA_RE.test(String(m.text).trim())) continue;
    var d = detectAnnouncement(m.text);
    if (d.score < 2) continue;
    var parts = [m], media = [];
    for (var j = i - 1; j >= 0 && m.ts - msgs[j].ts <= (d.pointer === 'explicit' ? 60 * 60000 : WIN); j--) {
      var p = msgs[j];
      if (p.who !== m.who) { if (d.pointer) continue; else break; }
      if (used[j]) break;
      if (MEDIA_RE.test(String(p.text).trim())) { media.unshift(p); used[j] = 1; continue; }
      if (d.pointer && detectAnnouncement(p.text).score < 4) { parts.unshift(p); used[j] = 1; continue; }
      break;
    }
    for (var k = i + 1; k < msgs.length && msgs[k].ts - m.ts <= WIN; k++) {
      var q = msgs[k];
      if (q.who !== m.who) break;
      if (MEDIA_RE.test(String(q.text).trim())) { media.push(q); used[k] = 1; continue; }
      if (d.forward && detectAnnouncement(q.text).score < 4) { parts.push(q); used[k] = 1; continue; }
      break;
    }
    used[i] = 1;
    out.push({ ts: m.ts, who: m.who, score: d.score, reasons: d.reasons, text: parts.map(function (x) { return x.text; }).join('\n\n'),
      ids: parts.concat(media).sort(function (a, b) { return a.ts - b.ts; }).map(function (x) { return x.id; }) });
  }
  return out;
}

// ======================= 營養午餐試菜紀錄（由舊「試菜網」v3.9 搬過來）=======================
// 家代輪值到校試菜、填寫心得與照片；幹部審核、補登、排班、統計；教育部校園食材登錄平台菜單同步。
// 議題已經併入「家長提問」（25-issues.js），這裡只處理試菜紀錄。
// 包在 LUNCH 裡面，裡面的小工具（tbl_、rows_…）不會和其他程式撞名。
//   前台    ?action=public            已上線的試菜紀錄（只有年級，沒有姓名）
//   家代    ?action=repinfo&t=…        （由 95-pages.js 合併家長提問資料）／ POST {type:'submit'}
//   幹部    POST {key, op}             key＝管理密碼
var LUNCH = (function () {
const VERSION = APP_VERSION;
const TZ = 'Asia/Taipei';
const PHOTO_FOLDER = '東門試菜照片';
const WINDOW_DAYS = 2;   // 家代可在輪值日當天起、往後 2 天內補填
const S_REC = '試菜紀錄', S_SCH = '班表', S_ROS = ROSTER_SHEET, S_MENU = '菜單';
const REC_COLS = ['ID', '日期', '姓名', '班級', '年級', '填報時間', '試菜內容', '照片連結', '狀態', '審核備註', '審核時間', '來源', '菜單圖片', '使用平台照片', '使用平台菜單', '代班', '取代ID'];
const SCH_COLS = ['日期', '姓名', '班級'];
const ROS_COLS = ROSTER_COLS;
const MENU_COLS = ['日期', '菜色', '來源', '更新時間', '平台照片', '顯示照片', '平台菜色', '顯示菜單', '營養', '食材'];

// ---------- 基礎工具 ----------
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function nowDate_() { return new Date(); }
function now_() { return Utilities.formatDate(nowDate_(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function today_() { return Utilities.formatDate(nowDate_(), TZ, 'yyyy-MM-dd'); }
function id_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function token_() { return Utilities.getUuid().replace(/-/g, ''); }
function gradeOf_(c) { const m = String(c || '').match(/[1-6]/); return m ? m[0] : ''; }
function err_(m) { return { status: 'error', message: m }; }
function addDays_(d, n) { return Utilities.formatDate(new Date(new Date(d + 'T12:00:00Z').getTime() + n * 864e5), 'UTC', 'yyyy-MM-dd'); }
function ds_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const m = String(v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : String(v).trim();
}
function cell_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : (v == null ? '' : String(v)); }
function lock_(fn) { const l = LockService.getScriptLock(); l.waitLock(25000); try { return fn(); } finally { l.releaseLock(); } }

// 取得分頁（不存在就建立、缺少的欄位自動補上；以欄位名稱對應，順序不影響）
function tbl_(name, cols) {
  const ss = spreadsheet_();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name, ss.getNumSheets()); sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#FFF2DC'); sh.setFrozenRows(1); }
  const c = sh.getLastColumn();
  const hs = c ? sh.getRange(1, 1, 1, c).getValues()[0].map(function (x) { return String(x).trim(); }) : [];
  cols.forEach(function (k) { if (hs.indexOf(k) < 0) { sh.getRange(1, hs.length + 1).setValue(k); hs.push(k); } });
  return { sh: sh, hs: hs };
}
function rows_(t) {
  const n = t.sh.getLastRow(); if (n < 2) return [];
  return t.sh.getRange(2, 1, n - 1, t.hs.length).getValues().map(function (r, i) {
    const o = { _r: i + 2 }; t.hs.forEach(function (h, j) { o[h] = cell_(r[j]); }); return o;
  });
}
function add_(t, obj) {
  const row = t.hs.map(function (h) { return obj[h] == null ? '' : obj[h]; });
  const r = t.sh.getLastRow() + 1;
  t.sh.getRange(r, 1, 1, row.length).setNumberFormat('@').setValues([row]);
  return r;
}
function set_(t, r, obj) {
  const rg = t.sh.getRange(r, 1, 1, t.hs.length), row = rg.getValues()[0].map(cell_);
  t.hs.forEach(function (h, j) { if (obj[h] !== undefined) row[j] = obj[h]; });
  rg.setNumberFormat('@').setValues([row]);
}
function clearRows_(t) { const n = t.sh.getLastRow(); if (n > 1) t.sh.getRange(2, 1, n - 1, t.hs.length).clearContent(); }

// 照片存雲端硬碟（知道連結者可看；連結只出現在私有試算表與管理後台，退回／刪除時會丟進垃圾桶）
// 存不進去的照片不會讓整筆失敗：記在 photoErr_，回應時一併告訴後台（見 photoRes_）
let photoErr_ = [];
function savePhotos_(photos, date) {
  if (!photos || !photos.length) return '';
  let folder;
  try { const it = DriveApp.getFoldersByName(PHOTO_FOLDER); folder = it.hasNext() ? it.next() : DriveApp.createFolder(PHOTO_FOLDER); }
  catch (e) { photoErr_.push('雲端硬碟資料夾：' + (e.message || e)); return ''; }
  return photos.map(function (b64, i) {
    try {
      if (!b64 || typeof b64 !== 'string') throw new Error('照片是空的');
      const blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', date + '-' + Date.now() + '-' + (i + 1) + '.jpg');
      const f = folder.createFile(blob);
      try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
      catch (e) { photoErr_.push('第 ' + (i + 1) + ' 張已存，但無法設成「知道連結者可檢視」，網站上會看不到：' + (e.message || e)); }
      return 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w800';
    } catch (e) { photoErr_.push('第 ' + (i + 1) + ' 張：' + (e.message || e)); return ''; }
  }).filter(Boolean).join(',');
}
function photoRes_(o) { if (photoErr_.length) { o.photoFailed = photoErr_.length; o.photoError = photoErr_.slice(0, 3).join('；'); } photoErr_ = []; return o; }
function trashPhotos_(urls) {
  String(urls || '').split(',').forEach(function (u) {
    const m = u.match(/[?&]id=([\w-]+)/); if (!m) return;
    try { DriveApp.getFileById(m[1]).setTrashed(true); } catch (e) {}
  });
}
// ---------- 教育局菜單（教育部校園食材登錄平台・公開查詢）----------
// 實際格式（2026/11 確認）：
//   /offered/meal?KitchenId=all&MenuType=1&period=YYYY-MM-DD&SchoolId=353606 → data[]：BatchDataId、KitchenName、營養份量 Type*、Calorie
//   /dish?BatchDataId=… → data[]：DishName、DishType（主食/主菜/副菜/蔬菜/湯品…）、DishId、DishOrder（「調味料」沒有 DishType）
//   /ingredient?BatchDataId=…&DishId=… → data[]：IngredientName、IngredientSourceNameList（產地）、Certification
//   菜色照片：/dish/pic/{DishId}（PicturePath 是平台主機內部路徑，不能當網址用）
const MOE_HOST = 'https://fatraceschool.k12ea.gov.tw', SCHOOL_ID = '353606';
const NUT_KEYS = [['TypeGrains', 'g'], ['TypeMeatBeans', 'm'], ['TypeVegetable', 'v'], ['TypeOil', 'o'], ['TypeMilk', 'k'], ['TypeFruit', 'f'], ['Calorie', 'cal']];
function picUrl_(u) {   // 修正舊版存錯的照片網址（/mnt/hdb/…/28_{DishId}.）
  u = String(u || ''); const m = u.match(/\/mnt\/hdb\/.*_(\d+)\.\w*$/);
  return m ? MOE_HOST + '/dish/pic/' + m[1] : u;
}
function moeGet_(u, log) {
  const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true, headers: { 'Accept': 'application/json, text/plain, */*', 'Referer': MOE_HOST + '/frontend/search.html?school=' + SCHOOL_ID } });
  log.push(r.getResponseCode() + ' ' + u.replace(MOE_HOST, ''));
  return JSON.parse(r.getContentText());
}
// 這一批是不是素食
function isVeg_(b) { return Object.keys(b).some(function (k) { return !/Kitchen|School/i.test(k) && /素/.test(String(b[k])) && !/葷/.test(String(b[k])); }); }
function fetchMoe_(date, withIng) {
  const log = [], out = { dishes: [], nut: null, ing: [], log: log, raw: '' };
  try {
    const meal = moeGet_(MOE_HOST + '/offered/meal?KitchenId=all&MenuType=1&period=' + date + '&SchoolId=' + SCHOOL_ID, log);
    const batches = (meal && meal.data) || [];
    if (!batches.length) { out.raw = JSON.stringify(meal).slice(0, 500); return out; }
    const nutOf = function (b) { const nut = {}; if (b) NUT_KEYS.forEach(function (k) { const v = parseFloat(b[k[0]]); if (!isNaN(v)) nut[k[1]] = v; }); return Object.keys(nut).length ? nut : null; };
    // 葷食、素食是不同批：熱量各算各的，主菜單以葷食為準（素食放在 nut.veg，菜色標 v: 1）
    const meat = batches.filter(function (b) { return !isVeg_(b); }), veg = batches.filter(isVeg_);
    out.nut = nutOf(meat[0]); if (veg.length) { const vn = nutOf(veg[0]); if (vn) (out.nut = out.nut || {}).veg = vn; }
    meat.concat(veg).forEach(function (b) {
      const v = isVeg_(b) ? 1 : 0;
      const ds = (moeGet_(MOE_HOST + '/dish?BatchDataId=' + encodeURIComponent(b.BatchDataId), log).data || []);
      ds.filter(function (d) { return d.DishName && d.DishType && d.DishName !== '調味料'; })
        .sort(function (a, c) { return (a.DishOrder || 0) - (c.DishOrder || 0); })
        .forEach(function (d) {
          if (out.dishes.some(function (x) { return x.n === String(d.DishName).trim() && !!x.v === !!v; })) return;
          out.dishes.push({ v: v, n: String(d.DishName).trim(), t: d.DishType || '', u: d.DishId ? MOE_HOST + '/dish/pic/' + d.DishId : '', id: String(d.DishId || ''), b: String(b.BatchDataId) });
        });
    });
    if (withIng) out.dishes.forEach(function (d) {
      if (!d.id) return;
      try {
        const list = (moeGet_(MOE_HOST + '/ingredient?BatchDataId=' + d.b + '&DishId=' + d.id, log).data || []).map(function (x) {
          const cert = (x.Certification || []).map(function (c) { return c.SourceCertification; }).filter(Boolean).join('/');
          return [String(x.IngredientName || '').trim(), String(x.IngredientSourceNameList || '').trim(), cert];
        }).filter(function (x) { return x[0]; });
        if (list.length) out.ing.push({ n: d.n, i: list, v: d.v });
      } catch (e) { log.push('食材讀取失敗：' + d.n); }
    });
  } catch (e) { log.push('連線或格式錯誤：' + e); }
  return out;
}
function jsonOf_(v, dflt) { try { return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; } }
function picsOf_(row) { return jsonOf_(row && row['平台照片'], []).map(function (p) { return { n: p.n, t: p.t || '', u: picUrl_(p.u), v: p.v ? 1 : undefined }; }); }
function menuInfo_(ex) {
  return { dishes: ex ? ex['菜色'] : '', source: ex ? ex['來源'] : '', plat: jsonOf_(ex && ex['平台菜色'], []), pics: picsOf_(ex),
    nut: jsonOf_(ex && ex['營養'], null), ing: jsonOf_(ex && ex['食材'], []),
    showMenu: (ex && ex['顯示菜單']) || '自動', showPics: (ex && ex['顯示照片']) || '自動' };
}
// 取得某日菜單：已存的直接用；沒有平台資料才向平台查（失敗 15 分鐘內不重試）。force＝重新查（手動菜色保留）
function menuFor_(date, doFetch, force, withIng) {
  const t = tbl_(S_MENU, MENU_COLS), ex = rows_(t).filter(function (r) { return ds_(r['日期']) === date; })[0], cur = menuInfo_(ex);
  if (cur.plat.length && !force) return cur;
  if (!doFetch) return cur;
  const cache = CacheService.getScriptCache();
  if (!force && cache.get('mf_' + date)) { cur.skipped = true; return cur; }
  const r = fetchMoe_(date, withIng !== false);
  if (!r.dishes.length) { cache.put('mf_' + date, '1', 900); cur.failed = true; cur.log = r.log; cur.raw = r.raw; return cur; }
  menuSet_({ date: date, platform: { dishes: r.dishes, nut: r.nut, ing: r.ing } });
  const now = menuInfo_(rows_(t).filter(function (x) { return ds_(x['日期']) === date; })[0]); now.log = r.log; now.kept = cur.source === '幹部'; return now;
}
// LINE 收到的回報：把那天的菜單補上。查詢平台要好幾秒，所以不鎖試算表，只有寫入時才鎖；查不到不影響已存好的紀錄
function fillMenu_(date) {
  if (menuFor_(date, false).plat.length) return true;
  const cache = CacheService.getScriptCache(); if (cache.get('mf_' + date)) return false;
  const r = fetchMoe_(date, true), md = date.slice(5).replace('-', '/');
  if (!r.dishes.length) { cache.put('mf_' + date, '1', 900); lineStat_({ lastMenu: now_() + ' ' + md + ' 平台查不到菜單，晚點會再試' }); return false; }
  lock_(function () { menuSet_({ date: date, platform: { dishes: r.dishes, nut: r.nut, ing: r.ing } }); });
  lineStat_({ lastMenu: now_() + ' ' + md + ' 菜單已帶入' }); return true;
}
let llDays = {};   // 這次收到的回報是哪幾天的
function fillLineMenus_() { const ds = Object.keys(llDays); llDays = {}; ds.forEach(function (d) { try { fillMenu_(d); } catch (e) { console.error(e); } }); }
// 每天清晨補一次：最近 14 天有試菜紀錄、還沒有平台菜單的日子（廠商較晚登錄，或當時平台連不上）
function fillRecentMenus_() {
  const from = addDays_(today_(), -14), have = {}, need = {};
  rows_(tbl_(S_MENU, MENU_COLS)).forEach(function (m) { if (menuInfo_(m).plat.length) have[ds_(m['日期'])] = 1; });
  rows_(tbl_(S_REC, REC_COLS)).forEach(function (r) { const d = ds_(r['日期']); if (d >= from && d <= today_() && !have[d] && ['待審', '已發布', '僅記錄'].indexOf(r['狀態']) >= 0) need[d] = 1; });
  Object.keys(need).sort().reverse().slice(0, 5).forEach(function (d) { try { fillMenu_(d); } catch (e) { console.error(e); } });
}
function menuGet_(b) {
  const d = ds_(b.date || today_()), r = menuFor_(d, b.fetch !== false, !!b.force, b.ing !== false);
  r.status = 'success'; r.date = d; return r;
}
function authorizeAll() {   // 在編輯器執行一次，授權「連外網」「雲端硬碟」「快取」
  spreadsheet_().getName(); DriveApp.getRootFolder();
  UrlFetchApp.fetch(MOE_HOST + '/frontend/', { muteHttpExceptions: true }); CacheService.getScriptCache().put('x', '1', 5);
  Logger.log('授權完成');
}

// ---------- 公開資料（完全去識別化：只有年級，沒有姓名、班級、填報時間）----------
const showOf_ = function (setting, recs, col, has) {   // 自動＝依家代/補登的選擇；沒有人表示意見時，有資料就顯示
  if (setting === '是') return has; if (setting === '否') return false;
  if (recs.some(function (r) { return r[col] === '是'; })) return has;
  if (recs.length && recs.every(function (r) { return r[col] === '否'; })) return false;
  return has;
};
function publicData_() {
  const menu = {}, byDay = {};
  rows_(tbl_(S_MENU, MENU_COLS)).forEach(function (m) { menu[ds_(m['日期'])] = menuInfo_(m); });
  const pub = rows_(tbl_(S_REC, REC_COLS)).filter(function (r) { return r['狀態'] === '已發布'; });
  const rosNames = rows_(tbl_(S_ROS, ROS_COLS)).map(function (r) { return r['姓名']; });   // 內文裡的姓名、班級號碼不公開
  pub.forEach(function (r) { const d = ds_(r['日期']); (byDay[d] = byDay[d] || []).push(r); });
  const seen = {};
  const l = pub.map(function (r) {
    const d = ds_(r['日期']), first = !seen[d], m = menu[d]; seen[d] = 1;
    const o = { '日期': d, '班級': r['年級'], '午餐菜色': '', '菜單來源': '', '平台菜色': '', '平台照片': '', '營養': '', '食材': '', '家代意見反饋': llClean_(r['試菜內容'], rosNames), '照片連結': r['照片連結'], '營養師回應': '', '菜單圖片': r['菜單圖片'] };
    if (first && m) {
      const recs = byDay[d], hasPlat = m.plat.length > 0, sm = showOf_(m.showMenu, recs, '使用平台菜單', hasPlat), sp = showOf_(m.showPics, recs, '使用平台照片', m.pics.length > 0);
      if (sm) { o['平台菜色'] = JSON.stringify(m.plat); o['營養'] = m.nut ? JSON.stringify(m.nut) : ''; o['食材'] = m.ing.length ? JSON.stringify(m.ing) : ''; o['菜單來源'] = '教育局'; o['午餐菜色'] = m.plat.filter(function (x) { return !x.v; }).map(function (x) { return x.n; }).join('、'); }
      else if (m.dishes && m.source !== '教育局') { o['午餐菜色'] = m.dishes; o['菜單來源'] = m.source; }
      if (sp) o['平台照片'] = JSON.stringify(m.pics);
    }
    return o;
  });
  return { status: 'success', version: VERSION, l: l, q: lunchQa_() };   // 議題來自「家長提問」裡公開的午餐與食安議題
}

// ---------- 家代（個人連結 token）----------
function repByToken_(tok) {
  if (!tok || String(tok).length < 20) return null;
  const r = rows_(tbl_(S_ROS, ROS_COLS)).filter(function (x) { return x['Token'] === tok && x['啟用'] !== '否'; });
  return r.length ? r[0] : null;
}
function mask_(n) { n = String(n || ''); return n.length <= 1 ? n : n.length == 2 ? n[0] + '○' : n[0] + '○'.repeat(n.length - 2) + n.slice(-1); }
function repInfo_(tok) {
  const rep = repByToken_(tok); if (!rep) return err_('連結無效或已停用，請向幹部確認');
  const today = today_(), minD = addDays_(today, -WINDOW_DAYS);
  const sched = rows_(tbl_(S_SCH, SCH_COLS)).filter(function (r) { return r['姓名'] === rep['姓名']; }).map(function (r) { return ds_(r['日期']); }).sort();
  const mine = rows_(tbl_(S_REC, REC_COLS)).filter(function (r) { return r['姓名'] === rep['姓名'] && r['狀態'] !== '隱藏'; });
  const rec = function (d) { return mine.filter(function (r) { return ds_(r['日期']) === d; })[0]; };
  const allRec = rows_(tbl_(S_REC, REC_COLS)).filter(function (r) { return r['狀態'] !== '隱藏'; }), allSch = rows_(tbl_(S_SCH, SCH_COLS));
  const covered = function (n, d) { return allRec.some(function (r) { return ds_(r['日期']) === d && (r['姓名'] === n || r['代班'] === n); }); };
  // 可以幫忙代班的輪值（同樣只開放今天與前 WINDOW_DAYS 天、還沒有人填、不是自己的輪值日）；其他家代姓名遮一個字
  const subs = allSch.map(function (r) { return { d: ds_(r['日期']), n: r['姓名'], c: String(r['班級'] || '') }; }).filter(function (x) {
    return x.d <= today && x.d >= minD && x.n !== rep['姓名'] && sched.indexOf(x.d) < 0 && !covered(x.n, x.d) && !mine.some(function (r) { return ds_(r['日期']) === x.d; }); })
    .map(function (x) { return { d: x.d, c: x.c, n: mask_(x.n) }; }).sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : a.c < b.c ? -1 : 1; });
  const lockedRec = function (r) { return !!r && (r['狀態'] === '已發布' || r['狀態'] === '僅記錄' || (r['來源'] && r['來源'] !== '家代填報')); };
  let fetched = 0;
  return {
    status: 'success', name: rep['姓名'], cls: rep['班級'], today: today,
    subs: subs,
    open: sched.filter(function (d) { return d <= today && d >= minD; }).concat(mine.filter(function (r) { return r['代班'] && sched.indexOf(ds_(r['日期'])) < 0 && ds_(r['日期']) >= minD; }).map(function (r) { return ds_(r['日期']); })).map(function (d) {
      const r = rec(d); let m = { dishes: '' };
      const sub = r && r['代班'] ? { c: String((allSch.filter(function (x) { return x['姓名'] === r['代班'] && ds_(x['日期']) === d; })[0] || {})['班級'] || ''), n: mask_(r['代班']) } : null;
      try { m = menuFor_(d, fetched++ < 2, false, true); } catch (e) {}
      return { d: d, sub: sub, s: r ? r['狀態'] : '', locked: lockedRec(r), text: r ? r['試菜內容'] : '', note: r ? r['審核備註'] : '', nph: r && r['照片連結'] ? r['照片連結'].split(',').filter(Boolean).length : 0, menu: m.dishes || '', menuSrc: m.source || '', plat: m.plat || [], pics: m.pics || [], nut: m.nut || null, usePics: !r || r['使用平台照片'] !== '否', useMenu: !r || r['使用平台菜單'] !== '否' };
    }),
    upcoming: sched.filter(function (d) { return d > today; }).slice(0, 5),
    history: mine.sort(function (a, b) { return ds_(a['日期']) < ds_(b['日期']) ? 1 : -1; }).slice(0, 40).map(function (r) {
      return { d: ds_(r['日期']), s: r['狀態'], sub: r['代班'] ? mask_(r['代班']) : '', src: r['來源'] || '', note: r['審核備註'], text: r['試菜內容'], ph: String(r['照片連結'] || '').split(',').filter(Boolean) };
    })
  };
}
function submit_(b) {
  const rep = repByToken_(b.t); if (!rep) return err_('連結無效或已停用，請向幹部確認');
  const date = ds_(b.date), today = today_();
  const sch = rows_(tbl_(S_SCH, SCH_COLS)).filter(function (r) { return ds_(r['日期']) === date; });
  const mySched = sch.some(function (r) { return r['姓名'] === rep['姓名']; });
  let subFor = '';
  if (b.sub) {   // 代班：幫當天排班的某位家代填（用班級對應）
    const o = sch.filter(function (r) { return String(r['班級']) === String(b.sub) && r['姓名'] !== rep['姓名']; })[0];
    if (!o) return err_('找不到這一天 ' + b.sub + ' 的輪值，請重新整理'); subFor = o['姓名'];
    const other = rows_(tbl_(S_REC, REC_COLS)).some(function (r) { return ds_(r['日期']) === date && r['狀態'] !== '隱藏' && r['姓名'] !== rep['姓名'] && (r['姓名'] === subFor || r['代班'] === subFor); });
    if (other) return err_('這個輪值已經有人填了');
    if (mySched) return err_('這天你自己也有輪值，請直接填自己的紀錄');
  } else if (!mySched) return err_('這一天不是你的輪值日');
  if (date > today || date < addDays_(today, -WINDOW_DAYS)) return err_('只能填寫今天（或輪值後 ' + WINDOW_DAYS + ' 天內補填）的紀錄');
  const text = String(b.text || '').trim().slice(0, 2000), photos = (b.photos || []).slice(0, 6);
  if (!text && !photos.length) return err_('請填寫試菜心得或附照片');
  const t = tbl_(S_REC, REC_COLS);
  const ex = rows_(t).filter(function (r) { return r['姓名'] === rep['姓名'] && ds_(r['日期']) === date && r['狀態'] !== '隱藏'; })[0];
  if (ex && (ex['狀態'] === '已發布' || ex['狀態'] === '僅記錄' || (ex['來源'] && ex['來源'] !== '家代填報'))) return err_('這筆已由幹部登錄或已上線，無法修改；如需更正請聯絡幹部');
  let ph = ex ? ex['照片連結'] : '';
  if (photos.length) { trashPhotos_(ph); ph = savePhotos_(photos, date); }
  const data = { '日期': date, '姓名': rep['姓名'], '班級': rep['班級'], '年級': rep['年級'], '填報時間': now_(), '試菜內容': text, '照片連結': ph, '狀態': '待審', '審核備註': '', '來源': '家代填報', '使用平台照片': b.usePics === false ? '否' : '是', '使用平台菜單': b.useMenu === false ? '否' : '是', '代班': subFor };
  // 家代裝置查到的平台菜單（伺服器沒有存到時才採用；照片網址限平台網域）
  try { if (b.menu && b.menu.dishes && b.menu.dishes.length && !menuFor_(date, false, false).plat.length) menuSet_({ date: date, platform: b.menu }); } catch (e) {}
  if (ex) set_(t, ex._r, data); else { data['ID'] = id_(); add_(t, data); }
  return photoRes_({ status: 'success', photos: photos.length });
}

// ---------- 幹部操作（需通關密語）----------
function state_() {
  return {
    status: 'success', version: VERSION, today: today_(),
    roster: rows_(tbl_(S_ROS, ROS_COLS)),
    schedule: rows_(tbl_(S_SCH, SCH_COLS)).map(function (r) { return { d: ds_(r['日期']), n: r['姓名'], c: r['班級'] }; }),
    records: rows_(tbl_(S_REC, REC_COLS)).map(function (r) { r['日期'] = ds_(r['日期']); return r; }),
    issues: [],   // 議題已併入「家長提問」，由資訊站的議題後台管理
    menu: rows_(tbl_(S_MENU, MENU_COLS)).map(function (r) { r['日期'] = ds_(r['日期']); return r; })
  };
}
function recById_(t, id) { return rows_(t).filter(function (r) { return r['ID'] === id; })[0]; }
function approve_(b) {
  const t = tbl_(S_REC, REC_COLS); let n = 0;
  rows_(t).forEach(function (r) {
    if (b.all ? r['狀態'] === '待審' : (b.ids || []).indexOf(r['ID']) >= 0) { set_(t, r._r, { '狀態': '已發布', '審核時間': now_(), '審核備註': '' }); if (r['取代ID']) llMergeRev_(t, r['ID']); n++; }
  });
  return { status: 'success', count: n };
}
function recStatus_(b) {
  if (['待審', '已發布', '退回', '隱藏', '僅記錄'].indexOf(b.status) < 0) return err_('狀態不正確');
  const t = tbl_(S_REC, REC_COLS), r = recById_(t, b.id); if (!r) return err_('找不到這筆紀錄');
  set_(t, r._r, { '狀態': b.status, '審核時間': now_(), '審核備註': b.note || '' });
  if (b.status === '已發布' && r['取代ID']) llMergeRev_(t, r['ID']);
  return { status: 'success' };
}
function recUpdate_(b) {
  const t = tbl_(S_REC, REC_COLS), r = recById_(t, b.id); if (!r) return err_('找不到這筆紀錄');
  const o = {};
  if (b.text != null) o['試菜內容'] = String(b.text).slice(0, 2000);
  if (b.date) o['日期'] = ds_(b.date);
  if (b.name != null) o['姓名'] = b.name;
  if (b.sub != null) o['代班'] = String(b.sub).trim();
  if (b.cls != null) { o['班級'] = b.cls; o['年級'] = gradeOf_(b.cls); }
  if (b.usePics != null) o['使用平台照片'] = b.usePics ? '是' : '否';
  if (b.useMenu != null) o['使用平台菜單'] = b.useMenu ? '是' : '否';
  let ph = r['照片連結'].split(',').filter(Boolean);
  (b.removePhotos || []).forEach(function (u) { trashPhotos_(u); ph = ph.filter(function (x) { return x !== u; }); });
  const add = savePhotos_(b.addPhotos, ds_(r['日期'])); if (add) ph = ph.concat(add.split(','));
  o['照片連結'] = ph.join(',');
  set_(t, r._r, o); return photoRes_({ status: 'success' });
}
function recDelete_(b) {
  const t = tbl_(S_REC, REC_COLS), r = recById_(t, b.id); if (!r) return err_('找不到這筆紀錄');
  trashPhotos_(r['照片連結']); t.sh.deleteRow(r._r); return { status: 'success' };
}
function recAdd_(b) {   // 補登：可一次多筆，預設直接上線；回傳每筆的 ID（略過的為 null），方便之後補照片
  const t = tbl_(S_REC, REC_COLS), have = rows_(t); let n = 0; const skipped = [], ids = [];
  (b.items || []).forEach(function (x) {
    const d = ds_(x.date), name = String(x.name || '').trim();
    if (name && have.some(function (r) { return r['姓名'] === name && ds_(r['日期']) === d && r['狀態'] !== '隱藏'; })) { skipped.push(d + ' ' + name); ids.push(null); return; }
    const st = x.status || '已發布', pub = st !== '待審', nid = id_(); ids.push(nid);
    add_(t, { 'ID': nid, '日期': d, '姓名': name, '班級': x.cls || '', '年級': gradeOf_(x.cls), '填報時間': now_(), '試菜內容': String(x.text || '').slice(0, 2000),
      '照片連結': savePhotos_(x.photos, d), '狀態': st, '審核時間': pub ? now_() : '', '來源': x.source || '幹部補登', '使用平台照片': x.usePics == null ? '' : (x.usePics ? '是' : '否'), '使用平台菜單': x.useMenu == null ? '' : (x.useMenu ? '是' : '否'), '代班': String(x.sub || '').trim() });
    have.push({ '姓名': name, '日期': d, '狀態': '已發布' });   // 同一批內的重複也要擋下
    n++;
  });
  return photoRes_({ status: 'success', count: n, skipped: skipped, ids: ids });
}
function recBulk_(b) {   // 多筆一起改狀態或刪除
  const t = tbl_(S_REC, REC_COLS), ids = b.ids || [], rs = rows_(t).filter(function (r) { return ids.indexOf(r['ID']) >= 0; });
  if (b.del) { rs.sort(function (a, c) { return c._r - a._r; }).forEach(function (r) { trashPhotos_(r['照片連結']); t.sh.deleteRow(r._r); }); return { status: 'success', count: rs.length }; }
  if (['待審', '已發布', '退回', '隱藏', '僅記錄'].indexOf(b.status) < 0) return err_('狀態不正確');
  rs.forEach(function (r) { set_(t, r._r, { '狀態': b.status, '審核時間': now_() }); if (b.status === '已發布' && r['取代ID']) llMergeRev_(t, r['ID']); });
  return { status: 'success', count: rs.length };
}
const okPic_ = function (u) { return String(u || '').indexOf(MOE_HOST + '/dish/pic/') === 0; };
const sw_ = function (v) { return v === true ? '是' : v === false ? '否' : (['自動', '是', '否'].indexOf(v) >= 0 ? v : null); };
function menuSet_(b) {
  const t = tbl_(S_MENU, MENU_COLS), d = ds_(b.date), ex = rows_(t).filter(function (r) { return ds_(r['日期']) === d; })[0];
  const o = { '日期': d, '更新時間': now_() };
  if (b.dishes != null) { o['菜色'] = String(b.dishes).slice(0, 300); o['來源'] = b.source || '幹部'; }
  const P = b.platform;
  if (P && P.dishes && P.dishes.length) {   // 平台資料（伺服器或使用者瀏覽器取得）：只接受平台網域的照片
    const ds = P.dishes.slice(0, 30).map(function (x) { return { v: x.v ? 1 : undefined, n: String(x.n || '').slice(0, 40), t: String(x.t || '').slice(0, 10), u: okPic_(x.u) ? String(x.u) : '' }; }).filter(function (x) { return x.n; });
    o['平台菜色'] = JSON.stringify(ds.map(function (x) { return { n: x.n, t: x.t, v: x.v }; }));
    o['平台照片'] = JSON.stringify(ds.filter(function (x) { return x.u; }));
    if (P.nut) { const pick = function (s) { const n = {}; ['g', 'm', 'v', 'o', 'k', 'f', 'cal'].forEach(function (k) { const v = parseFloat(s[k]); if (!isNaN(v)) n[k] = v; }); return n; }, n = pick(P.nut); if (P.nut.veg) n.veg = pick(P.nut.veg); o['營養'] = JSON.stringify(n); }
    if (P.ing) o['食材'] = JSON.stringify((P.ing || []).slice(0, 30).map(function (x) { return { v: x.v ? 1 : undefined, n: String(x.n || '').slice(0, 40), i: (x.i || []).slice(0, 20).map(function (y) { return [String(y[0] || '').slice(0, 30), String(y[1] || '').slice(0, 30), String(y[2] || '').slice(0, 30)]; }) }; }));
    if (!ex || !ex['菜色'] || ex['來源'] === '教育局') { o['菜色'] = ds.filter(function (x) { return !x.v; }).map(function (x) { return x.n; }).join('、'); o['來源'] = '教育局'; }
  }
  if (b.pics != null) o['平台照片'] = JSON.stringify((b.pics || []).filter(function (x) { return x && okPic_(picUrl_(x.u)); }).map(function (x) { return { n: String(x.n || '').slice(0, 40), t: String(x.t || ''), u: picUrl_(x.u), v: x.v ? 1 : undefined }; }).slice(0, 30));
  const sp = sw_(b.showPics), sm = sw_(b.showMenu);
  if (sp) o['顯示照片'] = sp; if (sm) o['顯示菜單'] = sm;
  if (ex) set_(t, ex._r, o); else add_(t, o);
  return { status: 'success' };
}
function rsImport_(b) {   // 匯入家代名冊與班表（姓名只存在私有試算表）
  const rt = tbl_(S_ROS, ROS_COLS), cur = rows_(rt), byName = {}, clsOf = {}, merged = {};
  cur.forEach(function (r) { byName[r['姓名']] = r; clsOf[r['姓名']] = r['班級']; });
  (b.roster || []).forEach(function (x) {
    const n = String(x.name || '').trim(), c = String(x.cls || '').trim(); if (!n || !c) return;
    merged[n] = merged[n] || []; if (merged[n].indexOf(c) < 0) merged[n].push(c);
  });
  let added = 0, updated = 0;
  Object.keys(merged).forEach(function (n) {
    const cls = merged[n].join('/'); clsOf[n] = cls;
    if (byName[n]) { set_(rt, byName[n]._r, { '班級': cls, '年級': gradeOf_(merged[n][0]) }); updated++; }
    else { add_(rt, { '姓名': n, '班級': cls, '年級': gradeOf_(merged[n][0]), 'Token': token_(), '啟用': '是', '建立時間': now_() }); added++; }
  });
  // schMode：all＝整份取代（預設）；range＝只取代檔案涵蓋的日期區間；add＝只追加；none＝只更新名冊
  const mode = b.schMode || 'all';
  if (mode === 'none') return { status: 'success', added: added, updated: updated, schedule: rows_(tbl_(S_SCH, SCH_COLS)).length };
  const inc = (b.schedule || []).map(function (x) { return { d: ds_(x.date), n: String(x.name || '').trim() }; }).filter(function (x) { return x.n && clsOf[x.n]; });
  const ds = inc.map(function (x) { return x.d; }).sort(), lo = ds[0] || '', hi = ds[ds.length - 1] || '';
  const keep = mode === 'all' ? [] : schRead_().filter(function (x) { return mode === 'add' || x.d < lo || x.d > hi; });
  const n = schWrite_(keep.concat(inc), clsOf);
  return { status: 'success', added: added, updated: updated, schedule: n };
}
// ---------- 班表手動調整 ----------
function schRead_() { return rows_(tbl_(S_SCH, SCH_COLS)).map(function (r) { return { d: ds_(r['日期']), n: String(r['姓名']).trim() }; }).filter(function (x) { return x.n; }); }
function clsMap_() { const m = {}; rows_(tbl_(S_ROS, ROS_COLS)).forEach(function (r) { m[r['姓名']] = r['班級']; }); return m; }
function schWrite_(list, clsOf) {   // 整份重寫（依日期、原順序），同日同人只留一筆
  clsOf = clsOf || clsMap_();
  const st = tbl_(S_SCH, SCH_COLS), seen = {}, rows = [];
  list.map(function (x, i) { return { d: x.d, n: x.n, i: i }; }).sort(function (a, c) { return a.d < c.d ? -1 : a.d > c.d ? 1 : a.i - c.i; }).forEach(function (x) {
    const k = x.d + '|' + x.n; if (!/^\d{4}-\d\d-\d\d$/.test(x.d) || seen[k] || !clsOf[x.n]) return; seen[k] = 1;
    rows.push(st.hs.map(function (h) { return h === '日期' ? x.d : h === '姓名' ? x.n : h === '班級' ? clsOf[x.n] : ''; }));
  });
  clearRows_(st);
  if (rows.length) st.sh.getRange(2, 1, rows.length, st.hs.length).setNumberFormat('@').setValues(rows);
  return rows.length;
}
function schSave_(b) {   // days：[{date, names:[…]}]，把這些日期的輪值整天換成 names（空陣列＝清空那天）
  const days = {}; (b.days || []).forEach(function (x) { days[ds_(x.date)] = (x.names || []).map(function (n) { return String(n).trim(); }).filter(Boolean); });
  const list = schRead_().filter(function (x) { return !days.hasOwnProperty(x.d); });
  Object.keys(days).forEach(function (d) { days[d].forEach(function (n) { list.push({ d: d, n: n }); }); });
  return { status: 'success', schedule: schWrite_(list), days: Object.keys(days).length };
}
// ---------- 家代名冊手動維護 ----------
function repAdd_(b) {
  const n = String(b.name || '').trim(), c = String(b.cls || '').trim(); if (!n || !c) return err_('請填姓名與班級');
  const t = tbl_(S_ROS, ROS_COLS); if (rows_(t).some(function (x) { return x['姓名'] === n; })) return err_('名冊已有「' + n + '」');
  add_(t, { '姓名': n, '班級': c, '年級': gradeOf_(c), 'Token': token_(), '啟用': '是', '建立時間': now_() }); return { status: 'success' };
}
function repDelete_(b) {   // 刪除家代：一併移除班表；試菜紀錄保留
  const t = tbl_(S_ROS, ROS_COLS), r = rows_(t).filter(function (x) { return x['姓名'] === b.name; })[0]; if (!r) return err_('找不到這位家代');
  t.sh.deleteRow(r._r); const n = schWrite_(schRead_().filter(function (x) { return x.n !== b.name; }));
  return { status: 'success', schedule: n };
}
function repSet_(b) {
  const t = tbl_(S_ROS, ROS_COLS), r = rows_(t).filter(function (x) { return x['姓名'] === b.name; })[0]; if (!r) return err_('找不到這位家代');
  const o = {}; if (b.newToken) o['Token'] = token_(); if (b.enabled != null) o['啟用'] = b.enabled ? '是' : '否';
  if (b.cls != null && String(b.cls).trim()) { o['班級'] = String(b.cls).trim(); o['年級'] = gradeOf_(o['班級']); }
  const nn = b.rename != null ? String(b.rename).trim() : '';
  if (nn && nn !== b.name) {
    if (rows_(t).some(function (x) { return x['姓名'] === nn; })) return err_('名冊已有「' + nn + '」');
    o['姓名'] = nn;
  }
  set_(t, r._r, o);
  if (o['姓名'] || o['班級']) {   // 改名／改班級：班表與試菜紀錄一起更新
    const name = o['姓名'] || b.name, cls = o['班級'] || r['班級'];
    schWrite_(schRead_().map(function (x) { return x.n === b.name ? { d: x.d, n: name } : x; }));
    const rt = tbl_(S_REC, REC_COLS);
    rows_(rt).forEach(function (x) { if (x['姓名'] === b.name) set_(rt, x._r, { '姓名': name, '班級': cls, '年級': gradeOf_(cls) }); });
    renameAsker_(b.name, name, cls);   // 家長提問裡的提問人也一起改
  }
  return { status: 'success' };
}
function repResetAll_(b) {   // 整批重產所有家代的個人連結（舊連結與 QR Code 立即失效）
  const t = tbl_(S_ROS, ROS_COLS); let n = 0;
  rows_(t).forEach(function (r) { if (b.onlyEnabled && r['啟用'] === '否') return; set_(t, r._r, { 'Token': token_() }); n++; });
  return { status: 'success', count: n };
}
function status_() {
  const ss = spreadsheet_();
  return { status: 'success', version: VERSION, driveFolder: DriveApp.getFoldersByName(PHOTO_FOLDER).hasNext(),
    sheets: ss.getSheets().map(function (sh) { const c = sh.getLastColumn(); return { name: sh.getName(), rows: sh.getLastRow(), headers: c ? sh.getRange(1, 1, 1, c).getValues()[0] : [] }; }) };
}
// ---------- 一次性：從舊試菜網的「全部資料 JSON」備份搬進來 ----------
// 名冊（新網址，個人連結重新產生）、班表、試菜紀錄（保留 ID）、菜單；議題交給 importLunchIssues_ 轉成家長提問
// 一鍵搬：幹部在後台輸入「舊試菜網的通關密語」，這裡直接向舊試菜網要全部資料（不用下載、上傳檔案）
const OLD_LUNCH_URL = 'https://script.google.com/macros/s/AKfycbymrsDtI_45T7y_NVqJCksr6sDNBczAZqGdTWN__in9tVqz3IxSDStY1aQxr54vugCj/exec';
function importRemote_(b) {
  const url = String(b.url || OLD_LUNCH_URL).trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return err_('舊試菜網的 Apps Script 網址格式不對');
  if (!String(b.oldKey || '').trim()) return err_('請輸入舊試菜網的通關密語');
  const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify({ op: 'state', key: String(b.oldKey).trim() }), muteHttpExceptions: true, followRedirects: true });
  let j; try { j = JSON.parse(res.getContentText()); } catch (e) { return err_('舊試菜網沒有回應（' + res.getResponseCode() + '），請稍後再試'); }
  if (j.status !== 'success') return err_('舊試菜網回覆：' + (j.message || '讀取失敗') + (/密語|key/i.test(j.message || '') ? '（請確認是「舊試菜網」的通關密語）' : ''));
  return importBackup_({ data: { records: j.records || [], issues: j.issues || [], schedule: j.schedule || [], roster: j.roster || [], menu: j.menu || [] }, who: b.who, keepTokens: true });
}

function importBackup_(b) {
  const j = b.data || {};
  if (!j.records || !j.roster) return err_('這不是試菜網的「全部資料 JSON」備份檔');
  const out = { roster: 0, schedule: 0, records: 0, menu: 0, issues: 0, skipped: 0 };
  const rt = tbl_(S_ROS, ROS_COLS), have = {}, toks = {};
  rows_(rt).forEach(function (r) { have[r['姓名']] = 1; toks[r['Token']] = 1; });
  (j.roster || []).forEach(function (r) {
    const n = String(r['姓名'] || '').trim(); if (!n || have[n]) return; have[n] = 1;
    // 一鍵搬時保留原本的個人連結碼：家代只要改用新網址，不用換碼
    const old = String(r['Token'] || '');
    const tk = b.keepTokens && old.length >= 20 && !toks[old] ? old : token_(); toks[tk] = 1;
    add_(rt, { '姓名': n, '班級': r['班級'] || '', '年級': r['年級'] || gradeOf_(r['班級']), 'Token': tk, '啟用': r['啟用'] || '是', '建立時間': r['建立時間'] || now_() }); out.roster++;
  });
  if ((j.schedule || []).length) {
    const cur = schRead_(), k = {}; cur.forEach(function (x) { k[x.d + '|' + x.n] = 1; });
    const add = j.schedule.map(function (x) { return { d: ds_(x.d), n: String(x.n || '').trim() }; }).filter(function (x) { return x.n && !k[x.d + '|' + x.n]; });
    out.schedule = add.length; schWrite_(cur.concat(add));
  }
  const rec = tbl_(S_REC, REC_COLS), ids = {};
  rows_(rec).forEach(function (r) { ids[r['ID']] = 1; });
  (j.records || []).forEach(function (r) {
    if (!r['ID'] || ids[r['ID']]) { out.skipped++; return; } ids[r['ID']] = 1;
    const o = {}; REC_COLS.forEach(function (h) { if (r[h] != null) o[h] = String(r[h]); }); o['日期'] = ds_(r['日期']);
    add_(rec, o); out.records++;
  });
  const mt = tbl_(S_MENU, MENU_COLS), days = {};
  rows_(mt).forEach(function (r) { days[ds_(r['日期'])] = 1; });
  (j.menu || []).forEach(function (r) {
    const d = ds_(r['日期']); if (!d || days[d]) return; days[d] = 1;
    const o = {}; MENU_COLS.forEach(function (h) { if (r[h] != null) o[h] = String(r[h]); }); o['日期'] = d;
    add_(mt, o); out.menu++;
  });
  out.issues = importLunchIssues_(j.issues || [], b.who || '搬移');
  return { status: 'success', result: out };
}

const OPS = { state: state_, status: status_, menu_test: menuGet_, menu_get: menuGet_, approve: approve_, rec_status: recStatus_, rec_update: recUpdate_, rec_delete: recDelete_, rec_add: recAdd_,
  menu_set: menuSet_, rs_import: rsImport_, rep_set: repSet_, rep_reset_all: repResetAll_, import_backup: importBackup_, import_remote: importRemote_,
  rec_bulk: recBulk_, sch_save: schSave_, rep_add: repAdd_, rep_delete: repDelete_ };
const READ_ONLY = { state: 1, status: 1 };

// ---- LINE-LUNCH-BEGIN ----
// ======================= LINE 小幫手：試菜群 =======================
// 試菜群裡的「試菜回報」整理成一筆試菜紀錄，一律先放「待審」；同一人回報前後 30 分鐘內傳的照片自動附上。
// 不是試菜回報的文字（聊天、公告、問答）一收到就丟掉，不保存。
var LL_SHEET = 'LINE試菜暫存';
var LL_COLS = ['訊息ID', '時間', '使用者', '顯示名稱', '類型', '照片連結', '紀錄ID'];
var LL_WIN = 30 * 60000, LL_PRE = 60 * 60000;   // 回報後 30 分鐘、回報前 60 分鐘內的照片算同一筆

function llTbl_() { return tbl_(LL_SHEET, LL_COLS); }

// ---- 判斷是不是試菜回報（純文字規則，跟後台「貼 LINE 補登」同一套想法） ----
var LL_DISH = /^[\s*＊・•\-－➡️▶️►→✅☑️🔸🔹]*(?:\(right\)|right\))?\s*[^\s：:，。,]{1,16}?\s*(?:[（(][^）)]{0,20}[）)])?\s*[：:－\-—]/;
var LL_DATE = /(?:^|[^\d])\d{1,2}\s*[\/／.]\s*\d{1,2}(?![\d:：])/;
// 班級號碼：1～6 年級的 01～11 班（115、116 是民國年，不算）
var LL_CLS = /(?:^|[^\d])([1-6](?:0[1-9]|1[01]))(?!\d)/;
var LL_TIME = /\d{1,2}\s*[:：]\s*\d{2}(?!\d)/g;
function llLines_(t) { return String(t || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean); }
function llIsTrial_(t) {
  t = String(t || '').trim(); if (t.length < 12) return false;
  var lines = llLines_(t), head = lines.slice(0, 5).join(' '), first = lines[0] || '';
  if (/@All|請各位|請大家|提醒各位/i.test(lines.slice(0, 3).join(' '))) return false;
  // 先拿掉「11:30」這種時間，才不會被當成「菜名：心得」
  var dish = lines.filter(function (x) { x = x.replace(LL_TIME, ''); return LL_DISH.test(x) || /^(白飯|糙米|主食|主菜|副菜|湯品|青菜|蔬菜|甜湯|水果|點心)/.test(x); }).length;
  if (!dish && /簽到|簽名|補簽|排班|輪值|提醒|入校/.test(head)) return false;   // 試菜的行政通知
  var kw = /試菜|試吃|試餐/.test(head), dated = LL_DATE.test(first), cls = LL_CLS.test(first), multi = lines.length >= 2;
  return (kw && dish >= 1) || (kw && dated && multi) || (kw && cls && lines.length >= 3) || dish >= 3 || (dated && multi && (dish >= 1 || lines.length >= 4));
}
// 回報裡寫的日期（例如「12/18」「115/11/20」「2026/11/12」），和傳訊息的日子差太多就不採用
function llDate_(t, evDay) {
  var head = String(t || '').split('\n').slice(0, 3).join(' ');
  var y = Number(evDay.slice(0, 4)), m, d, r;
  if ((r = head.match(/(?:(\d{3,4})\s*[\/／.年]\s*)?(\d{1,2})\s*[\/／.月]\s*(\d{1,2})/))) { m = Number(r[2]); d = Number(r[3]); }
  if (!m || m > 12 || !d || d > 31) return evDay;
  var cand = [y - 1, y, y + 1].map(function (yy) { return yy + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); });
  var best = evDay, gap = 1e9;
  cand.forEach(function (c) { var g = Math.abs(new Date(c + 'T12:00:00Z') - new Date(evDay + 'T12:00:00Z')) / 864e5; if (g < gap) { gap = g; best = c; } });
  return gap <= 7 ? best : evDay;
}
// 寫的日期和傳訊息的日子不同時：看輪值班表決定；班表看不出來就先待審
function llPickDate_(d, evDay, name, dutyOf) {
  if (d === evDay) return { d: d, ok: true };
  var wd = new Date(d + 'T12:00:00Z').getUTCDay();
  if (d > evDay || wd === 0 || wd === 6) return { d: evDay, ok: true };   // 未來或週末不可能試菜：是打錯
  var a = !!name && dutyOf(d).indexOf(name) >= 0, b = !!name && dutyOf(evDay).indexOf(name) >= 0;
  if (a !== b) return { d: a ? d : evDay, ok: true };
  return { d: d, ok: false };
}
// 對到名冊：內文的全名 > 內文的名字（後兩字）> 內文的班級 > LINE 顯示名稱。
// sure=false 表示不確定（例如幫別班代貼、姓名和班級不符），要先待審；name 是建議人選。
function llWho_(t, disp, ros, duty) {
  var txt = llLines_(t).slice(0, 5).filter(function (x, i) { return i < 2 || /試菜|試吃|試餐|家代/.test(x); }).join(' ');
  var cls = (txt.match(LL_CLS) || [])[1] || '';
  var inCls = function (r) { return (String(r['班級']).match(/[1-6]\d\d/g) || []).indexOf(cls) >= 0; };
  var hit = function (s) {
    var full = ros.filter(function (r) { return r['姓名'] && s.indexOf(r['姓名']) >= 0; });
    return full.length ? full : ros.filter(function (r) { var n = r['姓名']; return n && n.length >= 3 && s.indexOf(n.slice(-2)) >= 0; });
  };
  var res = function (r, sure, why) { return { name: r ? r['姓名'] : '', cls: cls && (!r || !sure || !inCls(r)) ? cls : (r ? r['班級'] : ''), sure: !!r && sure, why: why || '' }; };
  var a = hit(txt); if (a.length > 1 && cls) { var n = a.filter(inCls); if (n.length) a = n; }
  if (a.length === 1) return res(a[0], !cls || inCls(a[0]), '內文的姓名和班級對不起來');
  if (a.length > 1) return res(null, false, '內文對到不只一位家代');
  var b = hit(String(disp || '')), me = b.length === 1 ? b[0] : null;
  if (!cls) return res(me, true, '名冊對不到人');
  if (me && inCls(me)) return res(me, true);
  var c = ros.filter(inCls), on = c.filter(function (r) { return (duty || []).indexOf(r['姓名']) >= 0; });
  var one = c.length === 1 ? c[0] : on.length === 1 ? on[0] : null;
  if (me) return res(one, false, '傳訊息的人不是 ' + cls + ' 的家代，可能是代貼');
  return res(one, true, c.length > 1 ? '這班有兩位家代' : '名冊對不到人');
}

// 公開前去識別：拿掉開頭的「日期／班級／姓名／試菜」標頭行，內文裡的家代姓名、班級號碼也拿掉（前台只顯示年級）
var LL_HEAD = /試菜|試吃|試餐|家代|回報|填寫人|補記錄|補登/;
var LL_DATE2 = /\d{1,2}\s*月\s*\d{1,2}/;
function llClean_(t, names) {
  var s = String(t || '').replace(/\r/g, '');
  (names || []).filter(function (n) { return n && n.length >= 2; }).sort(function (a, b) { return b.length - a.length; }).forEach(function (n) {
    s = s.split(n).join(''); if (n.length >= 3) s = s.split(n.slice(-2)).join('');
  });
  // 100、200 這種整百不是班級；後面接單位（分、克、大卡、元、人…）的是數量，都要留著
  s = s.replace(/^\s*\(right\)\s*/gm, '').replace(/(^|[^\d.\/／\-])[1-6](?:0[1-9]|1[0-2])(?:\s*[\/／]\s*[1-6](?:0[1-9]|1[0-2]))?(?!\d|[ \t]*(?:[.:：％%度元克卡]|大卡|公克|毫升|cc|ml|g(?![a-z])|kcal|分(?!享|量)|人(?!員)))/gi, '$1');
  var out = [], head = true;
  s.split('\n').forEach(function (ln) {
    var x = ln.trim();
    if (head) {
      if (!x) return;
      var dateOnly = /^[\d\s\/／.年月日（）()\-一二三四五六日~～:：、，,]+$/.test(x);
      var dish = /[：:]\s*\S{4,}/.test(x.replace(/時間\s*\d{1,2}\s*[:：]\s*\d{2}/, '').replace(/試菜人員\s*[:：].*/, ''));
      if (dateOnly || (LL_HEAD.test(x) && !dish && (x.length <= 16 || LL_DATE.test(x) || LL_DATE2.test(x)))) return;
      if (/家代.{0,4}試[菜吃餐][\s，,。]*(?:時間[\s\d:：，,。]*)?$/.test(x)) return;   // 「○○班家代小明試菜，時間11:40。」
      if (/^[（(]?[）)]?\s*供[菜餐]廠商/.test(x)) { out.push(ln); return; }   // 廠商這行保留，後面還可能有標頭
      head = false;
    }
    out.push(ln);
  });
  return out.join('\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
function llAuto_() { return PropertiesService.getScriptProperties().getProperty('LINE_AUTO_LUNCH') !== '0'; }

function lineLunchEvent_(ev) {
  var m = ev.message, uid = ev.source.userId || '', ts = ev.timestamp, day = Utilities.formatDate(new Date(ts), TZ, 'yyyy-MM-dd');
  if (m.type === 'image') {
    var url = llSavePhoto_(m.id, day); if (!url) return;
    lock_(function () {
      var t = llTbl_(), rows = rows_(t);
      // 回報之後才傳的照片：附到這個人 30 分鐘內的那筆回報
      var rec = rows.filter(function (r) { return r['使用者'] === uid && r['紀錄ID'] && ts - Number(r['時間']) <= LL_WIN && ts >= Number(r['時間']) && r['類型'] === 'text'; }).pop();
      var rid = rec ? llAttach_(rec['紀錄ID'], [url]) : '';
      add_(t, { '訊息ID': m.id, '時間': String(ts), '使用者': uid, '顯示名稱': '', '類型': 'image', '照片連結': url, '紀錄ID': rid });
    });
    return;
  }
  if (m.type !== 'text') return;
  if (!llIsTrial_(m.text)) { llSupplement_(m.text, uid, ts, m.id); return; }   // 不是試菜回報：只看是不是剛剛那則的補充，其他不保存
  var disp = lineName_(ev.source.groupId, uid);
  lock_(function () {
    var ros = rows_(tbl_(S_ROS, ROS_COLS)).filter(function (r) { return r['啟用'] !== '否'; });
    var sch = rows_(tbl_(S_SCH, SCH_COLS)), dutyOf = function (dd) { return sch.filter(function (x) { return ds_(x['日期']) === dd; }).map(function (x) { return x['姓名']; }); };
    var wd = llDate_(m.text, day), who = llWho_(m.text, disp, ros, dutyOf(day).concat(wd === day ? [] : dutyOf(wd)));
    var pd = llPickDate_(wd, day, who.name, dutyOf), d = pd.d;
    var rt = tbl_(S_REC, REC_COLS), recs = rows_(rt), t = llTbl_(), rows = rows_(t);
    var note = 'LINE 小幫手（顯示名稱：' + String(disp || '未知').slice(0, 30) + '）';
    // 同一人同一天又貼一次（多半是修正）：以後面那則為準
    var mineIds = rows.filter(function (r) { return r['使用者'] === uid && r['紀錄ID'] && r['類型'] === 'text'; }).map(function (r) { return r['紀錄ID']; });
    var same = recs.filter(function (r) { return mineIds.indexOf(r['ID']) >= 0 && ds_(r['日期']) === d && (r['狀態'] === '待審' || r['狀態'] === '已發布') && r['來源'] === 'LINE小幫手' &&
      (r['姓名'] && who.name ? r['姓名'] === who.name : (!r['班級'] || !who.cls || r['班級'] === who.cls)); });   // 幫不同家代代貼的不算修正
    var live = same.filter(function (r) { return r['狀態'] === '已發布'; }).pop(), wait = same.filter(function (r) { return r['狀態'] === '待審'; }).pop();
    var text = llClean_(m.text, ros.map(function (r) { return r['姓名']; })).slice(0, 2000), blank = !text;
    var pub = llAuto_() && who.sure && pd.ok && !blank, rid;   // 人、日期都確定才直接上線
    var why = blank ? '只有標題，沒有內容' : !who.name || !who.sure ? who.why + '，請確認「家代」是誰' : !pd.ok ? '寫的日期（' + d + '）和傳訊息的日子（' + day + '）不同，請確認日期' : '';
    var pre = rows.filter(function (r) { return r['使用者'] === uid && r['類型'] === 'image' && !r['紀錄ID'] && Number(r['時間']) <= ts && ts - Number(r['時間']) <= LL_PRE; });
    var addPre = function (id) { if (!pre.length) return; id = llAttach_(id, pre.map(function (r) { return r['照片連結']; })) || id; pre.forEach(function (r) { set_(t, r._r, { '紀錄ID': id }); }); };
    if (blank && (live || wait)) { addPre((wait || live)['ID']); return; }   // 只重貼標題：原本的內容照舊，不能被清空
    var old = pub ? live || wait : wait, whoIs = { '姓名': who.name, '班級': who.cls, '年級': gradeOf_(who.cls) };
    if (old) {
      var o = { '試菜內容': text, '填報時間': now_(), '審核備註': note + '（已用後來的修正版取代）' + (old['取代ID'] && !pub ? '：' + LL_REV : '') + (why ? '：' + why : '') };
      if (old['狀態'] === '待審' && pub) { o['狀態'] = '已發布'; o['審核時間'] = now_(); }
      if (old['狀態'] === '待審' && who.name && (pub || !old['姓名'])) Object.assign(o, whoIs);
      set_(rt, old._r, o); rid = old['ID'];
      if (pub && live && wait && wait['取代ID'] === live['ID']) llCloseRev_(rt, wait, live);   // 等審核的修正版已經用不到了
      else if (pub && old === wait && old['取代ID']) { llMergeRev_(rt, rid); rid = (recById_(rt, rid)['狀態'] === '隱藏' ? old['取代ID'] : rid); }
    } else if (live) {   // 已上線的不直接蓋掉：另存一筆待審的修正版，核可後才取代
      rid = llRevise_(rt, live, Object.assign({ '試菜內容': text }, who.name ? whoIs : {}), note + '：' + LL_REV + (why ? '：' + why : ''));
    } else {
      rid = id_();
      add_(rt, Object.assign({ 'ID': rid, '日期': d, '填報時間': now_(), '試菜內容': text,
        '照片連結': '', '狀態': pub ? '已發布' : '待審', '審核時間': pub ? now_() : '', '來源': 'LINE小幫手',
        '審核備註': note + (pub ? '：已自動上線' : why ? '：' + why : '') }, whoIs));
    }
    // 回報之前先傳的照片（同一人、30 分鐘內、還沒附到別筆）
    addPre(rid); llDays[d] = 1;
    add_(t, { '訊息ID': m.id, '時間': String(ts), '使用者': uid, '顯示名稱': '', '類型': 'text', '照片連結': '', '紀錄ID': rid });
    lineStat_({ lastRec: now_() + ' ' + d + ' ' + (who.name || who.cls || '未對到名冊') + (pub ? '（已自動上線）' : '（待審' + (why ? '：' + why : '') + '）') });
  });
}
// 回報後 60 分鐘內，同一人傳「補充／更正…」開頭的訊息：接到那筆紀錄後面
function llSupplement_(text, uid, ts, mid) {
  var x = String(text || '').trim(), mm = x.match(/^(?:補充|更正|修正|補記|另外補充|再補充)\s*[:：]?\s*([\s\S]{4,})$/);
  if (!mm) return;
  lock_(function () {
    var rows = rows_(llTbl_()), rec = rows.filter(function (r) { return r['使用者'] === uid && r['紀錄ID'] && r['類型'] === 'text' && ts >= Number(r['時間']) && ts - Number(r['時間']) <= LL_PRE; }).pop();
    if (!rec) return;
    var rt = tbl_(S_REC, REC_COLS), r = recById_(rt, rec['紀錄ID']);
    if (!r || r['來源'] !== 'LINE小幫手' || r['狀態'] === '隱藏') return;
    var add = llClean_(mm[1], rows_(tbl_(S_ROS, ROS_COLS)).map(function (q) { return q['姓名']; }));
    var rid = r['ID'], base = r;
    if (r['狀態'] === '已發布' && !llAuto_()) { rid = llRevise_(rt, r, {}, 'LINE 小幫手：家代傳了補充，' + LL_REV); base = recById_(rt, rid); }   // 設成「一律待審」時，補充也要先審
    set_(rt, base._r, { '試菜內容': (String(base['試菜內容'] || '') + '\n\n補充：' + add).slice(0, 2000) });
    add_(llTbl_(), { '訊息ID': mid || '', '時間': String(ts), '使用者': uid, '顯示名稱': '', '類型': 'supp', '照片連結': '', '紀錄ID': rid });
  });
}
// 在 LINE 收回訊息：回報就從網站拿掉（改成「隱藏」）、照片就移除、補充就退回待審讓幹部看
function lineLunchUnsend_(ev) {
  var mid = String((ev.unsend || {}).messageId || ''); if (!mid) return;
  lock_(function () {
    var t = llTbl_(), rows = rows_(t), x = rows.filter(function (r) { return String(r['訊息ID']) === mid; }).pop(); if (!x) return;
    var rt = tbl_(S_REC, REC_COLS), r = x['紀錄ID'] ? recById_(rt, x['紀錄ID']) : null; if (r && r['來源'] !== 'LINE小幫手') r = null;
    if (x['類型'] === 'image') {
      if (r) set_(rt, r._r, { '照片連結': String(r['照片連結'] || '').split(',').filter(function (u) { return u && u !== x['照片連結']; }).join(',') });
      trashPhotos_(x['照片連結']); t.sh.deleteRow(x._r); return;
    }
    if (!r) return;
    if (x['類型'] === 'supp') { if (r['狀態'] === '待審' || r['狀態'] === '已發布') set_(rt, r._r, { '狀態': '待審', '審核備註': '家代收回了「補充」，請刪掉那段再核可' }); return; }   // 幹部已下架、退回的維持原狀
    var last = rows.filter(function (q) { return q['紀錄ID'] === x['紀錄ID'] && q['類型'] === 'text'; }).pop();
    if (last && last._r !== x._r) return;   // 收回的是舊版，後來已經有修正版
    // 由補充、照片產生的修正版（沒有自己的訊息）內容也是這一則，要一起拿掉
    var gone = [r['ID']];
    rows_(rt).forEach(function (q) { if (q['取代ID'] === r['ID'] && q['狀態'] === '待審' && !rows.some(function (y) { return y['紀錄ID'] === q['ID'] && y['類型'] === 'text'; })) gone.push(q['ID']); });
    gone.forEach(function (id) { set_(rt, recById_(rt, id)._r, { '狀態': '隱藏', '照片連結': '', '審核備註': '家代已在 LINE 收回這則回報' }); });
    // 照片先放開，家代重貼時會再附上（沒重貼的兩天後清掉）
    rows.forEach(function (q) { if (gone.indexOf(q['紀錄ID']) >= 0 && q['類型'] === 'image') set_(t, q._r, { '紀錄ID': '' }); });
    set_(t, x._r, { '紀錄ID': '' });
  });
}
// ---- 修正版：已上線的紀錄又有改動、但不能直接公開時，另存一筆待審（「取代ID」指向原本那筆），核可後併回去 ----
var LL_REV = '這是修正版，核可後會取代已上線的那筆';
function llRevise_(rt, live, change, note) {   // 已經有等審核的修正版就改那一筆；回傳修正版的 ID。照片只放新的，舊的留在原本那筆
  var w = rows_(rt).filter(function (q) { return q['取代ID'] === live['ID'] && q['狀態'] === '待審'; }).pop();
  var o = Object.assign({ '填報時間': now_(), '審核備註': note }, change);
  if (w) { set_(rt, w._r, o); return w['ID']; }
  var rid = id_();
  add_(rt, Object.assign({ 'ID': rid, '日期': ds_(live['日期']), '姓名': live['姓名'], '班級': live['班級'], '年級': live['年級'], '代班': live['代班'], '試菜內容': live['試菜內容'],
    '照片連結': '', '狀態': '待審', '來源': 'LINE小幫手', '取代ID': live['ID'] }, o));
  return rid;
}
function llMergeRev_(rt, revId) {   // 修正版核可了：內容併回原本那筆。原本那筆已下架或刪除時，修正版自己上線
  var w = recById_(rt, revId), live = w && recById_(rt, w['取代ID']); if (!w) return;
  if (!live || live['狀態'] !== '已發布') { set_(rt, w._r, { '取代ID': '' }); return; }
  var o = { '日期': ds_(w['日期']), '試菜內容': w['試菜內容'], '填報時間': w['填報時間'], '審核時間': now_(), '審核備註': '' };
  if (w['姓名']) { o['姓名'] = w['姓名']; o['班級'] = w['班級']; o['年級'] = w['年級']; o['代班'] = w['代班']; }
  set_(rt, live._r, o); llCloseRev_(rt, w, live);
}
function llCloseRev_(rt, w, live) {   // 修正版收尾：照片與 LINE 訊息改掛到原本那筆，修正版隱藏
  w = recById_(rt, w['ID']); live = recById_(rt, live['ID']);
  var have = String(live['照片連結'] || '').split(',').filter(Boolean);
  String(w['照片連結'] || '').split(',').filter(Boolean).forEach(function (u) { if (have.indexOf(u) < 0) have.push(u); });
  set_(rt, live._r, { '照片連結': have.join(',') });
  set_(rt, w._r, { '狀態': '隱藏', '照片連結': '', '審核備註': '修正版已併入原本的紀錄', '取代ID': '' });
  var t = llTbl_(); rows_(t).forEach(function (q) { if (q['紀錄ID'] === w['ID']) set_(t, q._r, { '紀錄ID': live['ID'] }); });
}
function llAttach_(rid, urls) {
  var rt = tbl_(S_REC, REC_COLS), r = recById_(rt, rid);
  if (!r || (r['狀態'] !== '待審' && !(r['狀態'] === '已發布' && r['來源'] === 'LINE小幫手'))) return '';
  if (r['狀態'] === '已發布' && !llAuto_()) { rid = llRevise_(rt, r, {}, 'LINE 小幫手：家代補傳了照片，' + LL_REV); r = recById_(rt, rid); }   // 設成「一律待審」時，照片也要先審
  var have = String(r['照片連結'] || '').split(',').filter(Boolean);
  urls.forEach(function (u) { if (have.indexOf(u) < 0) have.push(u); });
  set_(rt, r._r, { '照片連結': have.join(',') });
  return rid;
}
function llSavePhoto_(mid, day) {
  var res = lineApi_('/v2/bot/message/' + mid + '/content', true);
  if (res.getResponseCode() !== 200) { lineStat_({ lastErr: new Date().toISOString() + ' 照片下載失敗 ' + res.getResponseCode() }); return ''; }
  var it = DriveApp.getFoldersByName(PHOTO_FOLDER), folder = it.hasNext() ? it.next() : DriveApp.createFolder(PHOTO_FOLDER);
  var f = folder.createFile(res.getBlob().setName(day + '-line-' + mid + '.jpg'));
  try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  return 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w800';
}
// 每天清理：兩天前的暫存列刪掉；沒附到任何紀錄的照片（例如聊天時傳的）丟進垃圾桶
function cleanupLineLunch_() {
  var t = llTbl_(), rows = rows_(t), cut = Date.now() - 2 * 864e5;
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = rows[i]; if (Number(r['時間']) >= cut) continue;
    if (r['類型'] === 'image' && !r['紀錄ID']) trashPhotos_(r['照片連結']);
    t.sh.deleteRow(r._r);
  }
}
// ---- LINE-LUNCH-END ----

return { OPS: OPS, READ_ONLY: READ_ONLY, publicData: publicData_, repInfo: repInfo_, submit: submit_, lock: lock_, authorizeAll: authorizeAll, out: out_, err: err_, lineEvent: lineLunchEvent_, lineUnsend: lineLunchUnsend_, cleanupLine: cleanupLineLunch_, fillLineMenus: fillLineMenus_, fillRecentMenus: fillRecentMenus_ };
})();

// 在 Apps Script 編輯器執行一次，授權「連外網（教育部平台）」「雲端硬碟」「快取」
function authorizeAll() { LUNCH.authorizeAll(); }

// ======================= 網站設定：更新方式、製作資訊、GitHub 立即更新 =======================
// 網站的布達、家長提問、連結、試菜紀錄都是「即時」讀這支程式，存檔後重新整理就看得到。
// 學校官網、家長會網站的公告則由 GitHub 定時整理；這裡可以設定多久整理一次，或按「立即更新」。
function settings_() {
  var p = PropertiesService.getScriptProperties(), s = jsonOf_(p.getProperty('SITE_SETTINGS'), {});
  return {
    updateHours: s.updateHours === undefined ? 0 : Number(s.updateHours) || 0,
    credit: s.credit || CONFIG.CREDIT,
    contact: s.contact || '',
    repo: p.getProperty('GITHUB_REPO') || '',
    hasToken: !!p.getProperty('GITHUB_TOKEN'),
    lastRun: p.getProperty('LAST_TRIGGER') || '',
    lastResult: p.getProperty('LAST_TRIGGER_RESULT') || '',
  };
}
function apiSettings(pin) { checkPin_(pin); var s = settings_(); s.version = APP_VERSION; s.sheetUrl = spreadsheet_().getUrl(); return s; }
var UPDATE_CHOICES = [0, 1, 2, 4, 6, 12, 24];
function apiSettingsSave(pin, d, who) {
  checkPin_(pin);
  var p = PropertiesService.getScriptProperties(), s = jsonOf_(p.getProperty('SITE_SETTINGS'), {});
  if (d.updateHours !== undefined) {
    var h = Number(d.updateHours);
    if (UPDATE_CHOICES.indexOf(h) < 0) throw new Error('更新頻率不對');
    s.updateHours = h;
    installAutoUpdate_(h);
  }
  if (d.credit !== undefined) s.credit = String(d.credit || '').trim().slice(0, 80);
  if (d.contact !== undefined) s.contact = String(d.contact || '').trim().slice(0, 200);
  p.setProperty('SITE_SETTINGS', JSON.stringify(s));
  log_(who, '修改網站設定', '', '');
  return settings_();
}
// 定時更新：用 Apps Script 的時間觸發器叫 GitHub 整理（比 GitHub 自己的排程準時）
function installAutoUpdate_(hours) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'autoUpdate') ScriptApp.deleteTrigger(t); });
  if (!hours) return;
  var b = ScriptApp.newTrigger('autoUpdate').timeBased();
  if (hours >= 24) b.everyDays(1).atHour(6).create(); else b.everyHours(hours).create();
}
function autoUpdate() { triggerSite_(); }

function apiGitHubSave(pin, repo, token, who) {
  checkPin_(pin);
  repo = String(repo || '').trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('repo 格式像 winniepancht-lab/dongmen2');
  var p = PropertiesService.getScriptProperties();
  p.setProperty('GITHUB_REPO', repo);
  if (String(token || '').trim()) p.setProperty('GITHUB_TOKEN', String(token).trim());
  log_(who, '設定 GitHub 立即更新', '', repo);
  var ok = triggerSite_();
  return { ok: ok, settings: settings_() };
}
function apiUpdateNow(pin, who) {
  checkPin_(pin);
  var s = settings_();
  if (!s.repo || !s.hasToken) return { ok: false, reason: '還沒設定 GitHub 權杖，請先在下方設定' };
  var ok = triggerSite_();
  if (ok) log_(who, '立即更新學校公告', '', '');
  return { ok: ok, reason: ok ? '' : PropertiesService.getScriptProperties().getProperty('LAST_TRIGGER_RESULT') };
}

// ======================= 手機推播（Web Push）=======================
// 家長在網站按「開啟通知」→ 瀏覽器產生訂閱 → 存在「推播訂閱」工作表。
// 真正發送由 GitHub Actions 做（Apps Script 不能做推播需要的加密）：
//   Actions 用 PUSH_KEY 讀 ?api=push 取得訂閱清單與金鑰 → 有新公告就送出 → 失效的訂閱回報刪除。
// 金鑰（VAPID）由後台在瀏覽器產生後存在這裡；PUSH_KEY 要複製到 GitHub 的 Secrets。
var PUSH_SHEET = '推播訂閱';
var PUSH_COLS = ['端點', '金鑰', '範圍', '年級', '截止提醒', '建立時間', '最後成功', '裝置'];

function pushCfg_() { var p = PropertiesService.getScriptProperties(); return { pub: p.getProperty('VAPID_PUBLIC') || '', priv: p.getProperty('VAPID_PRIVATE') || '', key: p.getProperty('PUSH_KEY') || '' }; }
function apiPushSetup(pin, pub, priv, who) {
  checkPin_(pin);
  if (!/^[\w-]{80,}$/.test(String(pub || '')) || !/^[\w-]{40,}$/.test(String(priv || ''))) throw new Error('金鑰格式不對');
  var p = PropertiesService.getScriptProperties();
  p.setProperty('VAPID_PUBLIC', pub); p.setProperty('VAPID_PRIVATE', priv);
  if (!p.getProperty('PUSH_KEY')) p.setProperty('PUSH_KEY', newToken_());
  log_(who, '設定手機推播金鑰', '', '');
  return apiPushStatus(pin);
}
function apiPushStatus(pin) {
  checkPin_(pin);
  var c = pushCfg_(), rows = trows_(tbl_(PUSH_SHEET, PUSH_COLS));
  return { ready: !!(c.pub && c.priv), pushKey: c.key, subs: rows.length,
    byScope: rows.reduce(function (o, r) { String(r['範圍'] || 'pa,school').split(',').forEach(function (k) { o[k] = (o[k] || 0) + 1; }); return o; }, {}) };
}
// 家長訂閱（不用登入）：sub 是瀏覽器的 PushSubscription（endpoint、keys）
function apiPushSubscribe(sub, pref) {
  sub = sub || {}; pref = pref || {};
  var ep = String(sub.endpoint || '');
  if (!/^https:\/\/[\w.-]+\//.test(ep) || ep.length > 800 || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) throw new Error('訂閱資料不對');
  var scope = (pref.scope || ['pa', 'school']).filter(function (x) { return x === 'pa' || x === 'school'; }).join(',') || 'pa';
  var grades = (pref.grades || []).map(Number).filter(function (g) { return g >= 1 && g <= 6; }).join(',');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var t = tbl_(PUSH_SHEET, PUSH_COLS), r = trows_(t).filter(function (x) { return x['端點'] === ep; })[0];
    var v = { '端點': ep, '金鑰': JSON.stringify({ p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 60) }), '範圍': scope, '年級': grades, '截止提醒': pref.deadline === false ? '否' : '是', '裝置': String(pref.device || '').slice(0, 40) };
    if (r) tset_(t, r._r, v); else { v['建立時間'] = new Date(); tadd_(t, v); }
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function apiPushUnsubscribe(endpoint) {
  var t = tbl_(PUSH_SHEET, PUSH_COLS), r = trows_(t).filter(function (x) { return x['端點'] === String(endpoint || ''); })[0];
  if (r) t.sh.deleteRow(r._r);
  return { ok: true };
}
// GitHub Actions 用：拿訂閱清單與金鑰；送完回報失效與成功
function pushFeed_(k) {
  var c = pushCfg_();
  if (!c.key || String(k || '') !== c.key) return { error: 'forbidden' };
  return { vapidPublic: c.pub, vapidPrivate: c.priv, subject: 'mailto:noreply@dongmen.invalid',
    subs: trows_(tbl_(PUSH_SHEET, PUSH_COLS)).map(function (r) { return { endpoint: r['端點'], keys: jsonOf_(r['金鑰'], {}), scope: String(r['範圍'] || 'pa').split(','), grades: String(r['年級'] || '').split(',').filter(Boolean).map(Number), deadline: r['截止提醒'] !== '否' }; }) };
}
function apiPushReport(k, gone, okList) {
  var c = pushCfg_();
  if (!c.key || String(k || '') !== c.key) throw new Error('forbidden');
  var t = tbl_(PUSH_SHEET, PUSH_COLS), rows = trows_(t), now = new Date();
  rows.filter(function (r) { return (okList || []).indexOf(r['端點']) >= 0; }).forEach(function (r) { tset_(t, r._r, { '最後成功': now }); });
  rows.filter(function (r) { return (gone || []).indexOf(r['端點']) >= 0; }).sort(function (a, b) { return b._r - a._r; }).forEach(function (r) { t.sh.deleteRow(r._r); });
  return { removed: (gone || []).length };
}

// ======================= 小工具 =======================
function normStatus_(v) { v = String(v || ''); return v === '隱藏' ? '下架' : (CONFIG.STATUS.indexOf(v) >= 0 ? v : '待審'); }
function sideSheet_(name, cols) {
  var ss = spreadsheet_(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#EDEFF2'); sh.setFrozenRows(1); }
  return sh;
}
function log_(who, action, id, title) {
  try { sideSheet_(LOG_SHEET, ['時間', '操作者', '動作', 'ID', '標題']).appendRow([new Date(), String(who || '').slice(0, 20), action, String(id || ''), String(title || '').slice(0, 60)]); } catch (e) {}
}
function titleOf_(r) { return String(r['標題'] || String(r['內容'] || '').replace(/@All/g, '').trim().split('\n')[0]).slice(0, 60); }
// 舊版試算表補上新欄位（例如「修改者」）
function ensureSchema_() {
  var sh = sheet_(), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  if (head.length < COLS.length || head[COLS.length - 1] !== COLS[COLS.length - 1]) setupSheet_(spreadsheet_());
}
function sheet_() {
  var ss = spreadsheet_();
  return ss.getSheetByName(CONFIG.SHEET) || setupSheet_(ss);
}
function buffer_() {
  var ss = spreadsheet_();
  var b = ss.getSheetByName(CONFIG.BUFFER_SHEET);
  if (!b) { b = ss.insertSheet(CONFIG.BUFFER_SHEET); b.getRange(1, 1, 1, BUF_COLS.length).setValues([BUF_COLS]); b.hideSheet(); }
  return b;
}
function folder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder(CONFIG.FOLDER);
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}
function col_(name) { return COLS.indexOf(name) + 1; }
function readAll_() {
  var sh = sheet_(), v = sh.getDataRange().getValues(), head = v[0];
  return v.slice(1).filter(function (r) { return r[0] !== ''; }).map(function (r) { var o = {}; head.forEach(function (h, i) { o[h] = r[i]; }); return o; });
}
function findRowBy_(colName, value) {
  var sh = sheet_(), c = col_(colName), last = sh.getLastRow();
  if (last < 2) return 0;
  var v = sh.getRange(2, c, last - 1, 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === String(value)) return i + 2;
  return 0;
}
function findRow_(id) { return findRowBy_('ID', id); }
function writeRow_(sh, row, values) {
  Object.keys(values).forEach(function (k) { if (values[k] !== undefined && col_(k) > 0) sh.getRange(row, col_(k)).setValue(values[k]); });
}
function parseMedia_(v) {
  if (!v) return [];
  try { var a = JSON.parse(v); return Array.isArray(a) ? a.filter(function (m) { return m && m.id; }) : []; } catch (e) { return []; }
}
function splitList_(v) { return String(v || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(String); }
function extractLinks_(text) {
  var m = String(text || '').match(/https?:\/\/[^\s"'<>）)】\]，。]+/g) || [];
  return m.filter(function (x, i) { return m.indexOf(x) === i; });
}
function iso_(d) { return d ? new Date(d).toISOString() : ''; }
function triggerSite_() {
  var p = PropertiesService.getScriptProperties(), repo = p.getProperty('GITHUB_REPO'), tok = p.getProperty('GITHUB_TOKEN');
  if (!repo || !tok) return false;
  var res = UrlFetchApp.fetch('https://api.github.com/repos/' + repo + '/actions/workflows/update.yml/dispatches', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ ref: 'main' }), muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' },
  });
  var code = res.getResponseCode();
  p.setProperty('LAST_TRIGGER', new Date().toISOString());
  p.setProperty('LAST_TRIGGER_RESULT', code === 204 ? 'ok' : 'GitHub 回應 ' + code + (code === 401 || code === 403 ? '（權杖錯誤或權限不足）' : code === 404 ? '（repo 名稱錯誤或權杖沒有這個 repo 的權限）' : ''));
  return code === 204;
}

// ======================= 入口 =======================
// 2.0 起所有畫面都在網站（GitHub Pages）上，這裡只提供資料：
//   GET  ?api=items | issues | site | config     網站讀取的公開資料
//   GET  ?action=public                           試菜紀錄（公開，只有年級）
//   GET  ?action=repinfo&t=個人連結碼              家代頁：試菜輪值＋我的提問
//   GET  ?api=push&k=…                            GitHub Actions 發推播用（要 PUSH_KEY）
//   POST {fn, args}                               網站管理頁、家代頁呼叫下方 API 清單裡的函式
//   POST {type:'submit', t, …}                    家代送出試菜紀錄
//   POST {op, key, …}                             試菜後台（key＝管理密碼）
//   POST ?key=…                                   LINE 小幫手（預留）
var API = {
  apiStatus: apiStatus, apiInit: apiInit, apiLogin: apiLogin, apiConfig: apiConfig, apiSheetUrl: apiSheetUrl,
  apiList: apiList, apiLog: apiLog, apiUpload: apiUpload, apiSave: apiSave, apiSetStatus: apiSetStatus, apiDelete: apiDelete, apiRestore: apiRestore,
  apiImportedKeys: apiImportedKeys, apiImport: apiImport,
  apiAskInfo: apiAskInfo, apiAskUpload: apiAskUpload, apiAskSubmit: apiAskSubmit, apiAskWithdraw: apiAskWithdraw, apiAskRecent: apiAskRecent,
  apiPosts: apiPosts, apiIssueList: apiIssueList, apiIssueSave: apiIssueSave, apiIssueAction: apiIssueAction, apiIssueImport: apiIssueImport,
  apiRoster: apiRoster, apiLinks: apiLinks, apiLinksSave: apiLinksSave,
  apiSettings: apiSettings, apiSettingsSave: apiSettingsSave, apiGitHubSave: apiGitHubSave, apiUpdateNow: apiUpdateNow,
  apiLine: apiLine, apiLineSave: apiLineSave, apiLineGroup: apiLineGroup, apiLineKeyReset: apiLineKeyReset, apiLineCheck: apiLineCheck, apiLineAuto: apiLineAuto,
  apiPushSetup: apiPushSetup, apiPushStatus: apiPushStatus, apiPushSubscribe: apiPushSubscribe, apiPushUnsubscribe: apiPushUnsubscribe, apiPushReport: apiPushReport,
};

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// 後台、家代頁開始時要的設定（分類、進度、網站網址…）
function apiConfig() {
  return { version: APP_VERSION, siteUrl: CONFIG.SITE_URL, cats: CONFIG.CATEGORIES, officer: CONFIG.OFFICER_PATTERN,
    issueCats: CONFIG.ISSUE_CATS, issueStatus: CONFIG.ISSUE_STATUS, replyBy: CONFIG.REPLY_BY, semester: CONFIG.SEMESTER_START, tlKinds: TL_KINDS,
    fileMb: CONFIG.ASK_FILE_MB, limit: CONFIG.ASK_DAILY_LIMIT, vapidPublic: pushCfg_().pub };
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.api === 'items') return json_(publicItems_());
    if (p.api === 'issues') return json_(publicIssues_());
    if (p.api === 'site') return json_(publicSite_());
    if (p.api === 'config') return json_(apiConfig());
    if (p.api === 'push') return json_(pushFeed_(p.k));
    if (p.action === 'public') return json_(LUNCH.publicData());
    if (p.action === 'repinfo') return json_(repInfo_(p.t));
  } catch (x) { return json_({ status: 'error', message: String(x.message || x) }); }
  // 舊的網址（v1 的管理頁、家代提問頁）：轉到網站上的新頁面
  var to = CONFIG.SITE_URL + (p.t ? 'rep.html?t=' + encodeURIComponent(p.t) : 'admin.html');
  return HtmlService.createHtmlOutput('<p style="font:16px sans-serif;padding:20px">頁面已搬到網站，<a href="' + to + '" target="_top">請點這裡</a>。</p><script>window.top.location.href=' + JSON.stringify(to) + ';</script>')
    .setTitle('東門資訊站');
}

// 家代頁：試菜輪值（沒有排班也能開）＋家長提問
function repInfo_(t) {
  var lunch;
  try { lunch = LUNCH.repInfo(t); } catch (e) { lunch = { status: 'error', message: String(e.message || e) }; }
  if (lunch.status !== 'success') return lunch;
  try { lunch.ask = apiAskInfo(t); } catch (e) { lunch.ask = null; }
  lunch.version = APP_VERSION;
  return lunch;
}

function doPost(e) {
  if (e && e.parameter && e.parameter.key) return lineWebhook_(e);
  var b;
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return json_({ ok: false, error: '資料格式不對' }); }
  if (b.fn) {
    var f = API.hasOwnProperty(b.fn) ? API[b.fn] : null;
    if (!f) return json_({ ok: false, error: '不認得的功能：' + b.fn });
    try { return json_({ ok: true, result: f.apply(null, b.args || []) }); }
    catch (x) { return json_({ ok: false, error: String(x.message || x) }); }
  }
  try {
    if (b.type === 'submit') return json_(LUNCH.lock(function () { return LUNCH.submit(b); }));
    if (b.op) {
      try { checkPin_(b.key); } catch (x) { return json_({ status: 'error', message: '管理密碼不對' }); }
      var fn = LUNCH.OPS[b.op];
      if (!fn) return json_({ status: 'error', message: '未知的操作：' + b.op });
      if (b.op === 'import_backup') b.who = b.who || '幹部';
      return json_(LUNCH.READ_ONLY[b.op] ? fn(b) : LUNCH.lock(function () { return fn(b); }));
    }
  } catch (x) { return json_({ status: 'error', message: String(x.message || x) }); }
  return json_({ status: 'error', message: '不認得的要求' });
}
