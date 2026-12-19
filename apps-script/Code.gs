/**
 * 東門資訊站：管理後台（Google Apps Script）
 *
 * ⚠️ 這份 Code.gs 是由 apps-script/src/ 底下的原始檔自動合併產生的（node apps-script/build.mjs），
 *    要修改請改 src/ 裡的檔案再重新產生。使用時整份貼進 Apps Script 即可。
 *
 * 功能：
 *   1. 布達管理：幹部新增、修改、下架、刪除家長會布達，可上傳圖片、影片、附件；可匯入 LINE 對話紀錄
 *   2. 家長提問議題：家代用個人連結（QR Code）提問；幹部審核、回覆、關聯公告、合併、統計
 *   3. 網站設定：相關網站連結、家代名冊與 QR Code
 *   4. 提供網站讀取的公開資料（只輸出已發佈／已公開的內容，不含提問人個資）
 *   5. 預留：LINE 小幫手（加進家代群後自動辨識幹部布達）
 */

// ======================= 可調整的設定 =======================
var CONFIG = {
  SHEET: '布達',
  BUFFER_SHEET: '_LINE暫存',
  FOLDER: '東門資訊站-布達圖片影片',
  // 家代群裡，顯示名稱含這些字的人視為幹部（例如「606張瑜珊_115公關副會」「309/505 施維宜（115會長）」）
  OFFICER_PATTERN: '會長|副會',
  // LINE 小幫手抓到的布達：false＝先放「待審」，由真人確認；運作穩定後改成 true＝直接發佈
  LINE_AUTO_PUBLISH: false,
  // 布達前後幾分鐘內，同一位幹部傳的照片／影片會併成同一則
  MEDIA_WINDOW_MIN: 15,
  STATUS: ['發佈', '待審', '下架'],
  SITE_URL: 'https://winniepancht-lab.github.io/dongmen2/',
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
    { name: '試菜網', url: 'https://winniepancht-lab.github.io/115dmpaslunch/', note: '營養午餐試菜紀錄' },
  ],
};
var COLS = ['ID', '建立時間', '來源', '發布者', '狀態', '標題', '內容', '圖片影片', '連結', '類別', '年級', '截止日', '緊急', '最後修改', 'LINE訊息', '修改者'];
var DEL_SHEET = '已刪除', LOG_SHEET = '操作紀錄';
var BUF_COLS = ['訊息ID', '時間', '使用者ID', '名稱', '類型', '文字', '檔案ID'];
var ISS_SHEET = '議題', ISS_DEL_SHEET = '已刪除議題', ROSTER_SHEET = '家代名冊', LINKS_SHEET = '網站連結';
var ISS_COLS = ['ID', '建立時間', '事件日期', '來源', '提問人', '班級', '年級', '主分類', '子分類', '標題', '提問原文', '公開摘要',
  '狀態', '公開', '回覆', '關聯公告', '附件', '合併至', '置頂', '給提問人說明', '首次回覆時間', '最後修改', '修改者', '匯入鍵'];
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
        related: jsonOf_(r['關聯公告'], []), media: jsonOf_(r['附件'], []).filter(function (m) { return m && m.id && m.pub; }),
        pinned: r['置頂'] === '是', asks: 1 + (askCount[r['ID']] || 0),
      };
    }),
  };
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
      '附件': JSON.stringify(d.media || []), '置頂': d.pinned ? '是' : '', '給提問人說明': String(d.note || '').slice(0, 1000),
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
function apiIssueImport(pin, list, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var added = 0, merged = 0, skipped = 0;
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), all = trows_(it), keys = {};
    all.forEach(function (r) { if (r['匯入鍵']) keys[r['匯入鍵']] = 1; });
    (list || []).slice(0, 200).forEach(function (a) {
      if (!a.key || keys[a.key]) { skipped++; return; }
      keys[a.key] = 1;
      var c = catOk_(a.main, a.sub);
      var replies = (a.replies || []).filter(function (x) { return x && x.text; }).map(function (x) { return { by: CONFIG.REPLY_BY.indexOf(x.by) >= 0 ? x.by : '家長會', text: String(x.text).slice(0, 4000), at: x.at, src: 'LINE匯入', pub: true }; });
      var v = { 'ID': issueId_() + added, '建立時間': new Date(a.ts), '事件日期': new Date(a.ts), '來源': 'LINE匯入', '提問人': String(a.asker || '').slice(0, 30),
        '班級': String(a.cls || ''), '年級': gradeOf_(a.cls), '主分類': c.main, '子分類': c.sub, '標題': String(a.title || '').slice(0, 80),
        '提問原文': String(a.question || '').slice(0, 4000), '公開摘要': String(a.summary || '').slice(0, 2000), '狀態': replies.length ? '已回覆' : '處理中',
        '公開': '否', '回覆': JSON.stringify(replies), '關聯公告': '[]', '附件': '[]', '合併至': a.mergeInto || '',
        '首次回覆時間': replies.length ? new Date(a.replyTs || a.ts) : '', '最後修改': new Date(), '修改者': String(who || '').slice(0, 20), '匯入鍵': a.key };
      tadd_(it, v);
      if (a.mergeInto) merged++; else added++;
    });
    if (added + merged) log_(who, 'LINE 匯入提問 ' + added + ' 則新議題、' + merged + ' 則併入', '', '');
  } finally { lock.releaseLock(); }
  return { added: added, merged: merged, skipped: skipped };
}

// 試菜網的公開議題一次搬過來（午餐與食安）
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
  return { updatedAt: new Date().toISOString(), links: linksAll_().filter(function (l) { return l.on && l.url; }).map(function (l) { return { name: l.name, url: l.url, note: l.note }; }), issueCats: CONFIG.ISSUE_CATS };
}

// ======================= LINE 小幫手（預留） =======================
// 啟用方式見 README：在 LINE Developers 建立 Messaging API，Webhook 網址填「部署網址?key=你的密鑰」
function setupLine() {
  var ui = SpreadsheetApp.getUi();
  var tok = ui.prompt('LINE 小幫手', 'Channel access token（長期）：', ui.ButtonSet.OK_CANCEL);
  if (tok.getSelectedButton() !== ui.Button.OK) return;
  var key = Utilities.getUuid().replace(/-/g, '');
  var p = PropertiesService.getScriptProperties();
  p.setProperty('LINE_TOKEN', tok.getResponseText().trim());
  p.setProperty('LINE_KEY', key);
  buffer_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'cleanupLine') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('cleanupLine').timeBased().everyDays(1).atHour(3).create();
  ui.alert('LINE 小幫手設定完成',
    'Webhook 網址請填：\n（網頁應用程式網址）?key=' + key + '\n\n' +
    '小幫手只會記錄顯示名稱含「' + CONFIG.OFFICER_PATTERN.replace(/\|/g, '、') + '」的人的訊息，其他人的訊息一收到就丟掉。\n' +
    '目前設定：' + (CONFIG.LINE_AUTO_PUBLISH ? '直接發佈' : '先放「待審」，確認後再發佈'), ui.ButtonSet.OK);
}

function doPost(e) {
  var p = PropertiesService.getScriptProperties();
  // Apps Script 讀不到 LINE 的簽章標頭，所以用網址上的密鑰確認是 LINE 送來的
  if (!p.getProperty('LINE_KEY') || !e || !e.parameter || e.parameter.key !== p.getProperty('LINE_KEY')) {
    return ContentService.createTextOutput('forbidden');
  }
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    var touched = false;
    (body.events || []).forEach(function (ev) {
      if (ev.type !== 'message' || !ev.source || ev.source.type !== 'group') return;
      var name = lineName_(ev.source.groupId, ev.source.userId);
      if (!new RegExp(CONFIG.OFFICER_PATTERN).test(name)) return; // 不是幹部：不記錄
      var m = ev.message, text = '', fileId = '';
      if (m.type === 'text') text = m.text;
      else if (m.type === 'image' || m.type === 'video') {
        text = m.type === 'image' ? '[照片]' : '[影片]';
        fileId = saveLineContent_(m.id, m.type);
      } else if (m.type === 'file') { text = '[檔案]'; fileId = saveLineContent_(m.id, 'file', m.fileName); }
      else return;
      buffer_().appendRow([m.id, new Date(ev.timestamp), ev.source.userId, name, m.type, text, fileId]);
      touched = true;
    });
    if (touched) processLineBuffer_();
  } catch (err) { console.error(err); }
  return ContentService.createTextOutput('OK');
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
  return res.getResponseCode() === 204;
}

// ======================= 網頁入口 =======================
//   ?api=items   網站讀取的布達（只有發佈的）
//   ?api=issues  網站讀取的公開議題（沒有提問人資料）
//   ?api=site    網站讀取的相關連結等設定
//   ?t=個人連結碼  家代提問頁（中台）
//   （沒有參數）  幹部管理頁（後台，要密碼）
function doGet(e) {
  var p = (e && e.parameter) || {};
  var json = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  if (p.api === 'items') return json(publicItems_());
  if (p.api === 'issues') return json(publicIssues_());
  if (p.api === 'site') return json(publicSite_());
  if (p.t) {
    return page_('ask', '東門資訊站｜家代提問', { token: String(p.t), siteUrl: CONFIG.SITE_URL });
  }
  return page_('admin', '東門資訊站｜管理', {
    siteUrl: CONFIG.SITE_URL, cats: CONFIG.CATEGORIES, officer: CONFIG.OFFICER_PATTERN,
    issueCats: CONFIG.ISSUE_CATS, issueStatus: CONFIG.ISSUE_STATUS, replyBy: CONFIG.REPLY_BY, semester: CONFIG.SEMESTER_START,
  });
}

// 組合畫面：HTML 樣板 + 共用樣式 + 前端程式（都放在 UI 物件裡，由 build.mjs 產生）
function page_(name, title, cfg) {
  var safe = function (s) { return String(s).replace(/<\/(script|style)/gi, '<\\/$1'); };
  var html = UI[name + '.html']
    .replace('<!--CSS-->', '<style>' + UI['style.css'] + '</style>')
    .replace(/<!--JS:([\w.-]+)-->/g, function (_, f) { return '<script>' + safe(UI[f]) + '</script>'; })
    .replace('/*CFG*/', 'var CFG = ' + JSON.stringify(cfg).replace(/</g, '\\u003c') + ';');
  return HtmlService.createHtmlOutput(html).setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

// ======================= 畫面與前端程式（由 build.mjs 產生，請勿直接修改） =======================
var BUILD_VERSION = "2026-12-19 22:08";
var UI = {
  "admin.html": "<!doctype html>\n<html lang=\"zh-Hant\">\n<head>\n<meta charset=\"utf-8\">\n<base target=\"_top\">\n<!--CSS-->\n</head>\n<body>\n<header>\n  <h1>東門資訊站・管理</h1>\n  <span class=\"row\" style=\"gap:14px\">\n    <a id=\"siteHome\" href=\"#\" target=\"_blank\" style=\"font-size:14px;color:var(--brand);font-weight:700\">看網站 ›</a>\n    <a id=\"siteLink\" href=\"#\" target=\"_blank\" style=\"font-size:14px;color:var(--brand);font-weight:700;display:none\">試算表 ›</a>\n  </span>\n</header>\n<main>\n  <div id=\"init\" class=\"card hide\">\n    <h2 class=\"h\">第一次使用：設定管理密碼</h2>\n    <p class=\"meta\">設定後會自動在你的 Google 雲端硬碟建立「東門資訊站-布達管理」試算表和圖片資料夾。密碼請私下告訴需要管理的幹部。</p>\n    <label for=\"newPin\">管理密碼 <small>至少 6 個字</small></label><input id=\"newPin\" type=\"password\" autocomplete=\"new-password\">\n    <label for=\"newPin2\">再輸入一次</label><input id=\"newPin2\" type=\"password\" autocomplete=\"new-password\">\n    <p><button class=\"btn primary\" id=\"initBtn\">完成設定</button></p>\n    <div id=\"initMsg\"></div>\n  </div>\n\n  <div id=\"login\" class=\"card hide\">\n    <label for=\"pin\">管理密碼</label><input id=\"pin\" type=\"password\" autocomplete=\"current-password\">\n    <label for=\"who\">你的稱呼 <small>例如：公關組 Winnie（會記在操作紀錄）</small></label><input id=\"who\" type=\"text\">\n    <p><button class=\"btn primary\" id=\"loginBtn\">登入</button></p>\n    <div id=\"loginMsg\"></div>\n  </div>\n\n  <div id=\"app\" class=\"hide\">\n    <nav class=\"mods\" aria-label=\"管理項目\">\n      <button class=\"mod on\" data-mod=\"board\">布達</button>\n      <button class=\"mod\" data-mod=\"issue\">家長提問<span class=\"n hide\" id=\"pendN\"></span></button>\n      <button class=\"mod\" data-mod=\"set\">設定</button>\n    </nav>\n\n    <!-- ===================== 布達 ===================== -->\n    <div id=\"mod-board\">\n      <div class=\"tabs\">\n        <button class=\"tab on\" data-tab=\"b-new\">貼公告</button>\n        <button class=\"tab\" data-tab=\"b-imp\">匯入紀錄</button>\n        <button class=\"tab\" data-tab=\"b-list\">管理布達</button>\n      </div>\n\n      <section id=\"b-new\">\n        <div class=\"card\">\n          <div id=\"editing\" class=\"msg ok hide\"></div>\n          <label for=\"text\">公告內容 <small>從 LINE 長按複製，整段貼上即可，連結會自動抓出來</small></label>\n          <textarea id=\"text\" placeholder=\"把家代群的布達貼在這裡\"></textarea>\n          <label>圖片、影片或附件 <small>可一次選多個，PDF、Word、PPT、Excel 都可以；單一檔案 48MB 以內，影片太大請改貼 YouTube 或雲端連結</small></label>\n          <input id=\"files\" type=\"file\" accept=\"image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.pps,.ppsx,.xls,.xlsx,.csv,.odt,.odp,.ods,.key,.pages,.numbers,.txt,.zip\" multiple>\n          <div class=\"thumbs\" id=\"thumbs\"></div>\n          <details>\n            <summary style=\"margin-top:14px;font-weight:700;cursor:pointer\">進階：標題、類別、年級、截止日（不填會自動判斷）</summary>\n            <label for=\"title\">標題</label><input id=\"title\" type=\"text\" placeholder=\"留空會用內容第一行\">\n            <label for=\"cat\">類別</label><select id=\"cat\"><option value=\"\">自動判斷</option></select>\n            <label>年級 <small>不選＝全校</small></label><div class=\"row\" id=\"grades\"></div>\n            <label for=\"dl\">截止日</label><input id=\"dl\" type=\"date\">\n            <label class=\"chk\" style=\"margin-top:12px\"><input id=\"urgent\" type=\"checkbox\"> 緊急（停課、食安等，會放在網站最上方）</label>\n          </details>\n          <label for=\"status\">狀態</label>\n          <select id=\"status\"><option>發佈</option><option>待審</option><option>下架</option></select>\n          <div id=\"saveMsg\"></div>\n          <p class=\"row\">\n            <button class=\"btn primary\" id=\"saveBtn\">儲存</button>\n            <button class=\"btn ghost\" id=\"cancelBtn\">清空</button>\n          </p>\n        </div>\n      </section>\n\n      <section id=\"b-imp\" class=\"hide\">\n        <div class=\"card\">\n          <p class=\"meta\" style=\"margin-top:0\">在 LINE 家代群：右上角「≡」→「其他設定」→「傳送聊天記錄」→ 存到「檔案」。再從這裡選那個 .txt。分析在你的手機上進行，只有你勾選匯入的布達會存到試算表。</p>\n          <label for=\"lineFile\">LINE 對話紀錄（.txt）</label><input id=\"lineFile\" type=\"file\" accept=\".txt,text/plain\">\n          <label for=\"impFrom\">從哪一天開始 <small>預設接續上次匯入</small></label><input id=\"impFrom\" type=\"date\">\n          <label for=\"impWho\">幹部的顯示名稱包含 <small>用 | 隔開</small></label><input id=\"impWho\" type=\"text\">\n          <p><button class=\"btn primary\" onclick=\"analyzeLine()\">分析</button></p>\n        </div>\n        <div id=\"impList\"></div><div id=\"impMsg\"></div>\n        <div id=\"impBar\" class=\"card hide\" style=\"position:sticky;bottom:8px\">\n          <label for=\"impStatus\" style=\"margin-top:0\">匯入後的狀態</label>\n          <select id=\"impStatus\"><option>待審</option><option>發佈</option></select>\n          <p class=\"row\" style=\"margin-bottom:0\"><button class=\"btn primary\" id=\"impGo\" onclick=\"doImport()\">匯入</button></p>\n        </div>\n      </section>\n\n      <section id=\"b-list\" class=\"hide\">\n        <div class=\"card\" style=\"padding:12px\">\n          <input id=\"lq\" type=\"search\" placeholder=\"搜尋標題、內容、發布者…\" aria-label=\"搜尋布達\">\n          <div class=\"row\" id=\"lStatus\" style=\"margin-top:10px\"></div>\n          <div class=\"row\" id=\"lSource\" style=\"margin-top:8px\"></div>\n        </div>\n        <div class=\"row\" style=\"justify-content:space-between;align-items:center;margin:4px 0 10px\">\n          <span class=\"meta\" id=\"lCount\"></span>\n          <span class=\"row\"><button class=\"btn ghost small\" onclick=\"loadList()\">重新整理</button><button class=\"btn ghost small\" onclick=\"showLog('list')\">操作紀錄</button></span>\n        </div>\n        <div id=\"list\"></div>\n      </section>\n    </div>\n\n    <!-- ===================== 家長提問 ===================== -->\n    <div id=\"mod-issue\" class=\"hide\">\n      <div class=\"tabs\">\n        <button class=\"tab on\" data-tab=\"i-pend\">待審核<span class=\"n hide\" id=\"pendN2\"></span></button>\n        <button class=\"tab\" data-tab=\"i-list\">議題</button>\n        <button class=\"tab\" data-tab=\"i-imp\">LINE 匯入</button>\n        <button class=\"tab\" data-tab=\"i-stat\">統計</button>\n      </div>\n\n      <section id=\"i-pend\">\n        <p class=\"sec-note\">家代送來的提問先出現在這裡。可以整理後公開、收進議題（先不公開）、併入既有議題，或不處理（只有提問的家代看得到說明）。</p>\n        <div id=\"pendList\"></div>\n      </section>\n\n      <section id=\"i-list\" class=\"hide\">\n        <div class=\"card\" style=\"padding:12px\">\n          <div class=\"row\" style=\"flex-wrap:nowrap\"><input id=\"iq\" type=\"search\" placeholder=\"搜尋標題、內容、回覆、提問人…\" aria-label=\"搜尋議題\"><button class=\"btn primary small\" style=\"flex-shrink:0;height:46px\" onclick=\"openIssue()\">＋ 新增</button></div>\n          <div class=\"row\" id=\"iStatus\" style=\"margin-top:10px\"></div>\n          <div class=\"row\" id=\"iCat\" style=\"margin-top:8px\"></div>\n          <div class=\"row\" id=\"iMisc\" style=\"margin-top:8px\"></div>\n        </div>\n        <div class=\"row\" style=\"justify-content:space-between;align-items:center;margin:4px 0 10px\">\n          <span class=\"meta\" id=\"iCount\"></span>\n          <span class=\"row\"><button class=\"btn ghost small\" onclick=\"loadIssues()\">重新整理</button><button class=\"btn ghost small\" onclick=\"exportIssues()\">匯出 CSV</button></span>\n        </div>\n        <div id=\"issueList\"></div>\n      </section>\n\n      <section id=\"i-imp\" class=\"hide\">\n        <div class=\"card\">\n          <p class=\"meta\" style=\"margin-top:0\">從 LINE 家代群的對話紀錄找出家代的提問，以及幹部後來的回覆。名字會自動遮蔽，原始訊息只在畫面上核對、不會存檔。匯入的議題預設「不公開」，整理好再公開。</p>\n          <label for=\"qFile\">LINE 對話紀錄（.txt）</label><input id=\"qFile\" type=\"file\" accept=\".txt,text/plain\">\n          <div class=\"grid2\">\n            <div><label for=\"qFrom\">從哪一天開始</label><input id=\"qFrom\" type=\"date\"></div>\n            <div><label for=\"qWho\">回覆者（幹部）名稱包含</label><input id=\"qWho\" type=\"text\"></div>\n          </div>\n          <p><button class=\"btn primary\" onclick=\"analyzeQuestions()\">分析提問</button></p>\n        </div>\n        <div id=\"qList\"></div><div id=\"qMsg\"></div>\n        <div id=\"qBar\" class=\"card hide\" style=\"position:sticky;bottom:8px\">\n          <p class=\"row\" style=\"margin:0;align-items:center\"><button class=\"btn primary\" id=\"qGo\" onclick=\"importQuestions()\">匯入</button><span class=\"meta\">匯入後到「議題」編輯、公開</span></p>\n        </div>\n      </section>\n\n      <section id=\"i-stat\" class=\"hide\">\n        <div class=\"card\" style=\"padding:12px\">\n          <div class=\"row\" id=\"sPeriod\"></div>\n          <div class=\"grid2 hide\" id=\"sCustom\" style=\"margin-top:8px\"><input id=\"sFrom\" type=\"date\" aria-label=\"開始日期\"><input id=\"sTo\" type=\"date\" aria-label=\"結束日期\"></div>\n        </div>\n        <div id=\"statBody\"></div>\n      </section>\n    </div>\n\n    <!-- ===================== 設定 ===================== -->\n    <div id=\"mod-set\" class=\"hide\">\n      <div class=\"tabs\">\n        <button class=\"tab on\" data-tab=\"s-roster\">家代名冊與 QR</button>\n        <button class=\"tab\" data-tab=\"s-links\">網站連結</button>\n        <button class=\"tab\" data-tab=\"s-more\">其他</button>\n      </div>\n\n      <section id=\"s-roster\">\n        <p class=\"sec-note\">每位家代有自己的提問連結（QR Code）。連結外流或家代更換時，按「換新連結」，舊的 QR 就會失效。</p>\n        <div class=\"card\">\n          <details>\n            <summary style=\"font-weight:700;cursor:pointer\">匯入或新增家代</summary>\n            <label for=\"rosterText\">一行一位：班級 姓名 <small>例如「102 王小明」，也可以從 Excel 複製兩欄貼上</small></label>\n            <textarea id=\"rosterText\" style=\"min-height:120px\" placeholder=\"101 王小明&#10;102 陳小華\"></textarea>\n            <label for=\"rosterMode\">方式</label>\n            <select id=\"rosterMode\"><option value=\"add\">新增或更新（名冊裡其他人不變）</option><option value=\"replace\">以這份為準（沒列到的人停用）</option></select>\n            <p><button class=\"btn primary\" onclick=\"importRoster()\">匯入名冊</button></p>\n          </details>\n        </div>\n        <div class=\"card\" style=\"padding:12px\">\n          <input id=\"rq\" type=\"search\" placeholder=\"搜尋班級或姓名…\" aria-label=\"搜尋家代\">\n          <div class=\"row\" style=\"margin-top:10px\">\n            <button class=\"btn ghost small\" onclick=\"qrSheet()\">選取的人產生 QR 圖卡</button>\n            <button class=\"btn ghost small\" onclick=\"copyInvites()\">複製選取的人的邀請訊息</button>\n            <button class=\"btn danger small\" onclick=\"resetAll()\">全部換新連結</button>\n          </div>\n        </div>\n        <div class=\"meta\" id=\"rCount\" style=\"margin:4px 2px 10px\"></div>\n        <div id=\"rosterList\"></div>\n      </section>\n\n      <section id=\"s-links\" class=\"hide\">\n        <p class=\"sec-note\">網站上方「相關網站」的連結。沒填網址或取消勾選的不會顯示。儲存後網站約 1～2 分鐘（或下一個整點）更新。</p>\n        <div id=\"linksList\"></div>\n        <p class=\"row\"><button class=\"btn ghost\" onclick=\"addLink()\">＋ 新增一個連結</button><button class=\"btn primary\" onclick=\"saveLinks()\">儲存連結</button></p>\n      </section>\n\n      <section id=\"s-more\" class=\"hide\">\n        <div class=\"card\">\n          <h2 class=\"h\">從試菜網搬移議題</h2>\n          <p class=\"meta\">把試菜網上已公開的午餐議題一次搬過來（分類「午餐與食安」），重複按不會重複匯入。</p>\n          <p><button class=\"btn ghost\" onclick=\"lunchImport()\">開始搬移</button></p>\n          <div id=\"lunchMsg\"></div>\n        </div>\n        <div class=\"card\">\n          <h2 class=\"h\">操作紀錄</h2>\n          <p class=\"meta\">誰在什麼時候新增、修改、公開、刪除了什麼。</p>\n          <p><button class=\"btn ghost\" onclick=\"showLog('logBox')\">顯示最近 100 筆</button></p>\n          <div id=\"logBox\"></div>\n        </div>\n      </section>\n    </div>\n  </div>\n</main>\n\n<!-- 議題編輯視窗 -->\n<div id=\"issueSheet\" class=\"sheet hide\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"isTitle\">\n  <div class=\"sheet-box\">\n    <div class=\"sheet-head\"><h2 id=\"isTitle\">編輯議題</h2><button class=\"xbtn\" aria-label=\"關閉\" onclick=\"closeIssue()\">×</button></div>\n    <div class=\"sheet-body\" id=\"isBody\"></div>\n  </div>\n</div>\n<div id=\"qrSheetBox\" class=\"sheet hide\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"qrTitle\">\n  <div class=\"sheet-box\">\n    <div class=\"sheet-head\"><h2 id=\"qrTitle\">QR Code 圖卡</h2><button class=\"xbtn\" aria-label=\"關閉\" onclick=\"$('qrSheetBox').classList.add('hide')\">×</button></div>\n    <div class=\"sheet-body\" id=\"qrBody\"></div>\n  </div>\n</div>\n<div id=\"toast\" role=\"status\" aria-live=\"polite\"></div>\n\n<script>/*CFG*/</script>\n<!--JS:common.js-->\n<!--JS:detector.js-->\n<!--JS:qr.js-->\n<!--JS:board.js-->\n<!--JS:import.js-->\n<!--JS:issues.js-->\n<!--JS:settings.js-->\n<script>start();</script>\n</body>\n</html>\n",
  "ask.html": "<!doctype html>\n<html lang=\"zh-Hant\">\n<head>\n<meta charset=\"utf-8\">\n<base target=\"_top\">\n<!--CSS-->\n</head>\n<body>\n<header>\n  <h1>東門資訊站・家代提問</h1>\n  <a id=\"siteHome\" href=\"#\" target=\"_blank\" style=\"font-size:14px;color:var(--brand);font-weight:700\">看網站 ›</a>\n</header>\n<main>\n  <div id=\"loading\" class=\"card\"><p class=\"meta\" style=\"margin:0\">讀取中…</p></div>\n  <div id=\"bad\" class=\"card hide\"><h2 class=\"h\">這個連結已經失效</h2><p class=\"meta\" id=\"badMsg\">請向家長會索取新的提問連結（QR Code）。</p></div>\n\n  <div id=\"app\" class=\"hide\">\n    <div class=\"card\" style=\"background:#FFF2DC\">\n      <h2 class=\"h\" id=\"hello\"></h2>\n      <p class=\"meta\" style=\"margin:0\">有學校或家長會相關的問題，可以從這裡提問。家長會整理後會回覆您，常見的問題也會整理公開在網站的「家長提問」專區（不會出現您的姓名和班級）。</p>\n    </div>\n    <div class=\"tabs\">\n      <button class=\"tab on\" data-tab=\"a-new\">我要提問</button>\n      <button class=\"tab\" data-tab=\"a-mine\">我的提問<span class=\"n hide\" id=\"mineN\"></span></button>\n    </div>\n\n    <section id=\"a-new\">\n      <div class=\"card\">\n        <div id=\"editing\" class=\"msg ok hide\"></div>\n        <label>問題類別</label>\n        <div class=\"row\" id=\"mainCats\"></div>\n        <div id=\"subWrap\" class=\"hide\"><label>細項 <small>選最接近的，不確定可以不選</small></label><div class=\"row\" id=\"subCats\"></div></div>\n        <label for=\"qTitle\">標題 <small>選填，一句話說明</small></label>\n        <input id=\"qTitle\" type=\"text\" maxlength=\"60\" placeholder=\"例如：午餐湯品送到教室時溫度不夠\">\n        <label for=\"qText\">想問或想反映的內容</label>\n        <textarea id=\"qText\" placeholder=\"請描述發生什麼事、什麼時候、哪個年級，以及您想知道或建議的事。&#10;請不要寫其他學生的姓名。\"></textarea>\n        <label for=\"qDate\">相關日期 <small>選填</small></label>\n        <input id=\"qDate\" type=\"date\">\n        <label>跟哪一則公告有關 <small>選填</small></label>\n        <div id=\"relSel\"></div>\n        <input id=\"relQ\" type=\"search\" placeholder=\"搜尋學校公告或家長會布達…\"><div class=\"pick hide\" id=\"relPick\"></div>\n        <label>照片或檔案 <small>選填，最多 6 個；每個 20MB 以內。請避免拍到學生正臉</small></label>\n        <input id=\"qFiles\" type=\"file\" multiple accept=\"image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx\">\n        <div class=\"thumbs\" id=\"qThumbs\"></div>\n        <p class=\"meta\" style=\"margin-top:14px\">您的提問原文只有家長會幹部看得到。每天最多提問 <span id=\"limitN\"></span> 則。</p>\n        <div id=\"qMsg\"></div>\n        <p class=\"row\"><button class=\"btn primary\" id=\"sendBtn\">送出提問</button><button class=\"btn ghost\" id=\"clearBtn\">清空</button></p>\n      </div>\n    </section>\n\n    <section id=\"a-mine\" class=\"hide\">\n      <div id=\"mineList\"></div>\n    </section>\n  </div>\n</main>\n<div id=\"toast\" role=\"status\" aria-live=\"polite\"></div>\n<script>/*CFG*/</script>\n<!--JS:ask.js-->\n</body>\n</html>\n",
  "style.css": ":root{--bg:#FBF6EE;--ink:#2B2622;--ink2:#4A423B;--muted:#6E655C;--line:#EFE6D8;--brand:#136F63;--soft:#DDF0EC;--hot:#B4500C}\n*{box-sizing:border-box}\nbody{margin:0;background:var(--bg);color:var(--ink);font-family:\"Noto Sans TC\",system-ui,-apple-system,\"PingFang TC\",sans-serif;font-size:16px}\nheader{position:sticky;top:0;z-index:5;background:#FBF6EEee;border-bottom:1px solid var(--line);padding:12px 16px;display:flex;align-items:center;justify-content:space-between}\nh1{margin:0;font-size:19px}\nmain{max-width:720px;margin:0 auto;padding:16px}\n.tabs{display:flex;gap:8px;margin-bottom:14px}\n.tab{flex:1;height:44px;border-radius:22px;border:1.5px solid var(--line);background:#fff;font:inherit;font-weight:700;cursor:pointer}\n.tab.on{background:var(--brand);border-color:var(--brand);color:#fff}\n.card{background:#fff;border-radius:18px;padding:16px;box-shadow:0 1px 2px #0000000f,0 6px 18px #5038200f;margin-bottom:12px}\nlabel{display:block;font-weight:700;font-size:14px;margin:14px 0 6px}\nlabel small{font-weight:400;color:var(--muted)}\ntextarea,input[type=text],input[type=date],input[type=password],input[type=search],select{width:100%;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:12px;background:#fff}\ntextarea{min-height:200px;line-height:1.6}\ntextarea:focus,input:focus,select:focus{outline:3px solid var(--soft);border-color:var(--brand)}\n.row{display:flex;flex-wrap:wrap;gap:8px}\n.chk{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border:1.5px solid var(--line);border-radius:18px;font-size:14px;background:#fff}\n.btn{height:48px;padding:0 20px;border-radius:24px;border:0;font:inherit;font-weight:700;cursor:pointer}\n.primary{background:var(--brand);color:#fff}\n.ghost{background:#F5EEE3;color:var(--ink2)}\n.danger{background:#FDE2DE;color:#A3261B}\n.thumbs{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}\n.th{position:relative;width:84px;height:84px;border-radius:12px;overflow:hidden;background:#F5EEE3;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--muted);text-align:center}\n.th img{width:100%;height:100%;object-fit:cover}\n.th button{position:absolute;top:2px;right:2px;width:26px;height:26px;border-radius:13px;border:0;background:#000a;color:#fff;cursor:pointer}\n.msg{padding:12px 14px;border-radius:12px;margin:12px 0;font-size:14px}\n.ok{background:var(--soft);color:#0E5249}\n.err{background:#FDE2DE;color:#A3261B}\n.it{display:flex;gap:12px}\n.it .th{flex-shrink:0;width:64px;height:64px}\n.it h3{margin:2px 0;font-size:15px;line-height:1.45}\n.meta{font-size:12px;color:var(--muted)}\n.pill{display:inline-block;padding:1px 8px;border-radius:9px;font-size:12px;font-weight:700;margin-right:6px}\n.p發佈{background:var(--soft);color:#0E5249}\n.p待審{background:#FFE9D9;color:var(--hot)}\n.p隱藏{background:#EDEFF2;color:#46505C}\n.acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}\n.acts .btn{height:38px;padding:0 14px;font-size:14px}\n.filter{display:flex;gap:6px;margin-bottom:10px}\n.hide{display:none!important}\n.cand-row{display:flex;gap:10px;align-items:flex-start;margin:0;font-weight:400}\n.cand-row input{width:22px;height:22px;flex-shrink:0;margin-top:2px;accent-color:var(--brand)}\n.cand .excerpt{margin-top:8px;-webkit-line-clamp:5}\n.cand.dup{opacity:.55}\n.tab{font-size:15px}\n.chipb{height:34px;padding:0 12px;border-radius:17px;border:1.5px solid var(--line);background:#fff;font:inherit;font-size:13px;cursor:pointer}\n.chipb.on{background:var(--brand);border-color:var(--brand);color:#fff}\n.chipb small{opacity:.7}\n.btn.small{height:36px;padding:0 14px;font-size:13px}\n.logrow{padding:8px 0;border-bottom:1px solid var(--line);font-size:14px}\n.logrow:last-child{border:0}\n.p已刪除{background:#FDE2DE;color:#A3261B}\n.p下架{background:#EDEFF2;color:#46505C}\n#toast{visibility:hidden;position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(120px);background:#2B2622;color:#fff;padding:12px 18px;border-radius:14px;font-size:14px;transition:transform .25s;z-index:9;max-width:90vw}\n#toast.show{visibility:visible;transform:translateX(-50%)}\n.excerpt{font-size:13px;color:var(--ink2);white-space:pre-line;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}\n/* ---------- 共用：最上方的模組切換 ---------- */\n.mods{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:5px;background:#fff;border-radius:20px;box-shadow:0 1px 2px #0000000f,0 6px 18px #5038200f;margin-bottom:14px}\n.mod{height:46px;border:0;border-radius:16px;background:transparent;font:inherit;font-size:15px;font-weight:700;color:var(--ink2);cursor:pointer}\n.mod.on{background:var(--ink);color:#fff}\n.mod .n{display:inline-block;min-width:20px;padding:0 6px;margin-left:4px;border-radius:10px;background:#E8833A;color:#fff;font-size:12px}\n.tabs{overflow-x:auto;scrollbar-width:none}\n.tabs::-webkit-scrollbar{display:none}\n.tab{flex:1 0 auto;padding:0 14px;white-space:nowrap}\n.tab .n{display:inline-block;min-width:20px;padding:0 6px;margin-left:4px;border-radius:10px;background:#E8833A;color:#fff;font-size:12px}\n.tab.on .n{background:#fff;color:var(--brand)}\n.sec-note{font-size:13px;color:var(--muted);margin:-4px 2px 12px}\nh2.h{font-size:17px;margin:0 0 6px}\n.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}\n@media(max-width:520px){.grid2{grid-template-columns:1fr}}\n.small-in{padding:8px 10px!important}\n\n/* ---------- 議題清單與狀態 ---------- */\n.st{display:inline-block;padding:1px 8px;border-radius:9px;font-size:12px;font-weight:700;margin-right:6px}\n.st待審核{background:#FFE9D9;color:#B4500C}.st處理中{background:#E6EFFF;color:#1F4E8C}.st已轉達{background:#ECE7FB;color:#553C9A}\n.st已回覆{background:#DDF0EC;color:#0E5249}.st結案{background:#EDEFF2;color:#46505C}.st不處理{background:#F5EEE3;color:#6E655C}.st已刪除{background:#FDE2DE;color:#A3261B}\n.catp{display:inline-block;padding:1px 8px;border-radius:9px;font-size:12px;font-weight:700;margin-right:6px;background:#F5EEE3}\n.pubp{display:inline-block;padding:1px 8px;border-radius:9px;font-size:12px;margin-right:6px;background:#E3F6E0;color:#2B6A1F;font-weight:700}\n.privp{display:inline-block;padding:1px 8px;border-radius:9px;font-size:12px;margin-right:6px;background:#F5EEE3;color:#6E655C}\n.qbox{margin-top:8px;padding:10px 12px;border-radius:12px;background:#FFFBF4;border:1px solid var(--line);font-size:14px;line-height:1.6;white-space:pre-line}\n.rbox{margin-top:8px;padding:10px 12px;border-radius:12px;background:#F1FAF7;border:1px solid #CFE9E2;font-size:14px;line-height:1.6;white-space:pre-line}\n.rbox b{color:#0E5249}\n.chk input{width:18px;height:18px;accent-color:var(--brand)}\n\n/* ---------- 全螢幕編輯視窗 ---------- */\n.sheet{position:fixed;inset:0;z-index:20;background:rgba(43,38,34,.45);display:flex;justify-content:center;align-items:flex-end}\n.sheet.hide{display:none}\n.sheet-box{background:var(--bg);width:100%;max-width:760px;max-height:94vh;overflow:auto;border-radius:22px 22px 0 0;padding:0 0 calc(16px + env(safe-area-inset-bottom))}\n@media(min-width:760px){.sheet{align-items:center}.sheet-box{border-radius:22px}}\n.sheet-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 16px;background:var(--bg);border-bottom:1px solid var(--line)}\n.sheet-head h2{margin:0;font-size:17px}\n.sheet-body{padding:16px}\n.xbtn{width:44px;height:44px;border-radius:22px;border:0;background:#F5EEE3;font-size:22px;cursor:pointer}\n.reply-row{border:1.5px solid var(--line);border-radius:14px;padding:10px;margin-top:8px;background:#fff}\n.rel-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1.5px solid var(--line);border-radius:12px;margin-top:6px;background:#fff;font-size:14px}\n.pick{max-height:260px;overflow:auto;border:1.5px solid var(--line);border-radius:12px;margin-top:6px;background:#fff}\n.pick button{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line);background:#fff;padding:10px 12px;font:inherit;font-size:14px;cursor:pointer}\n.pick button:hover{background:#FFFBF4}\n\n/* ---------- 統計 ---------- */\n.kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;margin-bottom:12px}\n.kpi{background:#fff;border-radius:16px;padding:12px 14px;box-shadow:0 1px 2px #0000000f}\n.kpi b{display:block;font-size:26px;line-height:1.1}\n.kpi span{font-size:12px;color:var(--muted)}\n.bars .bar{display:grid;grid-template-columns:minmax(90px,120px) 1fr 70px;align-items:center;gap:8px;margin:6px 0;font-size:13px}\n.bars .track{display:block;height:14px;border-radius:7px;background:#F5EEE3;overflow:hidden}\n.bars .fill{display:block;height:100%;border-radius:7px;background:var(--brand)}\n.tbl{width:100%;border-collapse:collapse;font-size:13px}\n.tbl th,.tbl td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line)}\n.tbl th{color:var(--muted);font-weight:700;cursor:pointer}\n.tblwrap{overflow-x:auto}\n.qr-card{display:inline-block;margin:6px;text-align:center}\n.qr-card canvas,.qr-card img{width:150px;height:auto;border-radius:10px;border:1px solid var(--line)}\n",
  "common.js": "// 管理頁共用：登入、切換分頁、呼叫伺服器、提示訊息、上傳檔案\nvar PIN = '', WHO = '';\nfunction $(i) { return document.getElementById(i); }\nfunction esc(s) { return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]; }); }\nfunction run(fn, args, ok, fail) {\n  var r = google.script.run.withSuccessHandler(ok || function () {}).withFailureHandler(function (e) { (fail || function (m) { toast('⚠ ' + m, true); })(e && e.message ? e.message : String(e)); });\n  r[fn].apply(r, args);\n}\nfunction call(fn) { var args = [].slice.call(arguments, 1); return new Promise(function (res, rej) { run(fn, args, res, rej); }); }\nfunction toast(m, long) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, long ? 5000 : 2600); }\nfunction fmt(t) { if (!t) return ''; var d = new Date(new Date(t).getTime() + 8 * 3600000).toISOString(); return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16); }\nfunction ymd(t) { return t ? new Date(new Date(t).getTime() + 8 * 3600000).toISOString().slice(0, 10) : ''; }\nfunction todayYmd() { return ymd(new Date()); }\nfunction msg(id, text, ok) { $(id).innerHTML = text ? '<div class=\"msg ' + (ok === false ? 'err' : 'ok') + '\">' + text + '</div>' : ''; }\n\n// ---------- 分頁 ----------\nvar onTab = {};\nfunction showMod(m) {\n  [].forEach.call(document.querySelectorAll('.mod'), function (b) { b.classList.toggle('on', b.getAttribute('data-mod') === m); });\n  ['board', 'issue', 'set'].forEach(function (k) { $('mod-' + k).classList.toggle('hide', k !== m); });\n  var cur = document.querySelector('#mod-' + m + ' .tab.on');\n  if (cur) showTab(cur.getAttribute('data-tab'));\n  try { localStorage.setItem('dmMod', m); } catch (e) {}\n}\nfunction showTab(id) {\n  var mod = $(id).parentNode;\n  [].forEach.call(mod.querySelectorAll('.tab'), function (b) {\n    var t = b.getAttribute('data-tab'); b.classList.toggle('on', t === id); $(t).classList.toggle('hide', t !== id);\n  });\n  if (onTab[id]) onTab[id]();\n}\ndocument.addEventListener('click', function (e) {\n  var b = e.target.closest('[data-mod]'); if (b) { showMod(b.getAttribute('data-mod')); return; }\n  var t = e.target.closest('[data-tab]'); if (t) showTab(t.getAttribute('data-tab'));\n});\n\n// ---------- 登入 ----------\nfunction login() {\n  PIN = $('pin').value.trim(); WHO = $('who').value.trim();\n  if (!WHO) { msg('loginMsg', '請填你的稱呼，操作紀錄會記下是誰改的', false); return; }\n  run('apiLogin', [PIN], function () {\n    try { localStorage.setItem('dmPin', PIN); localStorage.setItem('dmWho', WHO); } catch (e) {}\n    $('login').classList.add('hide'); $('app').classList.remove('hide');\n    run('apiSheetUrl', [PIN], function (u) { var a = $('siteLink'); a.href = u; a.style.display = 'inline'; });\n    var m = 'board'; try { m = localStorage.getItem('dmMod') || 'board'; } catch (e) {}\n    showMod(m);\n    refreshPending();\n  }, function (m) { msg('loginMsg', esc(m), false); });\n}\nfunction initPin() {\n  var a = $('newPin').value.trim(), b = $('newPin2').value.trim();\n  if (a !== b) { msg('initMsg', '兩次輸入的密碼不一樣', false); return; }\n  msg('initMsg', '設定中，第一次大約需要 10 秒…');\n  run('apiInit', [a], function (r) {\n    msg('initMsg', '設定完成！試算表已建立：<a href=\"' + esc(r.sheetUrl) + '\" target=\"_blank\">打開試算表</a>');\n    $('pin').value = a;\n    setTimeout(function () { $('init').classList.add('hide'); $('login').classList.remove('hide'); }, 1500);\n  }, function (m) { msg('initMsg', esc(m), false); });\n}\nfunction refreshPending() {\n  run('apiIssueList', [PIN], function (r) {\n    window.ISSUES = r.issues;\n    var n = r.issues.filter(function (x) { return x.status === '待審核' && !x.deleted; }).length;\n    ['pendN', 'pendN2'].forEach(function (id) { $(id).textContent = n; $(id).classList.toggle('hide', !n); });\n  }, function () {});\n}\n\n// ---------- 上傳檔案（一次一個，避免超過單次大小限制） ----------\nfunction uploadFiles(files, fnName, extraArgs, onEach, maxMb) {\n  var list = [].slice.call(files || []);\n  return new Promise(function (resolve) {\n    var out = [];\n    (function next() {\n      var f = list.shift();\n      if (!f) { resolve(out); return; }\n      if (f.size > (maxMb || 48) * 1024 * 1024) { toast(f.name + ' 超過 ' + (maxMb || 48) + 'MB，請改貼連結', true); next(); return; }\n      var ph = { id: '', type: /^image/.test(f.type) ? 'image' : /^video/.test(f.type) ? 'video' : 'file', name: '上傳中…' };\n      if (onEach) onEach('start', ph);\n      var rd = new FileReader();\n      rd.onload = function () {\n        var b64 = String(rd.result).split(',')[1];\n        run(fnName, extraArgs.concat([f.name, f.type || 'application/octet-stream', b64]), function (m) { out.push(m); if (onEach) onEach('done', ph, m); next(); },\n          function (e) { if (onEach) onEach('fail', ph); toast('上傳失敗：' + e, true); next(); });\n      };\n      rd.readAsDataURL(f);\n    })();\n  });\n}\nfunction thumbHtml(m, i, removable, rmFn) {\n  var ext = ((m.name || '').match(/\\.(\\w+)$/) || ['', ''])[1].toUpperCase();\n  var inner = m.type === 'image' && m.id ? '<img src=\"https://drive.google.com/thumbnail?id=' + esc(m.id) + '&sz=w200\" alt=\"\">'\n    : '<span><b style=\"font-size:14px;color:#136F63\">' + (m.type === 'video' ? '影片' : (ext || '附件')) + '</b><br>' + esc((m.name || '').replace(/\\.\\w+$/, '').slice(0, 14)) + '</span>';\n  return '<div class=\"th\">' + inner + (removable ? '<button aria-label=\"移除\" onclick=\"' + (rmFn || 'rmMedia') + '(' + i + ')\">×</button>' : '') + '</div>';\n}\n\nfunction start() {\n  $('siteHome').href = CFG.siteUrl;\n  $('loginBtn').onclick = login;\n  $('initBtn').onclick = initPin;\n  $('pin').addEventListener('keydown', function (e) { if (e.key === 'Enter') login(); });\n  try { $('pin').value = localStorage.getItem('dmPin') || ''; $('who').value = localStorage.getItem('dmWho') || ''; } catch (e) {}\n  if (typeof boardInit === 'function') boardInit();\n  if (typeof importInit === 'function') importInit();\n  if (typeof issuesInit === 'function') issuesInit();\n  if (typeof settingsInit === 'function') settingsInit();\n  run('apiStatus', [], function (st) {\n    if (!st.ready) $('init').classList.remove('hide');\n    else { $('login').classList.remove('hide'); if ($('pin').value && $('who').value) login(); }\n  });\n}\n",
  "detector.js": "// ======================= 布達辨識（和網站程式共用規則） =======================\n// 依會長、副會長過去半年在家代群的發文習慣整理：@All、【轉知○○處】開頭、「請各班家代協助轉發」、\n// 「以上○○資訊…請轉發」（內容在前幾則）、問候全體家代的長文等。分數 >=4 視為布達，2～3 待審。\nvar MEDIA_RE = /^\\[(照片|影片|檔案|相簿|記事本)\\]$/;\nfunction detectAnnouncement(text) {\n  var t = String(text || '').trim();\n  var r = [], s = 0;\n  if (MEDIA_RE.test(t) || /^\\[(貼圖|語音訊息|通話)\\]/.test(t)) return { score: 0, reasons: ['media'], pointer: false, forward: false };\n  var head = t.replace(/@All/ig, '').replace(/^[\\s\\*]+/, '').trim();\n  var add = function (n, why) { s += n; r.push(why); };\n  if (/@All/i.test(t)) add(3, '@All');\n  if (/^[\\[［【《].{2,30}?[\\]］】》]/.test(head)) add(3, '標籤開頭');\n  if (/#全校家代/.test(t)) add(3, '#全校家代');\n  if (/(協助|麻煩|請|再).{0,12}(轉達|轉發|轉傳|轉知|佈達|布達|分享)/.test(t)) add(2, '請轉發');\n  if (/(分享|轉發|轉傳)(至|到|給)(各班)?(班群|班級|班上|家長)/.test(t)) add(2, '轉班群');\n  if (/^(各位|親愛的|全校)(的)?(家代|家長|家長代表)/.test(head) || /^家代們/.test(head)) add(t.length >= 80 ? 2 : 1, '問候全體');\n  if (/^(轉知|轉發|轉達|協助)?.{0,2}(教務處|學務處|總務處|輔導室|人事室|學校|家長會聯合會|營養師)/.test(head) || /(轉知|轉發|轉達).{0,3}(教務處|學務處|總務處|輔導室|人事室|家長會聯合會|營養師)/.test(t)) add(1, '轉知處室');\n  if (/(報名|開跑|截止|預購|講座|說明會|招募|招生|問卷|開放登記|溫馨提醒|徵件|繳費|放學|停課|活動)/.test(t)) add(1, '公告用語');\n  var first = head.split('\\n')[0].trim();\n  if (t.length >= 150 && first.length > 0 && first.length <= 40 && /\\n\\s*\\n/.test(head.slice(0, first.length + 4))) add(1, '有標題行');\n  if (t.length >= 120 && /(\\d{1,2}\\/\\d{1,2}|\\d+月\\d+日|https?:\\/\\/|[📣📍📅🗓⏰✅①]|1️⃣)/.test(t)) add(2, '長文含日期或連結');\n  if (/^@(?!All)\\S/.test(t)) add(-4, '回覆@個人');\n  if (/^[\\u4e00-\\u9fff]{2,3}(您好|你好|早安|午安|晚安|謝謝)/.test(head) && !/^(各位|家代|大家|親愛)/.test(head)) add(-4, '稱呼個人');\n  if (/(感謝|謝謝)(您的|大家的)?(詢問|提問|回饋|反映|討論)/.test(t.slice(0, 50)) || /^(針對|關於)(以上|上述|家長)?.{0,6}(討論|詢問|提問)/.test(head)) add(-2, '回覆提問');\n  if (t.length < 30 && !/https?:\\/\\//.test(t) && s < 3) add(-2, '短訊');\n  // explicit：「以上…」明確指前面的訊息（往前找 60 分鐘）；implicit：短短一句「請轉發」，內容多半是剛剛傳的（往前找 15 分鐘）\n  var pointer = (/^(以上|上則|上述|上面|如上|前則)/.test(head) || /(以上|上則|上述).{0,15}(資訊|訊息|公告|連結|圖卡|檔案).{0,15}(轉發|轉傳|轉達|分享)/.test(t)) ? 'explicit'\n    : (t.length < 60 && /(轉發|轉傳|轉達|轉知|轉回|回傳|分享)/.test(t)) ? 'implicit' : false;\n  return { score: s, reasons: r, pointer: pointer, forward: /^以下/.test(head) };\n}\n\n// msgs：[{id, ts, who, text}]，依時間排序。同一位幹部前後的照片影片、「以上…」指向的前幾則文字，組成一則\nfunction groupAnnouncements(msgs, opts) {\n  opts = opts || {};\n  var isOfficer = opts.isOfficer || function (who) { return new RegExp(CONFIG.OFFICER_PATTERN).test(who); };\n  var WIN = (opts.windowMin || 15) * 60000;\n  var out = [], used = {};\n  for (var i = 0; i < msgs.length; i++) {\n    var m = msgs[i];\n    if (!isOfficer(m.who) || MEDIA_RE.test(String(m.text).trim())) continue;\n    var d = detectAnnouncement(m.text);\n    if (d.score < 2) continue;\n    var parts = [m], media = [];\n    for (var j = i - 1; j >= 0 && m.ts - msgs[j].ts <= (d.pointer === 'explicit' ? 60 * 60000 : WIN); j--) {\n      var p = msgs[j];\n      if (p.who !== m.who) { if (d.pointer) continue; else break; }\n      if (used[j]) break;\n      if (MEDIA_RE.test(String(p.text).trim())) { media.unshift(p); used[j] = 1; continue; }\n      if (d.pointer && detectAnnouncement(p.text).score < 4) { parts.unshift(p); used[j] = 1; continue; }\n      break;\n    }\n    for (var k = i + 1; k < msgs.length && msgs[k].ts - m.ts <= WIN; k++) {\n      var q = msgs[k];\n      if (q.who !== m.who) break;\n      if (MEDIA_RE.test(String(q.text).trim())) { media.push(q); used[k] = 1; continue; }\n      if (d.forward && detectAnnouncement(q.text).score < 4) { parts.push(q); used[k] = 1; continue; }\n      break;\n    }\n    used[i] = 1;\n    out.push({ ts: m.ts, who: m.who, score: d.score, reasons: d.reasons, text: parts.map(function (x) { return x.text; }).join('\\n\\n'),\n      ids: parts.concat(media).sort(function (a, b) { return a.ts - b.ts; }).map(function (x) { return x.id; }) });\n  }\n  return out;\n}\n\n",
  "qr.js": "// 輕量 QR Code 產生器（位元組模式、糾錯等級 M、版本 1–40）。\n// 依 ISO/IEC 18004 的公開演算法撰寫，不依賴外部套件。\n// 用法：const q = QR.make(\"https://...\"); q.size; q.get(x, y) → true 代表黑點\n(function (root) {\n  const ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];\n  const BLK_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];\n  const rawModules = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };\n  const dataCodewords = v => Math.floor(rawModules(v) / 8) - ECC_M[v] * BLK_M[v];\n  const gmul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; };\n  const rsDivisor = n => { const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1;\n    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = gmul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = gmul(root, 2); } return r; };\n  const rsRemainder = (data, div) => { const r = div.map(() => 0);\n    for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gmul(c, f); }); } return r; };\n  const utf8 = s => Array.from(new TextEncoder().encode(s));\n\n  function make(text) {\n    const bytes = utf8(text);\n    let ver = 1;\n    for (; ver <= 40; ver++) { const cc = ver < 10 ? 8 : 16; if (4 + cc + bytes.length * 8 <= dataCodewords(ver) * 8) break; }\n    if (ver > 40) throw new Error(\"內容太長，無法產生 QR Code\");\n    // 資料位元\n    const bits = []; const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };\n    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));\n    const cap = dataCodewords(ver) * 8;\n    put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);\n    for (let p = 0xEC; bits.length < cap; p ^= 0xEC ^ 0x11) put(p, 8);\n    const data = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }\n    // 糾錯碼與交錯\n    const nb = BLK_M[ver], ecl = ECC_M[ver], raw = Math.floor(rawModules(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(ecl), blocks = [];\n    for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k + shortLen - ecl + (i < nShort ? 0 : 1)); k += d.length; const e = rsRemainder(d, div); if (i < nShort) d.push(0); blocks.push(d.concat(e)); }\n    const cw = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i != shortLen - ecl || j >= nShort) cw.push(b[i]); });\n    // 畫功能圖形\n    const size = ver * 4 + 17, m = [], fn = [];\n    for (let y = 0; y < size; y++) { m.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }\n    const setF = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };\n    for (let i = 0; i < size; i++) { setF(6, i, i % 2 == 0); setF(i, 6, i % 2 == 0); }\n    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([cx, cy]) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < size && y >= 0 && y < size) setF(x, y, d != 2 && d != 4); } });\n    if (ver > 1) { const n = Math.floor(ver / 7) + 2, step = ver == 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, pos = [6];\n      for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);\n      pos.forEach((a, i) => pos.forEach((b, j) => { if ((i == 0 && j == 0) || (i == 0 && j == n - 1) || (i == n - 1 && j == 0)) return;\n        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setF(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) != 1); })); }\n    const drawFormat = mask => { const d = (0 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const f = ((d << 10) | r) ^ 0x5412, bit = i => ((f >>> i) & 1) == 1;\n      for (let i = 0; i <= 5; i++) setF(8, i, bit(i)); setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8)); for (let i = 9; i < 15; i++) setF(14 - i, 8, bit(i));\n      for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) setF(8, size - 15 + i, bit(i)); setF(8, size - 8, true); };\n    drawFormat(0);\n    if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25); const v = (ver << 12) | r;\n      for (let i = 0; i < 18; i++) { const b = ((v >>> i) & 1) == 1, a = size - 11 + i % 3, c = Math.floor(i / 3); setF(a, c, b); setF(c, a, b); } }\n    // 放入資料\n    let i = 0;\n    for (let right = size - 1; right >= 1; right -= 2) { if (right == 6) right = 5;\n      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) == 0, y = up ? size - 1 - vert : vert;\n        if (!fn[y][x] && i < cw.length * 8) { m[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) == 1; i++; } } }\n    // 遮罩：挑懲罰分數最低者\n    const cond = [(x, y) => (x + y) % 2 == 0, (x, y) => y % 2 == 0, x => x % 3 == 0, (x, y) => (x + y) % 3 == 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 == 0,\n      (x, y) => x * y % 2 + x * y % 3 == 0, (x, y) => (x * y % 2 + x * y % 3) % 2 == 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 == 0];\n    const apply = k => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && cond[k](x, y)) m[y][x] = !m[y][x]; };\n    const penalty = () => { let p = 0, dark = 0;\n      for (let a = 0; a < 2; a++) for (let u = 0; u < size; u++) { let run = 1; for (let v = 1; v <= size; v++) { const cur = v < size ? (a ? m[v][u] : m[u][v]) : null, prev = a ? m[v - 1][u] : m[u][v - 1];\n        if (cur === prev) run++; else { if (run >= 5) p += 3 + run - 5; run = 1; } } }\n      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = m[y][x]; if (c == m[y][x + 1] && c == m[y + 1][x] && c == m[y + 1][x + 1]) p += 3; }\n      m.forEach(r => r.forEach(c => { if (c) dark++; })); const t = size * size; p += Math.floor(Math.abs(dark * 20 - t * 10) / t) * 10; return p; };\n    let best = 0, bestP = Infinity;\n    for (let k = 0; k < 8; k++) { apply(k); drawFormat(k); const p = penalty(); if (p < bestP) { bestP = p; best = k; } apply(k); }\n    apply(best); drawFormat(best);\n    return { size, version: ver, get: (x, y) => x >= 0 && y >= 0 && x < size && y < size && m[y][x] };\n  }\n\n  // 畫到 canvas：scale＝每格像素，回傳畫好的 QR 區域大小\n  function draw(ctx, q, x0, y0, px) { ctx.fillStyle = \"#fff\"; ctx.fillRect(x0, y0, (q.size + 8) * px, (q.size + 8) * px); ctx.fillStyle = \"#000\";\n    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.get(x, y)) ctx.fillRect(x0 + (x + 4) * px, y0 + (y + 4) * px, px, px);\n    return (q.size + 8) * px; }\n\n  root.QR = { make, draw };\n  if (typeof module != \"undefined\") module.exports = root.QR;\n})(typeof window != \"undefined\" ? window : globalThis);\n",
  "board.js": "// 布達：貼公告、編輯、管理清單（下架、刪除、還原、操作紀錄）\nvar media = [], editId = '', items = [];\nvar bStatus = '', bSource = '';\n\nfunction boardInit() {\n  CFG.cats.forEach(function (c) { var o = document.createElement('option'); o.textContent = c; $('cat').append(o); });\n  for (var g = 1; g <= 6; g++) $('grades').insertAdjacentHTML('beforeend', '<label class=\"chk\"><input type=\"checkbox\" value=\"' + g + '\"> ' + '一二三四五六'[g - 1] + '年級</label>');\n  $('files').onchange = function () { addFiles(this.files); this.value = ''; };\n  $('saveBtn').onclick = save;\n  $('cancelBtn').onclick = cancelEdit;\n  $('lq').oninput = showList;\n  onTab['b-list'] = loadList;\n}\n\nfunction drawThumbs() { $('thumbs').innerHTML = media.map(function (m, i) { return thumbHtml(m, i, true); }).join(''); }\nfunction rmMedia(i) { media.splice(i, 1); drawThumbs(); }\nfunction addFiles(fs) {\n  uploadFiles(fs, 'apiUpload', [PIN], function (st, ph, m) {\n    if (st === 'start') media.push(ph);\n    else if (st === 'done') media[media.indexOf(ph)] = m;\n    else media.splice(media.indexOf(ph), 1);\n    drawThumbs();\n  }, 48);\n}\nfunction formData() {\n  var gs = [].slice.call(document.querySelectorAll('#grades input:checked')).map(function (x) { return x.value; }).join(',');\n  return { id: editId, text: $('text').value, title: $('title').value, category: $('cat').value, grades: gs, deadline: $('dl').value, urgent: $('urgent').checked, status: $('status').value, media: media.filter(function (m) { return m.id; }) };\n}\nfunction isDirty() { return !!(editId || $('text').value.trim() || $('title').value.trim() || media.length); }\nfunction save() {\n  if (media.some(function (m) { return !m.id; })) { toast('檔案還在上傳，請稍等'); return; }\n  $('saveBtn').disabled = true;\n  var wasEdit = !!editId;\n  run('apiSave', [PIN, formData(), WHO], function (r) {\n    $('saveBtn').disabled = false;\n    msg('saveMsg', '已儲存！' + (r.instant ? '網站約 1～2 分鐘後更新。' : '網站會在下一個整點更新。'));\n    resetForm(true);\n    if (wasEdit) showTab('b-list');\n  }, function (e) { $('saveBtn').disabled = false; msg('saveMsg', esc(e), false); });\n}\nfunction resetForm(keepMsg) {\n  editId = ''; media = []; drawThumbs();\n  ['text', 'title', 'dl'].forEach(function (i) { $(i).value = ''; });\n  $('cat').value = ''; $('status').value = '發佈'; $('urgent').checked = false;\n  [].forEach.call(document.querySelectorAll('#grades input'), function (x) { x.checked = false; });\n  $('editing').classList.add('hide');\n  $('cancelBtn').textContent = '清空';\n  if (!keepMsg) msg('saveMsg', '');\n}\n// 「不修改，直接關閉」：編輯中按「取消編輯」回到清單；新增中按「清空」\nfunction cancelEdit() {\n  var wasEdit = !!editId;\n  if (!wasEdit && isDirty() && !confirm('要清空剛剛輸入的內容嗎？')) return;\n  resetForm();\n  if (wasEdit) { showTab('b-list'); toast('已取消編輯，內容沒有變更'); }\n}\nfunction edit(id) {\n  var x = items.filter(function (i) { return i.id == id; })[0];\n  if (!x) return;\n  showTab('b-new');\n  editId = id; media = x.media.slice(); drawThumbs();\n  $('text').value = x.text; $('title').value = x.title; $('cat').value = x.category; $('dl').value = x.deadline;\n  $('urgent').checked = x.urgent; $('status').value = x.status === '已刪除' ? '下架' : x.status;\n  var gs = String(x.grades).split(/[,，、\\s]+/);\n  [].forEach.call(document.querySelectorAll('#grades input'), function (i) { i.checked = gs.indexOf(i.value) >= 0; });\n  $('editing').innerHTML = '正在編輯：' + esc(x.title || x.text.slice(0, 20)) + '　<button class=\"btn ghost small\" onclick=\"cancelEdit()\">不修改，關閉</button>';\n  $('editing').classList.remove('hide');\n  $('cancelBtn').textContent = '取消編輯';\n  scrollTo(0, 0);\n}\n\n// ---------- 管理清單 ----------\nfunction chips(boxId, values, cur, set, keyOf, all, rerender) {\n  var counts = {}; all.forEach(function (x) { var k = keyOf(x); counts[k] = (counts[k] || 0) + 1; });\n  $(boxId).innerHTML = [''].concat(values).map(function (v) {\n    var n = v ? (counts[v] || 0) : all.length;\n    if (v && !n) return '';\n    return '<button class=\"chipb' + (cur === v ? ' on' : '') + '\" data-v=\"' + esc(v) + '\">' + esc(v || '全部') + ' <small>' + n + '</small></button>';\n  }).join('');\n  [].forEach.call($(boxId).querySelectorAll('button'), function (b) { b.onclick = function () { set(b.getAttribute('data-v')); rerender(); }; });\n}\nfunction loadList() {\n  $('list').innerHTML = '<p class=\"meta\">讀取中…</p>';\n  run('apiList', [PIN], function (r) { items = r; showList(); });\n}\nfunction showList() {\n  chips('lStatus', ['發佈', '待審', '下架', '已刪除'], bStatus, function (v) { bStatus = v; }, function (x) { return x.status; }, items, showList);\n  chips('lSource', ['人工', 'LINE匯入', 'LINE小幫手'], bSource, function (v) { bSource = v; }, function (x) { return x.source || '人工'; }, items, showList);\n  var q = ($('lq').value || '').trim().toLowerCase();\n  var l = items.filter(function (x) {\n    if (bStatus ? x.status !== bStatus : x.status === '已刪除') return false;\n    if (bSource && (x.source || '人工') !== bSource) return false;\n    return !q || (x.title + ' ' + x.text + ' ' + (x.author || '') + ' ' + (x.modifiedBy || '')).toLowerCase().indexOf(q) >= 0;\n  });\n  $('lCount').textContent = '共 ' + l.length + ' 則' + (bStatus ? '' : '（不含已刪除）');\n  $('list').innerHTML = l.length ? l.slice(0, 200).map(function (x) {\n    var title = x.title || String(x.text).replace(/@All/g, '').trim().split('\\n')[0].slice(0, 40);\n    var id = esc(x.id), b = function (cls, fn, label) { return '<button class=\"btn ' + cls + '\" onclick=\"' + fn + '(\\'' + id + '\\')\">' + label + '</button>'; };\n    var acts = x.status === '已刪除' ? b('ghost', 'restoreItem', '還原')\n      : b('ghost', 'edit', '編輯') + (x.status !== '發佈' ? b('primary', 'publishItem', x.status === '下架' ? '重新發佈' : '發佈') : '') + (x.status !== '下架' ? b('ghost', 'unpublishItem', '下架') : '') + b('danger', 'delItem', '刪除');\n    return '<div class=\"card\"><div class=\"it\">' + (x.media[0] && x.media[0].type === 'image' ? thumbHtml(x.media[0], 0, false) : '') + '<div style=\"min-width:0;flex:1\"><div class=\"meta\"><span class=\"pill p' + esc(x.status) + '\">' + esc(x.status) + '</span>' + esc(fmt(x.created)) + '・' + esc(x.source || '人工') + (x.author ? '・' + esc(x.author) : '') + '</div><h3>' + esc(title) + '</h3><div class=\"excerpt\">' + esc(x.text) + '</div>' +\n      (x.media.length ? '<div class=\"meta\" style=\"margin-top:4px\">附件 ' + x.media.length + ' 個</div>' : '') +\n      (x.modified ? '<div class=\"meta\" style=\"margin-top:4px\">' + (x.status === '已刪除' ? '刪除' : '最後修改') + '：' + esc(fmt(x.modified)) + (x.modifiedBy ? '・' + esc(x.modifiedBy) : '') + '</div>' : '') +\n      '</div></div><div class=\"acts\">' + acts + '</div></div>';\n  }).join('') : '<p class=\"meta\">沒有符合的布達</p>';\n}\nfunction doneList(m) { return function () { loadList(); if (m) toast(m); }; }\nfunction publishItem(id) { run('apiSetStatus', [PIN, id, '發佈', WHO], doneList('已發佈，網站下次更新時會出現')); }\nfunction unpublishItem(id) { run('apiSetStatus', [PIN, id, '下架', WHO], doneList('已下架，紀錄保留在「下架」')); }\nfunction delItem(id) { if (!confirm('確定要刪除嗎？\\n會從網站拿掉，並移到「已刪除」保存，之後還可以還原。')) return; run('apiDelete', [PIN, id, WHO], doneList('已刪除，可在「已刪除」還原')); }\nfunction restoreItem(id) { run('apiRestore', [PIN, id, WHO], doneList('已還原為「下架」，需要時再按發佈')); }\nfunction showLog(target) {\n  var box = target === 'list' ? $('list') : $(target);\n  box.innerHTML = '<p class=\"meta\">讀取中…</p>';\n  run('apiLog', [PIN], function (r) {\n    if (target === 'list') $('lCount').textContent = '最近 ' + r.length + ' 筆操作紀錄';\n    box.innerHTML = '<div class=\"card\">' + (r.length ? r.map(function (x) { return '<div class=\"logrow\"><span class=\"meta\">' + esc(fmt(x.at)) + '</span> <b>' + esc(x.who || '（未填稱呼）') + '</b> ' + esc(x.action) + (x.title ? '：' + esc(x.title) : '') + '</div>'; }).join('') : '<p class=\"meta\">還沒有紀錄</p>') + '</div>';\n  });\n}\nwindow.addEventListener('beforeunload', function (e) { if (editId && isDirty()) { e.preventDefault(); e.returnValue = ''; } });\n",
  "import.js": "// 布達：匯入 LINE 對話紀錄（在手機上分析，只送出勾選的布達）\n(function () {\nvar MEDIA_RE = /^\\[(照片|影片|檔案|相簿|記事本)\\]$/;\nvar cands = [];\nfunction parseLine(txt) {\n  var lines = String(txt).replace(/\\r/g, '').split('\\n'), out = [], date = null, cur = null;\n  var dRe = /^(\\d{4})[\\/.](\\d{1,2})[\\/.](\\d{1,2})/;\n  var mRe = /^(上午|下午|AM|PM)?\\s?(\\d{1,2}):(\\d{2})(?:\\s?(AM|PM))?\\t([^\\t]*)\\t?(.*)$/i;\n  for (var i = 0; i < lines.length; i++) {\n    var ln = lines[i], d = ln.match(dRe);\n    if (d && ln.length < 30 && !/\\t/.test(ln)) { date = [d[1], ('0' + d[2]).slice(-2), ('0' + d[3]).slice(-2)].join('-'); cur = null; continue; }\n    var m = date && ln.match(mRe);\n    if (m) {\n      var h = Number(m[2]), ap = (m[1] || m[4] || '').toUpperCase();\n      if ((ap === '下午' || ap === 'PM') && h < 12) h += 12;\n      if ((ap === '上午' || ap === 'AM') && h === 12) h = 0;\n      cur = { ts: new Date(date + 'T' + ('0' + h).slice(-2) + ':' + m[3] + ':00+08:00').getTime(), who: m[5], text: m[6] };\n      out.push(cur); continue;\n    }\n    if (cur) cur.text += '\\n' + ln;\n  }\n  out.forEach(function (x, i) {\n    var t = x.text.trim();\n    if (t.charAt(0) === '\"' && t.charAt(t.length - 1) === '\"') t = t.slice(1, -1).replace(/\"\"/g, '\"');\n    x.text = t; x.id = String(i);\n  });\n  return out;\n}\nfunction keyOf(m) { var s = m.who + '|' + m.ts + '|' + m.text.slice(0, 40), h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'imp:' + m.ts + ':' + (h >>> 0).toString(36); }\nfunction fmt(ts) { var d = new Date(ts + 8 * 3600000).toISOString(); return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16); }\n\nwindow.analyzeLine = function () {\n  var f = $('lineFile').files[0];\n  if (!f) { alert('請先選擇 LINE 匯出的 .txt 檔'); return; }\n  var from = $('impFrom').value ? new Date($('impFrom').value + 'T00:00:00+08:00').getTime() : 0;\n  var pat = new RegExp($('impWho').value.trim() || '會長|副會');\n  $('impList').innerHTML = '<p class=meta>分析中…</p>';\n  var rd = new FileReader();\n  rd.onload = function () {\n    var msgs = parseLine(rd.result).filter(function (m) { return m.ts >= from; });\n    if (!msgs.length) { $('impList').innerHTML = '<div class=\"msg err\">讀不到對話。請確認是從 LINE 聊天室「其他設定 → 傳送聊天記錄」匯出的 .txt，以及開始日期沒有設太晚。</div>'; return; }\n    var byId = {}; msgs.forEach(function (m) { byId[m.id] = m; });\n    var groups = groupAnnouncements(msgs, { windowMin: 15, isOfficer: function (w) { return pat.test(w); } });\n    run('apiImportedKeys', [PIN], function (keys) {\n      var known = {}; keys.forEach(function (k) { known[k] = 1; });\n      cands = groups.map(function (g) {\n        var first = byId[g.ids.filter(function (id) { return !MEDIA_RE.test(byId[id].text); })[0] || g.ids[0]];\n        var media = g.ids.filter(function (id) { return MEDIA_RE.test(byId[id].text); }).length;\n        var key = keyOf(first);\n        return { key: key, ts: g.ts, who: g.who, text: g.text, score: g.score, media: media, dup: !!known[key] };\n      }).reverse();\n      drawCands(msgs.length);\n    });\n  };\n  rd.readAsText(f, 'utf-8');\n};\nfunction drawCands(n) {\n  if (!cands.length) { $('impList').innerHTML = '<div class=\"msg ok\">看過 ' + n + ' 則訊息，這段期間沒有找到幹部的布達。</div>'; $('impBar').classList.add('hide'); return; }\n  $('impList').innerHTML = '<p class=meta>看過 ' + n + ' 則訊息，找到 ' + cands.length + ' 則可能的布達。預設已勾選把握高的，請檢查後匯入。</p>' + cands.map(function (c, i) {\n    var sure = c.score >= 4;\n    return '<div class=\"card cand' + (c.dup ? ' dup' : '') + '\"><label class=\"cand-row\"><input type=\"checkbox\" data-i=\"' + i + '\"' + (c.dup ? ' disabled' : sure ? ' checked' : '') + '>' +\n      '<span><span class=\"meta\">' + esc(fmt(c.ts)) + '・' + esc(c.who) + '</span>' +\n      (c.dup ? '<span class=\"pill p隱藏\">已匯入過</span>' : sure ? '<span class=\"pill p發佈\">把握高</span>' : '<span class=\"pill p待審\">請確認</span>') +\n      (c.media ? '<span class=\"pill p隱藏\">原附 ' + c.media + ' 個圖片／影片</span>' : '') + '</span></label>' +\n      '<div class=\"excerpt\">' + esc(c.text.replace(/@All/g, '').trim()) + '</div></div>';\n  }).join('');\n  $('impBar').classList.remove('hide');\n  countSel();\n  [].forEach.call(document.querySelectorAll('#impList input'), function (x) { x.onchange = countSel; });\n}\nfunction countSel() { $('impGo').textContent = '匯入勾選的 ' + document.querySelectorAll('#impList input:checked').length + ' 則'; }\nwindow.doImport = function () {\n  var sel = [].map.call(document.querySelectorAll('#impList input:checked'), function (x) { return cands[Number(x.getAttribute('data-i'))]; });\n  if (!sel.length) { alert('還沒有勾選'); return; }\n  $('impGo').disabled = true;\n  run('apiImport', [PIN, sel.map(function (c) { return { key: c.key, ts: c.ts, who: c.who, text: c.text }; }), $('impStatus').value, WHO], function (r) {\n    $('impGo').disabled = false;\n    sel.forEach(function (c) { c.dup = true; });\n    drawCands(0);\n    $('impMsg').innerHTML = '<div class=\"msg ok\">已匯入 ' + r.added + ' 則' + (r.skipped ? '（' + r.skipped + ' 則之前匯入過，已略過）' : '') + '。原本附的圖片影片請到「管理布達」編輯補上。</div>';\n    try { localStorage.setItem('dmImpFrom', new Date(Math.max.apply(null, sel.map(function (c) { return c.ts; })) + 8 * 3600000).toISOString().slice(0, 10)); } catch (e) {}\n  }, function (e) { $('impGo').disabled = false; alert(e); });\n};\n\n\nwindow.importInit = function () {\n  $('impWho').value = CFG.officer;\n  try { $('impFrom').value = localStorage.getItem('dmImpFrom') || new Date(Date.now() - 6 * 86400000 + 8 * 3600000).toISOString().slice(0, 10); } catch (e) {}\n};\n// 給「家長提問」的 LINE 匯入共用\nwindow.parseLineChat = parseLine;\n})();\n",
  "issues.js": "// 家長提問議題（後台）：待審核、議題清單與編輯、LINE 匯入、統計\n(function () {\n  var I = [];             // 全部議題（含已刪除）\n  var f = { st: '', cat: '', misc: '' };\n  var cur = null;         // 編輯中的議題\n  var posts = null;       // 網站上的公告（關聯用）\n  var CATS = CFG.issueCats, ST = CFG.issueStatus;\n  var catColor = function (m) { var c = CATS.filter(function (x) { return x.name === m; })[0]; return c ? c.color : '#46505C'; };\n  var catPill = function (x) { return '<span class=\"catp\" style=\"color:' + catColor(x.main) + '\">' + esc(x.main) + (x.sub ? '・' + esc(x.sub) : '') + '</span>'; };\n  var stPill = function (s) { return '<span class=\"st st' + esc(s) + '\">' + esc(s) + '</span>'; };\n  var live = function () { return I.filter(function (x) { return !x.deleted; }); };\n  var byId = function (id) { return I.filter(function (x) { return x.id === id; })[0]; };\n  var childrenOf = function (id) { return live().filter(function (x) { return x.mergedTo === id; }); };\n  var titleOf = function (x) { return x.title || String(x.question || '').replace(/\\s+/g, ' ').slice(0, 40) || '（未命名）'; };\n\n  window.issuesInit = function () {\n    onTab['i-pend'] = function () { loadIssues(renderPending); };\n    onTab['i-list'] = function () { loadIssues(renderList); };\n    onTab['i-stat'] = function () { loadIssues(renderStats); };\n    onTab['i-imp'] = function () { if (!I.length) loadIssues(); };\n    $('iq').oninput = renderList;\n    $('qWho').value = CFG.officer;\n    $('qFrom').value = new Date(Date.now() - 30 * 86400000 + 8 * 3600000).toISOString().slice(0, 10);\n  };\n\n  window.loadIssues = function (then) {\n    run('apiIssueList', [PIN], function (r) {\n      I = r.issues; window.ISSUES = I;\n      var n = I.filter(function (x) { return x.status === '待審核' && !x.deleted; }).length;\n      ['pendN', 'pendN2'].forEach(function (id) { $(id).textContent = n; $(id).classList.toggle('hide', !n); });\n      (then || function () {})();\n    });\n  };\n\n  function mediaThumbs(list) { return (list || []).length ? '<div class=\"thumbs\">' + list.map(function (m, i) { return thumbHtml(m, i, false); }).join('') + '</div>' : ''; }\n  function relHtml(list) { return (list || []).length ? '<div class=\"meta\" style=\"margin-top:6px\">相關公告：' + list.map(function (r) { return esc(r.title); }).join('、') + '</div>' : ''; }\n  function lastReply(x) { var r = (x.replies || [])[x.replies.length - 1]; return r ? '<div class=\"rbox\"><b>' + esc(r.by) + '回覆</b>（' + esc(r.at) + '）\\n' + esc(String(r.text).slice(0, 160)) + (r.text.length > 160 ? '…' : '') + '</div>' : ''; }\n\n  // ---------- 待審核 ----------\n  function renderPending() {\n    var l = live().filter(function (x) { return x.status === '待審核'; });\n    $('pendList').innerHTML = l.length ? l.map(function (x) {\n      var id = esc(x.id);\n      return '<div class=\"card\"><div class=\"meta\">' + stPill('待審核') + esc(fmt(x.created)) + '・' + esc(x.source) + '・<b>' + esc(x.cls) + ' ' + esc(x.asker) + '</b></div>' +\n        '<div style=\"margin-top:6px\">' + catPill(x) + '</div><h3 style=\"margin:6px 0 0;font-size:16px\">' + esc(x.title || '（沒有填標題）') + '</h3>' +\n        '<div class=\"qbox\">' + esc(x.question) + '</div>' + mediaThumbs(x.media) + relHtml(x.related) +\n        '<div class=\"acts\">' +\n        '<button class=\"btn primary\" onclick=\"openIssue(\\'' + id + '\\',{pub:true})\">整理後公開</button>' +\n        '<button class=\"btn ghost\" onclick=\"issueAct(\\'' + id + '\\',\\'status\\',{status:\\'處理中\\'},\\'已收進議題（不公開）\\')\">收進議題（先不公開）</button>' +\n        '<button class=\"btn ghost\" onclick=\"pickMerge(\\'' + id + '\\')\">併入既有議題</button>' +\n        '<button class=\"btn ghost\" onclick=\"rejectIssue(\\'' + id + '\\')\">不處理</button>' +\n        '<button class=\"btn danger\" onclick=\"delIssue(\\'' + id + '\\')\">刪除</button></div></div>';\n    }).join('') : '<div class=\"card\"><p class=\"meta\" style=\"margin:0\">目前沒有待審核的提問。</p></div>';\n  }\n\n  // ---------- 議題清單 ----------\n  function renderList() {\n    var all = I;\n    chips('iStatus', ST.concat(['已刪除']), f.st, function (v) { f.st = v; }, function (x) { return x.status; }, all, renderList);\n    chips('iCat', CATS.map(function (c) { return c.name; }), f.cat, function (v) { f.cat = v; }, function (x) { return x.main; }, live(), renderList);\n    chips('iMisc', ['公開', '不公開', '已併入', '家代提問', 'LINE匯入', '幹部新增', '試菜網匯入'], f.misc, function (v) { f.misc = v; }, miscKey, live(), renderList);\n    var q = ($('iq').value || '').trim().toLowerCase();\n    var l = all.filter(function (x) {\n      if (f.st ? x.status !== f.st : x.deleted) return false;\n      if (f.cat && x.main !== f.cat) return false;\n      if (f.misc && !miscMatch(x, f.misc)) return false;\n      if (!q) return true;\n      return [x.title, x.question, x.summary, x.asker, x.cls, x.main, x.sub, (x.replies || []).map(function (r) { return r.text; }).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;\n    }).sort(function (a, b) { return (b.pinned - a.pinned) || String(b.created).localeCompare(String(a.created)); });\n    $('iCount').textContent = '共 ' + l.length + ' 則' + (f.st ? '' : '（不含已刪除）');\n    $('issueList').innerHTML = l.length ? l.slice(0, 200).map(card).join('') : '<p class=\"meta\">沒有符合的議題</p>';\n  }\n  function miscKey(x) { return x.mergedTo ? '已併入' : x.pub ? '公開' : '不公開'; }\n  function miscMatch(x, v) {\n    if (v === '公開') return x.pub && !x.mergedTo; if (v === '不公開') return !x.pub && !x.mergedTo; if (v === '已併入') return !!x.mergedTo;\n    return x.source === v;\n  }\n  function card(x) {\n    var id = esc(x.id), kids = childrenOf(x.id), parent = x.mergedTo ? byId(x.mergedTo) : null;\n    var acts = x.deleted ? '<button class=\"btn ghost\" onclick=\"issueAct(\\'' + id + '\\',\\'restore\\',{},\\'已還原（不公開）\\')\">還原</button>'\n      : '<button class=\"btn ghost\" onclick=\"openIssue(\\'' + id + '\\')\">編輯</button>' +\n        (x.mergedTo ? '<button class=\"btn ghost\" onclick=\"issueAct(\\'' + id + '\\',\\'unmerge\\',{},\\'已取消合併\\')\">取消合併</button>'\n          : (x.pub ? '<button class=\"btn ghost\" onclick=\"issueAct(\\'' + id + '\\',\\'unpublish\\',{},\\'已取消公開\\')\">取消公開</button>' : '<button class=\"btn primary\" onclick=\"issueAct(\\'' + id + '\\',\\'publish\\',{},\\'已公開\\')\">公開</button>') +\n            '<button class=\"btn ghost\" onclick=\"pickMerge(\\'' + id + '\\')\">併入…</button>') +\n        '<button class=\"btn danger\" onclick=\"delIssue(\\'' + id + '\\')\">刪除</button>';\n    return '<div class=\"card\"><div class=\"meta\">' + stPill(x.status) + (x.mergedTo ? '<span class=\"privp\">已併入</span>' : x.pub ? '<span class=\"pubp\">公開</span>' : '<span class=\"privp\">不公開</span>') +\n      (x.pinned ? '<span class=\"pill\" style=\"background:#FFF3C4;color:#7A5600\">置頂</span>' : '') + esc(fmt(x.created)) + '・' + esc(x.source) + (x.asker ? '・' + esc(x.cls) + ' ' + esc(x.asker) : '') + '</div>' +\n      '<div style=\"margin-top:6px\">' + catPill(x) + '</div><h3 style=\"margin:6px 0 0;font-size:16px\">' + esc(titleOf(x)) + '</h3>' +\n      (x.summary ? '<div class=\"excerpt\" style=\"margin-top:4px\">' + esc(x.summary) + '</div>' : '<div class=\"excerpt\" style=\"margin-top:4px\">' + esc(x.question) + '</div>') +\n      lastReply(x) + relHtml(x.related) +\n      (kids.length ? '<div class=\"meta\" style=\"margin-top:6px\">已併入 ' + kids.length + ' 則提問（共 ' + (kids.length + 1) + ' 人次）</div>' : '') +\n      (parent ? '<div class=\"meta\" style=\"margin-top:6px\">併入：' + esc(titleOf(parent)) + '</div>' : '') +\n      (x.modified ? '<div class=\"meta\" style=\"margin-top:4px\">' + (x.deleted ? '刪除' : '最後修改') + '：' + esc(fmt(x.modified)) + (x.modifiedBy ? '・' + esc(x.modifiedBy) : '') + '</div>' : '') +\n      '<div class=\"acts\">' + acts + '</div></div>';\n  }\n\n  window.issueAct = function (id, action, extra, okMsg) {\n    run('apiIssueAction', [PIN, id, action, WHO, extra || {}], function () { toast(okMsg || '已更新'); loadIssues(refreshCurrent); });\n  };\n  function refreshCurrent() {\n    var t = document.querySelector('#mod-issue .tab.on'); if (!t) return;\n    var tab = t.getAttribute('data-tab');\n    if (tab === 'i-pend') renderPending(); else if (tab === 'i-list') renderList(); else if (tab === 'i-stat') renderStats();\n  }\n  window.rejectIssue = function (id) {\n    var note = prompt('不處理（結案、不公開）。\\n要給提問的家代一句說明嗎？（只有他看得到，可以留空）', '謝謝提問，這個問題已在其他公告說明。');\n    if (note === null) return;\n    issueAct(id, 'reject', { note: note }, '已標記不處理');\n  };\n  window.delIssue = function (id) {\n    if (!confirm('確定刪除嗎？\\n刪除後家代那邊也看不到這則；想讓家代知道結果，請改用「不處理」。\\n刪除的議題會保存在「已刪除議題」，可以還原。')) return;\n    issueAct(id, 'delete', {}, '已刪除，可在「已刪除」還原');\n  };\n  window.pickMerge = function (id) {\n    var me = byId(id);\n    var cands = live().filter(function (x) { return x.id !== id && !x.mergedTo && x.status !== '待審核'; })\n      .map(function (x) { return { x: x, s: sim(titleOf(me) + me.question + me.summary, titleOf(x) + x.summary + x.question) + (x.main === me.main ? 0.05 : 0) }; })\n      .sort(function (a, b) { return b.s - a.s; }).slice(0, 30);\n    openSheet('併入哪一則議題？', '<p class=\"meta\">相似度高的排在前面。併入後這則提問不再單獨顯示，統計仍會算一次提問。</p><div class=\"pick\">' +\n      cands.map(function (c) { return '<button onclick=\"issueAct(\\'' + esc(id) + '\\',\\'merge\\',{into:\\'' + esc(c.x.id) + '\\'},\\'已併入\\');closeIssue()\">' + stPill(c.x.status) + esc(titleOf(c.x)) + ' <span class=\"meta\">' + esc(c.x.main) + '・相似 ' + Math.round(c.s * 100) + '%</span></button>'; }).join('') + '</div>');\n  };\n\n  // ---------- 編輯視窗 ----------\n  function openSheet(title, html) { $('isTitle').textContent = title; $('isBody').innerHTML = html; $('issueSheet').classList.remove('hide'); $('isBody').scrollTop = 0; }\n  window.closeIssue = function () { $('issueSheet').classList.add('hide'); cur = null; };\n  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('issueSheet').classList.contains('hide')) closeIssue(); });\n\n  window.openIssue = function (id, opt) {\n    opt = opt || {};\n    var x = id ? JSON.parse(JSON.stringify(byId(id))) : { id: '', main: CATS[0].name, sub: '', title: '', question: '', summary: '', status: '處理中', pub: false, replies: [], related: [], media: [], pinned: false, note: '', source: '幹部新增', asker: '', cls: '', date: todayYmd() };\n    if (opt.pub) { x.pub = true; if (x.status === '待審核') x.status = '處理中'; }\n    cur = x;\n    var catOpts = CATS.map(function (c) { return '<option' + (c.name === x.main ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('');\n    var fromRep = x.source === '家代提問';\n    openSheet(id ? '編輯議題' : '新增議題',\n      '<div class=\"grid2\"><div><label for=\"eMain\">主分類</label><select id=\"eMain\">' + catOpts + '</select></div><div><label for=\"eSub\">子分類</label><select id=\"eSub\"></select></div></div>' +\n      '<label for=\"eTitle\">標題 <small>前台顯示，簡短說明是什麼問題</small></label><input id=\"eTitle\" type=\"text\" value=\"' + esc(x.title) + '\">' +\n      '<label for=\"eQ\">提問原文 <small>' + (fromRep ? '家代送出的內容（不能修改，不會公開）' : '不會公開') + '</small></label><textarea id=\"eQ\" style=\"min-height:110px\"' + (fromRep ? ' readonly' : '') + '>' + esc(x.question) + '</textarea>' +\n      (fromRep ? '<p class=\"meta\">提問人：' + esc(x.cls) + ' ' + esc(x.asker) + '（不會公開）</p>' : '<div class=\"grid2\"><div><label for=\"eAsker\">提問人 <small>不公開，統計用</small></label><input id=\"eAsker\" type=\"text\" value=\"' + esc(x.asker) + '\"></div><div><label for=\"eCls\">班級</label><input id=\"eCls\" type=\"text\" value=\"' + esc(x.cls) + '\" placeholder=\"例如 102\"></div></div>') +\n      '<label for=\"eSum\">公開摘要 <small>前台顯示。請改寫成大家看得懂的一段話，不要放提問人姓名、班級</small></label><textarea id=\"eSum\" style=\"min-height:110px\">' + esc(x.summary) + '</textarea>' +\n      '<p class=\"row\" style=\"margin:6px 0 0\"><button class=\"btn ghost small\" onclick=\"fillSummary()\">用原文帶入（自動遮蔽姓名）</button></p>' +\n      '<label>回覆 <small>可以有多則：學校、家長會、營養師…</small></label><div id=\"eReplies\"></div><p class=\"row\" style=\"margin:6px 0 0\"><button class=\"btn ghost small\" onclick=\"addReply()\">＋ 新增回覆</button></p>' +\n      '<label>相關公告 <small>學校公告或家長會布達，前台會互相連結</small></label><div id=\"eRel\"></div>' +\n      '<input id=\"eRelQ\" type=\"search\" placeholder=\"搜尋公告標題，點選加入…\" style=\"margin-top:6px\"><div class=\"pick hide\" id=\"eRelPick\"></div>' +\n      '<label>附件與照片 <small>勾選「公開」才會出現在前台，公開前請確認沒有個資</small></label><div id=\"eMedia\"></div>' +\n      '<input id=\"eFiles\" type=\"file\" multiple accept=\"image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx\" style=\"margin-top:6px\">' +\n      '<div class=\"grid2\"><div><label for=\"eDate\">事件日期</label><input id=\"eDate\" type=\"date\" value=\"' + esc(x.date || '') + '\"></div><div><label for=\"eSt\">處理進度</label><select id=\"eSt\">' + ST.map(function (s) { return '<option' + (s === x.status ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div></div>' +\n      '<div class=\"row\" style=\"margin-top:12px\"><label class=\"chk\"><input id=\"ePub\" type=\"checkbox\"' + (x.pub ? ' checked' : '') + '> 公開到網站</label><label class=\"chk\"><input id=\"ePin\" type=\"checkbox\"' + (x.pinned ? ' checked' : '') + '> 置頂</label></div>' +\n      (fromRep || childrenOf(x.id).some(function (c) { return c.source === '家代提問'; }) ? '<label for=\"eNote\">給提問家代的說明 <small>只有提問的家代看得到</small></label><textarea id=\"eNote\" style=\"min-height:70px\">' + esc(x.note) + '</textarea>' : '') +\n      kidsHtml(x) +\n      '<div id=\"eMsg\"></div><p class=\"row\" style=\"position:sticky;bottom:0;background:var(--bg);padding:10px 0;margin:0\"><button class=\"btn primary\" onclick=\"saveIssue()\">儲存</button><button class=\"btn ghost\" onclick=\"closeIssue()\">不修改，關閉</button></p>');\n    $('eMain').onchange = fillSubs; fillSubs(); $('eSub').value = x.sub;\n    drawReplies(); drawRel(); drawMedia();\n    $('eRelQ').oninput = searchPosts; $('eRelQ').onfocus = searchPosts;\n    $('eFiles').onchange = function () { var fs = this.files; this.value = ''; uploadFiles(fs, 'apiUpload', [PIN], function (st, ph, m) { if (st === 'done') { m.pub = false; cur.media.push(m); drawMedia(); } }, 48); };\n  };\n  function kidsHtml(x) {\n    var kids = childrenOf(x.id);\n    return kids.length ? '<label>已併入的提問（' + kids.length + '）</label>' + kids.map(function (k) { return '<div class=\"qbox\"><span class=\"meta\">' + esc(fmt(k.created)) + '・' + esc(k.cls) + ' ' + esc(k.asker) + '</span>\\n' + esc(k.question) + '</div>'; }).join('') : '';\n  }\n  function fillSubs() { var c = CATS.filter(function (x) { return x.name === $('eMain').value; })[0]; $('eSub').innerHTML = '<option value=\"\">（未分）</option>' + c.subs.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join(''); }\n  window.fillSummary = function () { $('eSum').value = maskText($('eQ').value, (cur.asker ? [cur.asker] : [])).trim(); };\n  function drawReplies() {\n    $('eReplies').innerHTML = cur.replies.map(function (r, i) {\n      return '<div class=\"reply-row\"><div class=\"grid2\"><select onchange=\"cur_r(' + i + ',\\'by\\',this.value)\">' + CFG.replyBy.map(function (b) { return '<option' + (b === r.by ? ' selected' : '') + '>' + b + '</option>'; }).join('') + '</select><input type=\"date\" value=\"' + esc(r.at || '') + '\" onchange=\"cur_r(' + i + ',\\'at\\',this.value)\"></div>' +\n        '<textarea style=\"min-height:90px;margin-top:6px\" oninput=\"cur_r(' + i + ',\\'text\\',this.value)\">' + esc(r.text) + '</textarea>' +\n        '<div class=\"row\" style=\"margin-top:6px;align-items:center\"><label class=\"chk\" style=\"margin:0\"><input type=\"checkbox\"' + (r.pub !== false ? ' checked' : '') + ' onchange=\"cur_r(' + i + ',\\'pub\\',this.checked)\"> 公開</label><span class=\"meta\">' + esc(r.src || '') + '</span><button class=\"btn danger small\" onclick=\"issueRm(\\'replies\\',' + i + ')\">移除</button></div></div>';\n    }).join('') || '<p class=\"meta\">還沒有回覆（＝追蹤中）</p>';\n  }\n  window.drawRepliesG = drawReplies;\n  window.cur_r = function (i, k, v) { cur.replies[i][k] = v; };\n  window.cur_m = function (i, v) { cur.media[i].pub = v; };\n  window.issueRm = function (k, i) { cur[k].splice(i, 1); ({ replies: drawReplies, related: drawRel, media: drawMedia })[k](); };\n  window.addReply = function () { cur.replies.push({ by: '家長會', text: '', at: todayYmd(), src: '後台', pub: true }); drawReplies(); };\n  function drawRel() {\n    $('eRel').innerHTML = cur.related.map(function (r, i) { return '<div class=\"rel-row\"><span>' + esc(r.src ? '【' + r.src + '】' : '') + esc(r.title) + '</span><button class=\"btn danger small\" onclick=\"issueRm(\\'related\\',' + i + ')\">移除</button></div>'; }).join('') || '<p class=\"meta\">還沒有關聯公告</p>';\n  }\n  window.drawRelG = drawRel;\n  function searchPosts() {\n    var go = function () {\n      var q = $('eRelQ').value.trim().toLowerCase();\n      var l = posts.filter(function (p) { return !q || p.title.toLowerCase().indexOf(q) >= 0; }).slice(0, 30);\n      $('eRelPick').classList.remove('hide');\n      $('eRelPick').innerHTML = l.map(function (p, i) { return '<button data-i=\"' + posts.indexOf(p) + '\">【' + esc(p.src) + '】' + esc(p.title) + ' <span class=\"meta\">' + esc(p.date) + '</span></button>'; }).join('') || '<p class=\"meta\" style=\"padding:10px\">找不到</p>';\n      [].forEach.call($('eRelPick').querySelectorAll('button'), function (b) { b.onclick = function () { var p = posts[Number(b.getAttribute('data-i'))]; if (!cur.related.some(function (r) { return r.id === p.id; })) cur.related.push({ id: p.id, title: p.title, src: p.src, url: p.url }); drawRel(); $('eRelPick').classList.add('hide'); $('eRelQ').value = ''; }; });\n    };\n    if (posts) return go();\n    run('apiPosts', [PIN], function (l) { posts = l; go(); });\n  }\n  function drawMedia() {\n    $('eMedia').innerHTML = cur.media.map(function (m, i) {\n      return '<div class=\"rel-row\"><span style=\"display:flex;gap:8px;align-items:center\">' + thumbHtml(m, i, false).replace('class=\"th\"', 'class=\"th\" style=\"width:56px;height:56px\"') + esc(m.name || (m.type === 'image' ? '照片' : '檔案')) + '</span>' +\n        '<span class=\"row\" style=\"flex-wrap:nowrap\"><label class=\"chk\" style=\"margin:0\"><input type=\"checkbox\"' + (m.pub ? ' checked' : '') + ' onchange=\"cur_m(' + i + ',this.checked)\"> 公開</label><button class=\"btn danger small\" onclick=\"issueRm(\\'media\\',' + i + ')\">移除</button></span></div>';\n    }).join('') || '<p class=\"meta\">沒有附件</p>';\n  }\n  window.drawMediaG = drawMedia;\n  window.saveIssue = function () {\n    var d = {\n      id: cur.id, main: $('eMain').value, sub: $('eSub').value, title: $('eTitle').value, question: $('eQ').value, summary: $('eSum').value,\n      status: $('eSt').value, pub: $('ePub').checked, pinned: $('ePin').checked, date: $('eDate').value, replies: cur.replies, related: cur.related, media: cur.media,\n      note: $('eNote') ? $('eNote').value : cur.note, source: cur.source,\n    };\n    if ($('eAsker')) { d.asker = $('eAsker').value; d.cls = $('eCls').value; }\n    if (d.pub && cur.media.some(function (m) { return m.pub; }) && !confirm('有附件設為公開。確認照片和檔案裡沒有學生正臉、姓名等個資？')) return;\n    msg('eMsg', '儲存中…');\n    run('apiIssueSave', [PIN, d, WHO], function (r) {\n      toast(d.pub ? '已儲存並公開' + (r.instant ? '，網站約 1～2 分鐘後更新' : '') : '已儲存');\n      closeIssue(); loadIssues(refreshCurrent);\n    }, function (e) { msg('eMsg', esc(e), false); });\n  };\n\n  // ---------- 匯出 ----------\n  window.exportIssues = function () {\n    var head = ['ID', '建立時間', '來源', '提問人', '班級', '主分類', '子分類', '標題', '提問原文', '公開摘要', '進度', '公開', '回覆', '相關公告', '合併至', '最後修改', '修改者'];\n    var rows = live().map(function (x) { return [x.id, fmt(x.created), x.source, x.asker, x.cls, x.main, x.sub, x.title, x.question, x.summary, x.status, x.pub ? '是' : '否', (x.replies || []).map(function (r) { return r.by + '：' + r.text; }).join(' / '), (x.related || []).map(function (r) { return r.title; }).join(' / '), x.mergedTo, fmt(x.modified), x.modifiedBy]; });\n    downloadCsv('家長提問議題_' + todayYmd() + '.csv', [head].concat(rows));\n  };\n\n  // ---------- 統計 ----------\n  var period = 'sem';\n  function inPeriod(x) {\n    var d = ymd(x.created), t = todayYmd();\n    if (period === 'sem') return d >= CFG.semester;\n    if (period === '30') return d >= ymd(Date.now() - 30 * 86400000);\n    if (period === '90') return d >= ymd(Date.now() - 90 * 86400000);\n    if (period === 'custom') return (!$('sFrom').value || d >= $('sFrom').value) && (!$('sTo').value || d <= $('sTo').value);\n    return true;\n  }\n  function bars(title, map, total, color) {\n    var keys = Object.keys(map).sort(function (a, b) { return map[b] - map[a]; });\n    if (!keys.length) return '';\n    var max = Math.max.apply(null, keys.map(function (k) { return map[k]; }));\n    return '<div class=\"card\"><h2 class=\"h\">' + esc(title) + '</h2><div class=\"bars\">' + keys.map(function (k) {\n      return '<div class=\"bar\"><span>' + esc(k) + '</span><span class=\"track\"><span class=\"fill\" style=\"width:' + Math.round(map[k] / max * 100) + '%;background:' + (typeof color === 'function' ? color(k) : (color || 'var(--brand)')) + '\"></span></span><span>' + map[k] + (total ? ' <small class=\"meta\">' + Math.round(map[k] / total * 100) + '%</small>' : '') + '</span></div>';\n    }).join('') + '</div></div>';\n  }\n  function count(list, fn) { var m = {}; list.forEach(function (x) { var k = fn(x); if (k === '' || k == null) return; m[k] = (m[k] || 0) + 1; }); return m; }\n  function renderStats() {\n    $('sPeriod').innerHTML = [['sem', '本學期'], ['30', '近 30 天'], ['90', '近 3 個月'], ['all', '全部'], ['custom', '自訂']].map(function (p) { return '<button class=\"chipb' + (period === p[0] ? ' on' : '') + '\" data-p=\"' + p[0] + '\">' + p[1] + '</button>'; }).join('');\n    [].forEach.call($('sPeriod').querySelectorAll('button'), function (b) { b.onclick = function () { period = b.getAttribute('data-p'); renderStats(); }; });\n    $('sCustom').classList.toggle('hide', period !== 'custom');\n    $('sFrom').onchange = $('sTo').onchange = renderStats;\n    var asks = live().filter(inPeriod), topics = asks.filter(function (x) { return !x.mergedTo; });\n    var askers = {}; asks.forEach(function (x) { if (x.asker) { var k = x.asker; askers[k] = askers[k] || { name: x.asker, cls: x.cls, n: 0, last: '' }; askers[k].n++; if (x.created > askers[k].last) askers[k].last = x.created; } });\n    var answered = topics.filter(function (x) { return (x.replies || []).length || x.status === '已回覆' || x.status === '結案'; });\n    var withFirst = topics.filter(function (x) { return x.firstReply && x.created; });\n    var avg = withFirst.length ? (withFirst.reduce(function (s, x) { return s + (new Date(x.firstReply) - new Date(x.created)) / 86400000; }, 0) / withFirst.length) : null;\n    var kpi = function (n, l) { return '<div class=\"kpi\"><b>' + n + '</b><span>' + l + '</span></div>'; };\n    var rel = {}; topics.forEach(function (x) { (x.related || []).forEach(function (r) { rel[r.title] = (rel[r.title] || 0) + 1 + childrenOf(x.id).length; }); });\n    var people = Object.keys(askers).map(function (k) { return askers[k]; }).sort(function (a, b) { return b.n - a.n; });\n    var topCat = Object.keys(count(asks, function (x) { return x.main; })).sort(function (a, b) { return count(asks, function (x) { return x.main; })[b] - count(asks, function (x) { return x.main; })[a]; })[0];\n    $('statBody').innerHTML =\n      '<div class=\"kpis\">' + kpi(asks.length, '提問數（人次）') + kpi(topics.length, '議題數（合併後）') + kpi(people.length, '提問人數') +\n      kpi(topics.length ? Math.round(answered.length / topics.length * 100) + '%' : '–', '已回覆比例') + kpi(avg == null ? '–' : avg < 1 ? (avg * 24).toFixed(1) + ' 小時' : avg.toFixed(1) + ' 天', '平均首次回覆') +\n      kpi(asks.filter(function (x) { return x.status === '待審核'; }).length, '待審核') + kpi(topics.filter(function (x) { return x.pub; }).length, '已公開議題') + '</div>' +\n      bars('主分類（提問人次）', count(asks, function (x) { return x.main; }), asks.length, catColor) +\n      (topCat ? bars('「' + topCat + '」的子分類', count(asks.filter(function (x) { return x.main === topCat; }), function (x) { return x.sub || '（未分）'; }), 0, catColor(topCat)) : '') +\n      bars('處理進度（議題）', count(topics, function (x) { return x.status; }), topics.length, '#1F4E8C') +\n      bars('提問年級', count(asks, function (x) { return x.grade ? x.grade + ' 年級' : ''; }), 0, '#9A2659') +\n      bars('來源', count(asks, function (x) { return x.source; }), asks.length, '#553C9A') +\n      bars('月份（提問人次）', count(asks, function (x) { return ymd(x.created).slice(0, 7); }), 0, '#E8833A') +\n      bars('最常被問到的公告', rel, 0, '#17663F') +\n      '<div class=\"card\"><div class=\"row\" style=\"justify-content:space-between;align-items:center\"><h2 class=\"h\" style=\"margin:0\">提問者（不公開）</h2><button class=\"btn ghost small\" onclick=\"exportAskers()\">匯出 CSV</button></div>' +\n      '<div class=\"tblwrap\"><table class=\"tbl\"><thead><tr><th>班級</th><th>姓名</th><th>提問數</th><th>最近一次</th></tr></thead><tbody>' +\n      people.slice(0, 100).map(function (p) { return '<tr><td>' + esc(p.cls) + '</td><td>' + esc(p.name) + '</td><td>' + p.n + '</td><td>' + esc(fmt(p.last)) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';\n    window._askers = people;\n  }\n  window.exportAskers = function () { downloadCsv('提問者統計_' + todayYmd() + '.csv', [['班級', '姓名', '提問數', '最近一次']].concat((window._askers || []).map(function (p) { return [p.cls, p.name, p.n, fmt(p.last)]; }))); };\n\n  // ---------- LINE 匯入提問 ----------\n  var qc = [];\n  var Q_RE = /請問|想問|想請教|請教|是否|能否|可否|可以.{0,8}嗎|會不會|有沒有|為什麼|為何|怎麼|如何|建議|反映|反應|疑問|擔心|[？?]/;\n  var CAT_KW = [\n    ['午餐與食安', '廠商與合約', /廠商|合約|換廠|招標|新北食品|罰|違約|契約/], ['午餐與食安', '食安與衛生', /衛生|蟲|異物|頭髮|食安|中毒|快篩|稽查|病媒|腹瀉|嘔吐|拉肚子/],\n    ['午餐與食安', '溫度與供餐', /溫度|保溫|冷掉|涼|送餐|晚到|供餐時間/], ['午餐與食安', '特殊飲食／過敏', /過敏|素食|特殊飲食/], ['午餐與食安', '菜色與份量', /菜色|份量|吃不飽|不夠吃|口味|剩食|菜單/],\n    ['午餐與食安', '', /午餐|營養|餐盒|便當|餐點|食物|食品|吃/],\n    ['家長會事務', '捐款與募款', /捐款|募款|收據|匯款|贊助/], ['家長會事務', '會務與經費', /經費|會費|預算|帳|團購|預購/], ['家長會事務', '家代與會議', /家代|委員|會議|選舉|開會/],\n    ['活動與志工', '志工', /志工/], ['活動與志工', '講座與親職', /講座|親職|讀書會/], ['活動與志工', '校外教學與營隊', /校外教學|營隊|戶外|畢旅/], ['活動與志工', '校慶與節慶', /校慶|運動會|體表|聖誕|園遊會|表演|典禮|畢業|活動/],\n    ['課程與課後', '課後照顧與社團', /課後|社團|課照|安親|才藝/], ['課程與課後', '幼兒園', /幼兒園|附幼|幼稚園/], ['課程與課後', '課程與評量', /課程|作業|考試|評量|上課|英語|游泳/],\n    ['校園安全與設施', '上下學與交通', /接送|放學|上學|交通|導護|停車|校門|路隊/], ['校園安全與設施', '安全與防災', /安全|防災|空襲|地震|避難|霸凌|受傷/], ['校園安全與設施', '設施與環境', /廁所|冷氣|設施|環境|教室|操場|維修|飲水機|電梯|施工/],\n    ['健康衛生', '傳染病與防疫', /流感|腸病毒|疫苗|傳染|確診|口罩/], ['健康衛生', '身體健康與保健', /健康|視力|身高|體重|牙齒/],\n  ];\n  function guessCat(t) { for (var i = 0; i < CAT_KW.length; i++) if (CAT_KW[i][2].test(t)) return { main: CAT_KW[i][0], sub: CAT_KW[i][1] }; return { main: '其他', sub: '' }; }\n  function bigrams(s) { s = String(s).replace(/[^\\u4e00-\\u9fffA-Za-z0-9]/g, ''); var o = {}; for (var i = 0; i < s.length - 1; i++) o[s.slice(i, i + 2)] = 1; return o; }\n  function sim(a, b) { var A = bigrams(a), B = bigrams(b), n = 0, ka = Object.keys(A), kb = Object.keys(B); ka.forEach(function (k) { if (B[k]) n++; }); return ka.length && kb.length ? n / Math.min(ka.length, kb.length) * (2 * n / (ka.length + kb.length) + 0.5) / 1.5 : 0; }\n  window.issueSim = sim;\n  function nameParts(who) {\n    var core = String(who).replace(/[\\d\\/_\\-（）()【】\\[\\]\\s]+/g, ' ').replace(/(家代|家長|會長|副會|公關|委員|媽媽|爸爸|媽咪|班|年)/g, ' ');\n    var out = [];\n    core.split(/\\s+/).forEach(function (w) { if (/^[\\u4e00-\\u9fff]{2,4}$/.test(w)) { out.push(w); if (w.length >= 3) out.push(w.slice(-2)); } });\n    return out;\n  }\n  function maskText(t, names) {\n    var s = String(t || '');\n    (names || []).forEach(function (n) { nameParts(n).forEach(function (p) { if (p.length >= 2) s = s.split(p).join('○○'); }); });\n    return s.replace(/@\\S+\\s?/g, '').replace(/\\((emoji|hands together|smile|bow|moon grin|ok|emotional)\\)/gi, '')\n      .replace(/[\\u4e00-\\u9fff]{1,3}(營養師)/g, '營養師').replace(/[\\u4e00-\\u9fff○]{1,3}(媽媽|爸爸|媽咪|把拔)/g, '家長')\n      .replace(/[\\u4e00-\\u9fff]{1,2}(老師)(?=[，,。\\s！!？?]|$)/g, '老師').replace(/^○○?[，,、\\s]*(早安|午安|晚安|您好|你好)?[，,、!！~～\\s]*/, '').trim();\n  }\n  window.maskText = maskText;\n  function clsOf(who) { var m = String(who).match(/^\\s*([1-6]\\d{2})/); return m ? m[1] : ''; }\n  function shortTitle(t) {\n    var s = t, prev;\n    do { prev = s; s = s.replace(/^((大家|各位|老師們|家代們)?(早安|午安|晚安|您好|你好)|(大家|各位)好)[!！~～，,、。\\s]*/, '').replace(/^(不好意思|打擾了|想請問一下|想請問|請問一下|請問|想問一下|想問|再請教|請教一下|請教)[，,、\\s]*/, ''); } while (s !== prev);\n    s = (s.split(/[。！？!?\\n]/)[0] || s).trim();\n    return s.length > 32 ? s.slice(0, 30) + '…' : s;\n  }\n\n  window.analyzeQuestions = function () {\n    var file = $('qFile').files[0];\n    if (!file) { toast('請先選擇 LINE 匯出的 .txt 檔'); return; }\n    var from = $('qFrom').value ? new Date($('qFrom').value + 'T00:00:00+08:00').getTime() : 0;\n    var off = new RegExp($('qWho').value.trim() || CFG.officer);\n    $('qList').innerHTML = '<p class=\"meta\">分析中…</p>';\n    var rd = new FileReader();\n    rd.onload = function () {\n      var all = window.parseLineChat(rd.result);\n      var names = {}; all.forEach(function (m) { names[m.who] = 1; }); names = Object.keys(names);\n      var msgs = all.filter(function (m) { return m.ts >= from; });\n      var groups = [];\n      msgs.forEach(function (m, i) {\n        if (off.test(m.who) || /^\\[(照片|影片|檔案|貼圖|語音訊息|相簿|記事本)\\]/.test(m.text)) return;\n        var t = m.text.trim();\n        if (t.length < 10 || !Q_RE.test(t) || /^(謝謝|感謝|收到|好的|了解|OK|ok)/.test(t)) return;\n        var last = groups[groups.length - 1];\n        if (last && last.who === m.who && m.ts - last.tsEnd < 10 * 60000) { last.text += '\\n' + t; last.tsEnd = m.ts; return; }\n        groups.push({ who: m.who, ts: m.ts, tsEnd: m.ts, text: t, idx: i });\n      });\n      var live0 = live();\n      qc = groups.map(function (g) {\n        var q = maskText(g.text, names);\n        // 找回覆：之後 72 小時內幹部的訊息，內容最相關的那則\n        var best = null, bs = 0;\n        msgs.forEach(function (m) {\n          if (!off.test(m.who) || m.ts < g.ts || m.ts - g.ts > 72 * 3600000 || m.text.length < 15) return;\n          var dt = m.ts - g.ts, near = dt < 3 * 3600000 ? 0.12 * (1 - dt / (3 * 3600000)) : 0;\n          var s = sim(g.text, m.text) + near + (/回覆|經詢問|學校表示|營養師表示|已轉達|轉達|說明如下|答覆|謝謝反映|謝謝提問/.test(m.text) ? 0.08 : 0) - dt / (72 * 3600000) * 0.05;\n          if (s > bs) { bs = s; best = m; }\n        });\n        var reply = best && bs >= 0.12 ? maskText(best.text, names) : '';\n        var cat = guessCat(g.text);\n        var key = 'line:' + g.ts + ':' + g.text.length;\n        var dup = live0.some(function (x) { return x.key === key; });\n        var similar = live0.filter(function (x) { return !x.mergedTo; }).map(function (x) { return { x: x, s: sim(q, titleOf(x) + x.summary + x.question) }; }).sort(function (a, b) { return b.s - a.s; })[0];\n        return { key: key, ts: g.ts, asker: g.who, cls: clsOf(g.who), question: q, raw: g.text, title: shortTitle(q), summary: q.replace(/\\s+/g, ' ').slice(0, 200), main: cat.main, sub: cat.sub,\n          reply: reply, replyRaw: best && bs >= 0.12 ? best.text : '', replyTs: best ? best.ts : 0, replyBy: /營養師/.test(reply) ? '營養師' : /學校|學務|校方|教務|總務/.test(reply) ? '學校' : '家長會',\n          dup: dup, similar: similar && similar.s >= 0.3 ? similar : null, on: !dup, mergeInto: '' };\n      }).reverse();\n      drawQ(msgs.length);\n    };\n    rd.readAsText(file, 'utf-8');\n  };\n  function drawQ(n) {\n    if (!qc.length) { $('qList').innerHTML = '<div class=\"msg ok\">看過 ' + n + ' 則訊息，沒有找到提問。</div>'; $('qBar').classList.add('hide'); return; }\n    var catOpts = function (sel) { return CATS.map(function (c) { return '<option' + (c.name === sel ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join(''); };\n    $('qList').innerHTML = '<p class=\"meta\">看過 ' + n + ' 則訊息，找到 ' + qc.length + ' 則可能的提問（名字已遮蔽）。請檢查標題、分類、回覆後匯入；相似的可以選擇併入既有議題。</p>' + qc.map(function (c, i) {\n      return '<div class=\"card cand' + (c.dup ? ' dup' : '') + '\"><label class=\"cand-row\"><input type=\"checkbox\" data-q=\"' + i + '\"' + (c.dup ? ' disabled' : c.on ? ' checked' : '') + '><span><span class=\"meta\">' + esc(fmt(c.ts)) + '・' + esc(c.cls || '') + ' 家代' + (c.dup ? '・已匯入過' : '') + '</span></span></label>' +\n        '<div class=\"grid2\" style=\"margin-top:6px\"><select data-k=\"main\" data-q=\"' + i + '\">' + catOpts(c.main) + '</select><input type=\"text\" data-k=\"title\" data-q=\"' + i + '\" value=\"' + esc(c.title) + '\" aria-label=\"標題\"></div>' +\n        '<div class=\"qbox\">' + esc(c.question) + '</div>' +\n        (c.reply ? '<label style=\"margin-top:8px\">可能的回覆 <small>不對可以清空</small></label><textarea data-k=\"reply\" data-q=\"' + i + '\" style=\"min-height:80px\">' + esc(c.reply) + '</textarea>' : '<p class=\"meta\">沒有找到回覆（匯入後為「處理中」）</p>') +\n        (c.similar ? '<label class=\"chk\" style=\"margin-top:8px\"><input type=\"checkbox\" data-k=\"merge\" data-q=\"' + i + '\"> 併入相似議題：' + esc(titleOf(c.similar.x)) + '（' + Math.round(c.similar.s * 100) + '%）</label>' : '') + '</div>';\n    }).join('');\n    [].forEach.call($('qList').querySelectorAll('[data-q]'), function (el) {\n      var c = qc[Number(el.getAttribute('data-q'))], k = el.getAttribute('data-k');\n      var upd = function () { if (!k) c.on = el.checked; else if (k === 'merge') c.mergeInto = el.checked ? c.similar.x.id : ''; else c[k] = el.value; countQ(); };\n      el.onchange = upd; el.oninput = upd;\n    });\n    $('qBar').classList.remove('hide'); countQ();\n  }\n  function countQ() { $('qGo').textContent = '匯入勾選的 ' + qc.filter(function (c) { return c.on && !c.dup; }).length + ' 則'; }\n  window.importQuestions = function () {\n    var sel = qc.filter(function (c) { return c.on && !c.dup; });\n    if (!sel.length) { toast('還沒有勾選'); return; }\n    $('qGo').disabled = true;\n    run('apiIssueImport', [PIN, sel.map(function (c) {\n      var cat = guessCat(c.question + c.title); if (cat.main !== c.main) cat = { main: c.main, sub: '' };\n      return { key: c.key, ts: c.ts, asker: c.asker, cls: c.cls, title: c.title, question: c.question, summary: c.summary, main: cat.main, sub: cat.sub,\n        replies: c.reply ? [{ by: c.replyBy, text: c.reply, at: ymd(c.replyTs) }] : [], replyTs: c.replyTs, mergeInto: c.mergeInto };\n    }), WHO], function (r) {\n      $('qGo').disabled = false;\n      sel.forEach(function (c) { c.dup = true; c.on = false; });\n      drawQ(0);\n      msg('qMsg', '已匯入 ' + r.added + ' 則新議題' + (r.merged ? '、' + r.merged + ' 則併入既有議題' : '') + (r.skipped ? '（' + r.skipped + ' 則之前匯入過）' : '') + '。都還沒公開，請到「議題」整理後公開。');\n      loadIssues();\n    }, function (e) { $('qGo').disabled = false; toast(e, true); });\n  };\n})();\n\nfunction downloadCsv(name, rows) {\n  var csv = '\\ufeff' + rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[\",\\n]/.test(c) ? '\"' + c.replace(/\"/g, '\"\"') + '\"' : c; }).join(','); }).join('\\n');\n  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();\n}\n",
  "settings.js": "// 設定：家代名冊與個人提問連結（QR Code）、網站相關連結、其他\n(function () {\n  var R = [], EXEC = '', LINKS = [];\n  window.settingsInit = function () {\n    onTab['s-roster'] = loadRoster;\n    onTab['s-links'] = loadLinks;\n    $('rq').oninput = drawRoster;\n  };\n  function linkOf(r) { return EXEC + '?t=' + r.token; }\n  function invite(r) {\n    return '【東門資訊站・家代提問】\\n' + r.cls + ' ' + r.name + ' 家代您好：\\n這是您專屬的提問連結，有學校或家長會的問題可以從這裡提問，也能查看處理進度與回覆。\\n' + linkOf(r) + '\\n（這個連結等同您的身分，請不要轉傳給別人）';\n  }\n  function loadRoster() {\n    $('rosterList').innerHTML = '<p class=\"meta\">讀取中…</p>';\n    Promise.all([call('apiRoster', PIN), EXEC ? Promise.resolve(EXEC) : call('apiExecUrl', PIN)]).then(function (a) { R = a[0]; EXEC = a[1]; drawRoster(); }).catch(function (e) { toast(e, true); });\n  }\n  function drawRoster() {\n    var q = ($('rq').value || '').trim();\n    if (!R.length) { var dt = document.querySelector('#s-roster details'); if (dt) dt.open = true; }\n    var l = R.filter(function (r) { return !q || (r.cls + ' ' + r.name).indexOf(q) >= 0; });\n    $('rCount').textContent = '共 ' + R.length + ' 位（啟用 ' + R.filter(function (r) { return r.on; }).length + ' 位）' + (q ? '，符合 ' + l.length + ' 位' : '');\n    $('rosterList').innerHTML = l.length ? '<div class=\"card\" style=\"padding:8px 12px\"><div class=\"tblwrap\"><table class=\"tbl\"><thead><tr><th><input type=\"checkbox\" id=\"rAll\" aria-label=\"全選\"></th><th>班級</th><th>姓名</th><th>提問</th><th>最近使用</th><th></th></tr></thead><tbody>' +\n      l.map(function (r) {\n        var n = esc(r.name);\n        return '<tr' + (r.on ? '' : ' style=\"opacity:.5\"') + '><td><input type=\"checkbox\" class=\"rsel\" value=\"' + n + '\" aria-label=\"選取 ' + n + '\"></td><td>' + esc(r.cls) + '</td><td>' + n + (r.on ? '' : '（停用）') + '</td><td>' + r.asks + '</td><td>' + esc(fmt(r.lastUsed)) + '</td>' +\n          '<td style=\"white-space:nowrap\"><button class=\"btn ghost small\" onclick=\"rosterQr(\\'' + n + '\\')\">連結／QR</button> <button class=\"btn ghost small\" onclick=\"rosterMore(\\'' + n + '\\')\">更多</button></td></tr>';\n      }).join('') + '</tbody></table></div></div>' : '<div class=\"card\"><p class=\"meta\" style=\"margin:0\">還沒有家代。請先在上方「匯入或新增家代」貼上名冊。</p></div>';\n    if ($('rAll')) $('rAll').onchange = function () { var v = this.checked; [].forEach.call(document.querySelectorAll('.rsel'), function (c) { c.checked = v; }); };\n  }\n  function selected() { var names = [].map.call(document.querySelectorAll('.rsel:checked'), function (c) { return c.value; }); return R.filter(function (r) { return names.indexOf(r.name) >= 0 && r.on; }); }\n\n  window.importRoster = function () {\n    var lines = $('rosterText').value.split(/\\n+/).map(function (l) {\n      var m = l.trim().match(/^([1-6]\\d{2})\\s*[,，\\t ]\\s*(.+)$/) || l.trim().match(/^(.+?)\\s*[,，\\t ]\\s*([1-6]\\d{2})$/);\n      if (!m) return null;\n      return /^[1-6]\\d{2}$/.test(m[1]) ? { cls: m[1], name: m[2].trim() } : { cls: m[2], name: m[1].trim() };\n    }).filter(Boolean);\n    if (!lines.length) { toast('格式看不懂，請一行一位：班級 姓名（例如 102 王小明）', true); return; }\n    var mode = $('rosterMode').value;\n    if (mode === 'replace' && !confirm('名冊會以這 ' + lines.length + ' 位為準，沒列到的家代會被停用（連結失效）。確定嗎？')) return;\n    run('apiRosterImport', [PIN, lines, mode, WHO], function (r) { toast('新增 ' + r.added + ' 位、更新 ' + r.updated + ' 位' + (r.off ? '、停用 ' + r.off + ' 位' : '')); $('rosterText').value = ''; loadRoster(); });\n  };\n  window.resetAll = function () {\n    if (!confirm('全部家代都換新連結？\\n舊的 QR Code 與連結會全部失效，需要重新發給每一位家代。')) return;\n    run('apiRosterAction', [PIN, '', 'resetAll', WHO, {}], function () { toast('已全部換新，請重新發送連結'); loadRoster(); });\n  };\n  window.rosterMore = function (name) {\n    var r = R.filter(function (x) { return x.name === name; })[0];\n    var act = function (a, label, cls) { return '<button class=\"btn ' + (cls || 'ghost') + '\" data-a=\"' + a + '\">' + label + '</button>'; };\n    $('qrTitle').textContent = r.cls + ' ' + r.name;\n    $('qrBody').innerHTML = '<p class=\"meta\">提問 ' + r.asks + ' 則・最近使用 ' + esc(fmt(r.lastUsed) || '還沒用過') + '</p>' +\n      '<div class=\"grid2\"><div><label for=\"rnCls\">班級</label><input id=\"rnCls\" type=\"text\" value=\"' + esc(r.cls) + '\"></div><div><label for=\"rnName\">姓名</label><input id=\"rnName\" type=\"text\" value=\"' + esc(r.name) + '\"></div></div>' +\n      '<div class=\"acts\">' + act('rename', '儲存修改', 'primary') + act('reset', '換新連結（舊 QR 失效）') + act(r.on ? 'off' : 'on', r.on ? '停用' : '啟用') + act('delete', '刪除', 'danger') + '</div>';\n    $('qrSheetBox').classList.remove('hide');\n    [].forEach.call($('qrBody').querySelectorAll('[data-a]'), function (b) {\n      b.onclick = function () {\n        var a = b.getAttribute('data-a');\n        if (a === 'reset' && !confirm('換新連結後，' + name + ' 手上的舊 QR 會失效，要重新發給他。確定嗎？')) return;\n        if (a === 'delete' && !confirm('刪除 ' + name + '？他的提問紀錄會保留。')) return;\n        run('apiRosterAction', [PIN, name, a, WHO, { name: $('rnName').value, cls: $('rnCls').value }], function () {\n          toast({ rename: '已修改', reset: '已換新連結', on: '已啟用', off: '已停用', delete: '已刪除' }[a]);\n          $('qrSheetBox').classList.add('hide'); loadRoster();\n          if (a === 'reset') setTimeout(function () { rosterQr(name); }, 1200);\n        });\n      };\n    });\n  };\n\n  // ---------- QR 圖卡 ----------\n  function qrCard(r) {\n    var W = 560, c = document.createElement('canvas'), x = c.getContext('2d'), q = QR.make(linkOf(r)), px = Math.floor(400 / (q.size + 8)), qs = (q.size + 8) * px, H = 130 + qs + 150;\n    var F = '\"Noto Sans TC\",\"PingFang TC\",\"Microsoft JhengHei\",sans-serif';\n    c.width = W; c.height = H;\n    x.fillStyle = '#FBF6EE'; x.fillRect(0, 0, W, H);\n    x.fillStyle = '#136F63'; x.fillRect(0, 0, W, 10);\n    x.textAlign = 'center'; x.fillStyle = '#2B2622'; x.font = '700 34px ' + F; x.fillText('東門資訊站・家代提問', W / 2, 62);\n    x.fillStyle = '#6E655C'; x.font = '400 20px ' + F; x.fillText('掃描 QR Code 提問、查看回覆', W / 2, 98);\n    QR.draw(x, q, (W - qs) / 2, 116, px);\n    x.fillStyle = '#2B2622'; x.font = '700 32px ' + F; x.fillText(r.cls + '　' + r.name, W / 2, 116 + qs + 52);\n    x.fillStyle = '#B4500C'; x.font = '400 18px ' + F; x.fillText('這是您專屬的連結，請勿轉傳', W / 2, 116 + qs + 92);\n    return c;\n  }\n  window.rosterQr = function (name) {\n    var r = R.filter(function (x) { return x.name === name; })[0];\n    var c = qrCard(r), url = c.toDataURL('image/png');\n    $('qrTitle').textContent = r.cls + ' ' + r.name + ' 的提問連結';\n    $('qrBody').innerHTML = '<div style=\"text-align:center\"><img src=\"' + url + '\" alt=\"' + esc(r.cls + ' ' + r.name) + ' 的 QR Code\" style=\"max-width:280px;width:100%;border-radius:14px;border:1px solid var(--line)\"></div>' +\n      '<label for=\"qrLink\">連結</label><input id=\"qrLink\" type=\"text\" readonly value=\"' + esc(linkOf(r)) + '\">' +\n      '<div class=\"acts\"><button class=\"btn primary\" id=\"cpInv\">複製邀請訊息</button><button class=\"btn ghost\" id=\"cpLink\">複製連結</button><a class=\"btn ghost\" style=\"display:inline-flex;align-items:center;text-decoration:none\" href=\"' + url + '\" download=\"' + esc(r.cls + r.name) + '_提問QR.png\">下載圖卡</a></div>' +\n      '<p class=\"meta\">手機可以長按圖片儲存，再用 LINE 私訊給家代。</p>';\n    $('qrSheetBox').classList.remove('hide');\n    $('cpInv').onclick = function () { copy(invite(r), '已複製邀請訊息，可以貼到 LINE 私訊'); };\n    $('cpLink').onclick = function () { copy(linkOf(r), '已複製連結'); };\n  };\n  window.qrSheet = function () {\n    var rs = selected();\n    if (!rs.length) { toast('請先勾選家代'); return; }\n    $('qrTitle').textContent = '選取的 ' + rs.length + ' 位家代';\n    $('qrBody').innerHTML = '<p class=\"meta\">每張圖卡可以長按儲存或下載。</p><div>' + rs.map(function (r) { var u = qrCard(r).toDataURL('image/png'); return '<a class=\"qr-card\" href=\"' + u + '\" download=\"' + esc(r.cls + r.name) + '_提問QR.png\"><img src=\"' + u + '\" alt=\"' + esc(r.cls + ' ' + r.name) + '\"><div class=\"meta\">' + esc(r.cls + ' ' + r.name) + '</div></a>'; }).join('') + '</div>';\n    $('qrSheetBox').classList.remove('hide');\n  };\n  window.copyInvites = function () {\n    var rs = selected();\n    if (!rs.length) { toast('請先勾選家代'); return; }\n    copy(rs.map(invite).join('\\n\\n———\\n\\n'), '已複製 ' + rs.length + ' 位的邀請訊息');\n  };\n  function copy(t, ok) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(ok); }, function () { prompt('請複製：', t); }); }\n\n  // ---------- 網站連結 ----------\n  function loadLinks() { run('apiLinks', [PIN], function (l) { LINKS = l; drawLinks(); }); }\n  function drawLinks() {\n    $('linksList').innerHTML = LINKS.map(function (l, i) {\n      return '<div class=\"card\"><div class=\"grid2\"><div><label>名稱</label><input type=\"text\" data-i=\"' + i + '\" data-k=\"name\" value=\"' + esc(l.name) + '\"></div><div><label>網址</label><input type=\"text\" data-i=\"' + i + '\" data-k=\"url\" value=\"' + esc(l.url) + '\" placeholder=\"https://\"></div></div>' +\n        '<label>說明</label><input type=\"text\" data-i=\"' + i + '\" data-k=\"note\" value=\"' + esc(l.note) + '\">' +\n        '<div class=\"row\" style=\"margin-top:10px;align-items:center\"><label class=\"chk\" style=\"margin:0\"><input type=\"checkbox\" data-i=\"' + i + '\" data-k=\"on\"' + (l.on ? ' checked' : '') + '> 顯示在網站</label>' +\n        '<button class=\"btn ghost small\" onclick=\"moveLink(' + i + ',-1)\" aria-label=\"往上\">↑</button><button class=\"btn ghost small\" onclick=\"moveLink(' + i + ',1)\" aria-label=\"往下\">↓</button><button class=\"btn danger small\" onclick=\"rmLink(' + i + ')\">刪除</button></div></div>';\n    }).join('');\n    [].forEach.call($('linksList').querySelectorAll('[data-k]'), function (el) {\n      el.oninput = el.onchange = function () { var l = LINKS[Number(el.getAttribute('data-i'))], k = el.getAttribute('data-k'); l[k] = k === 'on' ? el.checked : el.value; };\n    });\n  }\n  window.addLink = function () { LINKS.push({ name: '', url: '', note: '', on: true }); drawLinks(); };\n  window.rmLink = function (i) { LINKS.splice(i, 1); drawLinks(); };\n  window.moveLink = function (i, d) { var j = i + d; if (j < 0 || j >= LINKS.length) return; var t = LINKS[i]; LINKS[i] = LINKS[j]; LINKS[j] = t; drawLinks(); };\n  window.saveLinks = function () { run('apiLinksSave', [PIN, LINKS, WHO], function (r) { toast('已儲存' + (r.instant ? '，網站約 1～2 分鐘後更新' : '，網站下一個整點更新')); loadLinks(); }); };\n\n  // ---------- 其他 ----------\n  window.lunchImport = function () {\n    msg('lunchMsg', '讀取試菜網中…');\n    run('apiLunchImport', [PIN, WHO], function (r) { msg('lunchMsg', '搬移完成：新增 ' + r.added + ' 則' + (r.skipped ? '，' + r.skipped + ' 則之前搬過' : '') + '。可到「家長提問 → 議題」檢查。'); }, function (e) { msg('lunchMsg', esc(e), false); });\n  };\n})();\n",
  "ask.js": "// 家代提問頁（中台）：用個人連結進來，提問、看自己提問的進度與回覆\nvar INFO = null, sel = { main: '', sub: '' }, qMedia = [], qRel = [], editId = '', recent = null;\nfunction $(i) { return document.getElementById(i); }\nfunction esc(s) { return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]; }); }\nfunction run(fn, args, ok, fail) { var r = google.script.run.withSuccessHandler(ok || function () {}).withFailureHandler(function (e) { (fail || function (m) { toast('⚠ ' + m, true); })(e && e.message ? e.message : String(e)); }); r[fn].apply(r, args); }\nfunction toast(m, long) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, long ? 5000 : 2600); }\nfunction fmt(t) { if (!t) return ''; var d = new Date(new Date(t).getTime() + 8 * 3600000).toISOString(); return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16); }\nvar T = CFG.token;\n\nfunction showTab(id) {\n  [].forEach.call(document.querySelectorAll('.tab'), function (b) { var t = b.getAttribute('data-tab'); b.classList.toggle('on', t === id); $(t).classList.toggle('hide', t !== id); });\n}\ndocument.addEventListener('click', function (e) { var t = e.target.closest('[data-tab]'); if (t) showTab(t.getAttribute('data-tab')); });\n\nfunction load(then) {\n  run('apiAskInfo', [T], function (r) {\n    INFO = r;\n    $('loading').classList.add('hide'); $('app').classList.remove('hide');\n    $('hello').textContent = r.cls + ' ' + r.name + ' 家代您好';\n    $('limitN').textContent = r.limit;\n    drawCats(); drawMine();\n    if (then) then();\n  }, function (m) { $('loading').classList.add('hide'); $('bad').classList.remove('hide'); $('badMsg').textContent = m; });\n}\nfunction drawCats() {\n  $('mainCats').innerHTML = INFO.cats.map(function (c) { return '<button type=\"button\" class=\"chipb' + (sel.main === c.name ? ' on' : '') + '\" data-c=\"' + esc(c.name) + '\" style=\"height:42px;font-size:15px\">' + esc(c.name) + '</button>'; }).join('');\n  [].forEach.call($('mainCats').querySelectorAll('button'), function (b) { b.onclick = function () { sel.main = b.getAttribute('data-c'); sel.sub = ''; drawCats(); }; });\n  var c = INFO.cats.filter(function (x) { return x.name === sel.main; })[0];\n  $('subWrap').classList.toggle('hide', !c);\n  if (c) {\n    $('subCats').innerHTML = c.subs.map(function (s) { return '<button type=\"button\" class=\"chipb' + (sel.sub === s ? ' on' : '') + '\" data-s=\"' + esc(s) + '\">' + esc(s) + '</button>'; }).join('');\n    [].forEach.call($('subCats').querySelectorAll('button'), function (b) { b.onclick = function () { sel.sub = sel.sub === b.getAttribute('data-s') ? '' : b.getAttribute('data-s'); drawCats(); }; });\n  }\n}\nfunction thumb(m, i) {\n  var inner = m.type === 'image' && m.id ? '<img src=\"https://drive.google.com/thumbnail?id=' + esc(m.id) + '&sz=w200\" alt=\"\">' : '<span>' + (m.type === 'video' ? '影片' : '檔案') + '<br>' + esc((m.name || '').slice(0, 12)) + '</span>';\n  return '<div class=\"th\">' + inner + (i >= 0 ? '<button aria-label=\"移除\" onclick=\"qMedia.splice(' + i + ',1);drawThumbs()\">×</button>' : '') + '</div>';\n}\nfunction drawThumbs() { $('qThumbs').innerHTML = qMedia.map(function (m, i) { return thumb(m, i); }).join(''); }\nfunction drawRel() { $('relSel').innerHTML = qRel.map(function (r, i) { return '<div class=\"rel-row\"><span>【' + esc(r.src) + '】' + esc(r.title) + '</span><button class=\"btn danger small\" onclick=\"qRel.splice(' + i + ',1);drawRel()\">移除</button></div>'; }).join(''); }\nfunction searchRel() {\n  var go = function () {\n    var q = $('relQ').value.trim();\n    var l = recent.filter(function (p) { return !q || p.title.indexOf(q) >= 0; }).slice(0, 20);\n    $('relPick').classList.remove('hide');\n    $('relPick').innerHTML = l.map(function (p) { return '<button type=\"button\" data-i=\"' + recent.indexOf(p) + '\">【' + esc(p.src) + '】' + esc(p.title) + ' <span class=\"meta\">' + esc(p.date) + '</span></button>'; }).join('') || '<p class=\"meta\" style=\"padding:10px\">找不到</p>';\n    [].forEach.call($('relPick').querySelectorAll('button'), function (b) { b.onclick = function () { var p = recent[Number(b.getAttribute('data-i'))]; if (qRel.length < 3 && !qRel.some(function (r) { return r.id === p.id; })) qRel.push(p); drawRel(); $('relPick').classList.add('hide'); $('relQ').value = ''; }; });\n  };\n  if (recent) return go();\n  run('apiAskRecent', [T], function (r) { recent = r; go(); });\n}\nfunction addFiles(fs) {\n  var list = [].slice.call(fs);\n  (function next() {\n    var f = list.shift(); if (!f) return;\n    if (qMedia.length >= 6) { toast('最多 6 個檔案'); return; }\n    if (f.size > INFO.fileMb * 1024 * 1024) { toast(f.name + ' 超過 ' + INFO.fileMb + 'MB'); return next(); }\n    var ph = { id: '', type: /^image/.test(f.type) ? 'image' : /^video/.test(f.type) ? 'video' : 'file', name: '上傳中…' };\n    qMedia.push(ph); drawThumbs();\n    var rd = new FileReader();\n    rd.onload = function () {\n      run('apiAskUpload', [T, f.name, f.type || 'application/octet-stream', String(rd.result).split(',')[1]], function (m) { qMedia[qMedia.indexOf(ph)] = m; drawThumbs(); next(); },\n        function (e) { qMedia.splice(qMedia.indexOf(ph), 1); drawThumbs(); toast('上傳失敗：' + e, true); next(); });\n    };\n    rd.readAsDataURL(f);\n  })();\n}\nfunction clearForm() {\n  editId = ''; sel = { main: '', sub: '' }; qMedia = []; qRel = [];\n  ['qTitle', 'qText', 'qDate'].forEach(function (i) { $(i).value = ''; });\n  drawCats(); drawThumbs(); drawRel(); $('editing').classList.add('hide'); $('sendBtn').textContent = '送出提問'; $('qMsg').innerHTML = '';\n}\nfunction send() {\n  if (!sel.main) { toast('請先選問題類別'); return; }\n  if ($('qText').value.trim().length < 5) { toast('請多寫一點內容'); return; }\n  if (qMedia.some(function (m) { return !m.id; })) { toast('檔案還在上傳，請稍等'); return; }\n  $('sendBtn').disabled = true;\n  run('apiAskSubmit', [T, { id: editId, main: sel.main, sub: sel.sub, title: $('qTitle').value, question: $('qText').value, date: $('qDate').value, media: qMedia, related: qRel.map(function (r) { return { id: r.id, title: r.title, src: r.src, url: r.url }; }) }], function () {\n    $('sendBtn').disabled = false;\n    toast(editId ? '已修改' : '已送出，謝謝您！家長會會盡快處理', true);\n    clearForm(); load(function () { showTab('a-mine'); });\n  }, function (e) { $('sendBtn').disabled = false; $('qMsg').innerHTML = '<div class=\"msg err\">' + esc(e) + '</div>'; });\n}\nfunction drawMine() {\n  var l = INFO.mine;\n  $('mineN').textContent = l.length; $('mineN').classList.toggle('hide', !l.length);\n  $('mineList').innerHTML = l.length ? l.map(function (x, i) {\n    var st = x.status === '家長會確認中' ? 'st待審核' : x.status === '已回覆' ? 'st已回覆' : x.status === '已結案' || x.status === '已處理完畢' ? 'st結案' : 'st處理中';\n    return '<div class=\"card\"><div class=\"meta\"><span class=\"st ' + st + '\">' + esc(x.status) + '</span>' + esc(fmt(x.created)) + '・' + esc(x.main) + (x.sub ? '・' + esc(x.sub) : '') + '</div>' +\n      '<h3 style=\"margin:6px 0 0;font-size:16px\">' + esc(x.title || '（沒有標題）') + '</h3><div class=\"qbox\">' + esc(x.question) + '</div>' +\n      (x.media.length ? '<div class=\"thumbs\">' + x.media.map(function (m) { return thumb(m, -1); }).join('') + '</div>' : '') +\n      x.replies.map(function (r) { return '<div class=\"rbox\"><b>' + esc(r.by) + '回覆</b>（' + esc(r.at) + '）\\n' + esc(r.text) + '</div>'; }).join('') +\n      (x.note ? '<div class=\"rbox\"><b>家長會說明</b>\\n' + esc(x.note) + '</div>' : '') +\n      (x.publicId ? '<p style=\"margin:10px 0 0\"><a href=\"' + esc(CFG.siteUrl) + 'issues.html#i-' + esc(x.publicId) + '\" target=\"_blank\" style=\"font-weight:700\">在網站上看這個議題 ›</a></p>' : '') +\n      (x.editable ? '<div class=\"acts\"><button class=\"btn ghost\" onclick=\"editMine(' + i + ')\">修改</button><button class=\"btn danger\" onclick=\"withdraw(\\'' + esc(x.id) + '\\')\">撤回</button></div>' : '') + '</div>';\n  }).join('') : '<div class=\"card\"><p class=\"meta\" style=\"margin:0\">您還沒有提問過。</p></div>';\n}\nfunction editMine(i) {\n  var x = INFO.mine[i];\n  editId = x.id; sel = { main: x.main, sub: x.sub }; qMedia = x.media.slice(); qRel = [];\n  $('qTitle').value = x.title; $('qText').value = x.question; $('qDate').value = '';\n  drawCats(); drawThumbs(); drawRel();\n  $('editing').innerHTML = '正在修改您的提問　<button class=\"btn ghost small\" onclick=\"clearForm()\">不修改，關閉</button>'; $('editing').classList.remove('hide');\n  $('sendBtn').textContent = '儲存修改';\n  showTab('a-new'); scrollTo(0, 0);\n}\nfunction withdraw(id) {\n  if (!confirm('確定撤回這則提問嗎？')) return;\n  run('apiAskWithdraw', [T, id], function () { toast('已撤回'); load(); });\n}\n$('siteHome').href = CFG.siteUrl;\n$('qFiles').onchange = function () { addFiles(this.files); this.value = ''; };\n$('relQ').oninput = searchRel; $('relQ').onfocus = searchRel;\n$('sendBtn').onclick = send;\n$('clearBtn').onclick = function () { if (($('qText').value || qMedia.length) && !confirm('要清空嗎？')) return; clearForm(); };\nload();\n",
};
