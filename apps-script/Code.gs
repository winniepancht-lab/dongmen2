/**
 * 東門資訊站：布達管理（Google Apps Script）
 *
 * 這一份程式放在「東門資訊站-布達管理」試算表的 Apps Script 裡，負責：
 *   1. 管理頁（手機可用）：幹部用密碼登入，新增、修改、隱藏、刪除布達，可上傳圖片與影片
 *   2. 提供網站讀取的資料（只輸出「發佈」狀態的布達）
 *   3. 預留：LINE 小幫手。加進家代群後，自動辨識幹部的布達訊息（不需要改發文習慣）
 *
 * 設定步驟請看 apps-script/README.md。這份檔案整份貼進 Apps Script 的 Code.gs 即可。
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
};
var COLS = ['ID', '建立時間', '來源', '發布者', '狀態', '標題', '內容', '圖片影片', '連結', '類別', '年級', '截止日', '緊急', '最後修改', 'LINE訊息', '修改者'];
var DEL_SHEET = '已刪除', LOG_SHEET = '操作紀錄';
var BUF_COLS = ['訊息ID', '時間', '使用者ID', '名稱', '類型', '文字', '檔案ID'];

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
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.api === 'items') {
    return ContentService.createTextOutput(JSON.stringify(publicItems_())).setMimeType(ContentService.MimeType.JSON);
  }
  return HtmlService.createHtmlOutput(ADMIN_HTML)
    .setTitle('東門資訊站｜布達管理')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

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

// 在手機瀏覽器裡執行：管理清單（搜尋、依狀態與來源篩選、下架、刪除、還原、操作紀錄）
function listClient_() {
  var fStatus = '', fSource = '';
  function fmt(t) { if (!t) return ''; var d = new Date(new Date(t).getTime() + 8 * 3600000).toISOString(); return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16); }
  function chips(boxId, values, cur, set) {
    var counts = {}; items.forEach(function (x) { var k = boxId === 'lStatus' ? x.status : (x.source || '人工'); counts[k] = (counts[k] || 0) + 1; });
    $(boxId).innerHTML = [''].concat(values).map(function (v) {
      var n = v ? (counts[v] || 0) : items.length;
      if (v && !n) return '';
      return '<button class="chipb' + (cur === v ? ' on' : '') + '" data-v="' + esc(v) + '">' + esc(v || '全部') + ' <small>' + n + '</small></button>';
    }).join('');
    [].forEach.call($(boxId).querySelectorAll('button'), function (b) { b.onclick = function () { set(b.getAttribute('data-v')); showList(); }; });
  }
  window.loadList = function () {
    $('list').innerHTML = '<p class=meta>讀取中…</p>';
    run('apiList', [PIN], function (r) { items = r; showList(); });
  };
  window.showList = function () {
    chips('lStatus', ['發佈', '待審', '下架', '已刪除'], fStatus, function (v) { fStatus = v; });
    chips('lSource', ['人工', 'LINE匯入', 'LINE小幫手'], fSource, function (v) { fSource = v; });
    var q = ($('lq').value || '').trim().toLowerCase();
    var l = items.filter(function (x) {
      if (fStatus ? x.status !== fStatus : x.status === '已刪除') return false;
      if (fSource && (x.source || '人工') !== fSource) return false;
      return !q || (x.title + ' ' + x.text + ' ' + (x.author || '') + ' ' + (x.modifiedBy || '')).toLowerCase().indexOf(q) >= 0;
    });
    $('lCount').textContent = '共 ' + l.length + ' 則' + (fStatus ? '' : '（不含已刪除）');
    $('list').innerHTML = l.length ? l.slice(0, 200).map(function (x) {
      var title = x.title || String(x.text).replace(/@All/g, '').trim().split('\n')[0].slice(0, 40);
      var id = esc(x.id), b = function (cls, fn, label) { return '<button class="btn ' + cls + '" onclick="' + fn + '(\'' + id + '\')">' + label + '</button>'; };
      var acts = x.status === '已刪除' ? b('ghost', 'restoreItem', '還原')
        : b('ghost', 'edit', '編輯') + (x.status !== '發佈' ? b('primary', 'publishItem', x.status === '下架' ? '重新發佈' : '發佈') : '') + (x.status !== '下架' ? b('ghost', 'unpublishItem', '下架') : '') + b('danger', 'del', '刪除');
      return '<div class="card"><div class="it">' + (x.media[0] && x.media[0].type === 'image' ? thumbHtml(x.media[0], 0, false) : '') + '<div style="min-width:0;flex:1"><div class=meta><span class="pill p' + esc(x.status) + '">' + esc(x.status) + '</span>' + esc(fmt(x.created)) + '・' + esc(x.source || '人工') + (x.author ? '・' + esc(x.author) : '') + '</div><h3>' + esc(title) + '</h3><div class=excerpt>' + esc(x.text) + '</div>' +
        (x.media.length ? '<div class=meta style="margin-top:4px">附件 ' + x.media.length + ' 個</div>' : '') +
        (x.modified ? '<div class=meta style="margin-top:4px">' + (x.status === '已刪除' ? '刪除' : '最後修改') + '：' + esc(fmt(x.modified)) + (x.modifiedBy ? '・' + esc(x.modifiedBy) : '') + '</div>' : '') +
        '</div></div><div class=acts>' + acts + '</div></div>';
    }).join('') : '<p class=meta>沒有符合的布達</p>';
  };
  function done(msg) { return function () { loadList(); if (msg) toast(msg); }; }
  window.toast = function (m) { var t = $('toast'); t.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2600); };
  window.publishItem = function (id) { run('apiSetStatus', [PIN, id, '發佈', WHO], done('已發佈，網站下次更新時會出現')); };
  window.unpublishItem = function (id) { run('apiSetStatus', [PIN, id, '下架', WHO], done('已下架，紀錄保留在「下架」')); };
  window.del = function (id) { if (!confirm('確定要刪除嗎？\n會從網站拿掉，並移到「已刪除」保存，之後還可以還原。')) return; run('apiDelete', [PIN, id, WHO], done('已刪除，可在「已刪除」還原')); };
  window.restoreItem = function (id) { run('apiRestore', [PIN, id, WHO], done('已還原為「下架」，需要時再按發佈')); };
  window.showLog = function () {
    $('list').innerHTML = '<p class=meta>讀取中…</p>';
    run('apiLog', [PIN], function (r) {
      $('lCount').textContent = '最近 ' + r.length + ' 筆操作紀錄';
      $('list').innerHTML = '<div class=card>' + (r.length ? r.map(function (x) { return '<div class=logrow><span class=meta>' + esc(fmt(x.at)) + '</span> <b>' + esc(x.who || '（未填稱呼）') + '</b> ' + esc(x.action) + (x.title ? '：' + esc(x.title) : '') + '</div>'; }).join('') : '<p class=meta>還沒有紀錄</p>') + '</div>';
    });
  };
}

// 在手機瀏覽器裡執行：讀 LINE 匯出的 .txt、找出布達、讓使用者勾選後匯入
function importClient_() {
  var MEDIA_RE = /^\[(照片|影片|檔案|相簿|記事本)\]$/;
  var cands = [];
  function parseLine(txt) {
    var lines = String(txt).replace(/\r/g, '').split('\n'), out = [], date = null, cur = null;
    var dRe = /^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})/;
    var mRe = /^(上午|下午|AM|PM)?\s?(\d{1,2}):(\d{2})(?:\s?(AM|PM))?\t([^\t]*)\t?(.*)$/i;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i], d = ln.match(dRe);
      if (d && ln.length < 30 && !/\t/.test(ln)) { date = [d[1], ('0' + d[2]).slice(-2), ('0' + d[3]).slice(-2)].join('-'); cur = null; continue; }
      var m = date && ln.match(mRe);
      if (m) {
        var h = Number(m[2]), ap = (m[1] || m[4] || '').toUpperCase();
        if ((ap === '下午' || ap === 'PM') && h < 12) h += 12;
        if ((ap === '上午' || ap === 'AM') && h === 12) h = 0;
        cur = { ts: new Date(date + 'T' + ('0' + h).slice(-2) + ':' + m[3] + ':00+08:00').getTime(), who: m[5], text: m[6] };
        out.push(cur); continue;
      }
      if (cur) cur.text += '\n' + ln;
    }
    out.forEach(function (x, i) {
      var t = x.text.trim();
      if (t.charAt(0) === '"' && t.charAt(t.length - 1) === '"') t = t.slice(1, -1).replace(/""/g, '"');
      x.text = t; x.id = String(i);
    });
    return out;
  }
  function keyOf(m) { var s = m.who + '|' + m.ts + '|' + m.text.slice(0, 40), h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'imp:' + m.ts + ':' + (h >>> 0).toString(36); }
  function fmt(ts) { var d = new Date(ts + 8 * 3600000).toISOString(); return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16); }

  window.analyzeLine = function () {
    var f = $('lineFile').files[0];
    if (!f) { alert('請先選擇 LINE 匯出的 .txt 檔'); return; }
    var from = $('impFrom').value ? new Date($('impFrom').value + 'T00:00:00+08:00').getTime() : 0;
    var pat = new RegExp($('impWho').value.trim() || '會長|副會');
    $('impList').innerHTML = '<p class=meta>分析中…</p>';
    var rd = new FileReader();
    rd.onload = function () {
      var msgs = parseLine(rd.result).filter(function (m) { return m.ts >= from; });
      if (!msgs.length) { $('impList').innerHTML = '<div class="msg err">讀不到對話。請確認是從 LINE 聊天室「其他設定 → 傳送聊天記錄」匯出的 .txt，以及開始日期沒有設太晚。</div>'; return; }
      var byId = {}; msgs.forEach(function (m) { byId[m.id] = m; });
      var groups = groupAnnouncements(msgs, { windowMin: 15, isOfficer: function (w) { return pat.test(w); } });
      run('apiImportedKeys', [PIN], function (keys) {
        var known = {}; keys.forEach(function (k) { known[k] = 1; });
        cands = groups.map(function (g) {
          var first = byId[g.ids.filter(function (id) { return !MEDIA_RE.test(byId[id].text); })[0] || g.ids[0]];
          var media = g.ids.filter(function (id) { return MEDIA_RE.test(byId[id].text); }).length;
          var key = keyOf(first);
          return { key: key, ts: g.ts, who: g.who, text: g.text, score: g.score, media: media, dup: !!known[key] };
        }).reverse();
        drawCands(msgs.length);
      });
    };
    rd.readAsText(f, 'utf-8');
  };
  function drawCands(n) {
    if (!cands.length) { $('impList').innerHTML = '<div class="msg ok">看過 ' + n + ' 則訊息，這段期間沒有找到幹部的布達。</div>'; $('impBar').classList.add('hide'); return; }
    $('impList').innerHTML = '<p class=meta>看過 ' + n + ' 則訊息，找到 ' + cands.length + ' 則可能的布達。預設已勾選把握高的，請檢查後匯入。</p>' + cands.map(function (c, i) {
      var sure = c.score >= 4;
      return '<div class="card cand' + (c.dup ? ' dup' : '') + '"><label class="cand-row"><input type="checkbox" data-i="' + i + '"' + (c.dup ? ' disabled' : sure ? ' checked' : '') + '>' +
        '<span><span class="meta">' + esc(fmt(c.ts)) + '・' + esc(c.who) + '</span>' +
        (c.dup ? '<span class="pill p隱藏">已匯入過</span>' : sure ? '<span class="pill p發佈">把握高</span>' : '<span class="pill p待審">請確認</span>') +
        (c.media ? '<span class="pill p隱藏">原附 ' + c.media + ' 個圖片／影片</span>' : '') + '</span></label>' +
        '<div class="excerpt">' + esc(c.text.replace(/@All/g, '').trim()) + '</div></div>';
    }).join('');
    $('impBar').classList.remove('hide');
    countSel();
    [].forEach.call(document.querySelectorAll('#impList input'), function (x) { x.onchange = countSel; });
  }
  function countSel() { $('impGo').textContent = '匯入勾選的 ' + document.querySelectorAll('#impList input:checked').length + ' 則'; }
  window.doImport = function () {
    var sel = [].map.call(document.querySelectorAll('#impList input:checked'), function (x) { return cands[Number(x.getAttribute('data-i'))]; });
    if (!sel.length) { alert('還沒有勾選'); return; }
    $('impGo').disabled = true;
    run('apiImport', [PIN, sel.map(function (c) { return { key: c.key, ts: c.ts, who: c.who, text: c.text }; }), $('impStatus').value, WHO], function (r) {
      $('impGo').disabled = false;
      sel.forEach(function (c) { c.dup = true; });
      drawCands(0);
      $('impMsg').innerHTML = '<div class="msg ok">已匯入 ' + r.added + ' 則' + (r.skipped ? '（' + r.skipped + ' 則之前匯入過，已略過）' : '') + '。原本附的圖片影片請到「管理布達」編輯補上。</div>';
      try { localStorage.setItem('dmImpFrom', new Date(Math.max.apply(null, sel.map(function (c) { return c.ts; })) + 8 * 3600000).toISOString().slice(0, 10)); } catch (e) {}
    }, function (e) { $('impGo').disabled = false; alert(e); });
  };
  try { $('impFrom').value = localStorage.getItem('dmImpFrom') || new Date(Date.now() - 6 * 86400000 + 8 * 3600000).toISOString().slice(0, 10); } catch (e) {}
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

// ======================= 管理頁畫面 =======================
var ADMIN_HTML = '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><base target="_top">' +
'<style>' +
':root{--bg:#FBF6EE;--ink:#2B2622;--ink2:#4A423B;--muted:#6E655C;--line:#EFE6D8;--brand:#136F63;--soft:#DDF0EC;--hot:#B4500C}' +
'*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:"Noto Sans TC",system-ui,-apple-system,"PingFang TC",sans-serif;font-size:16px}' +
'header{position:sticky;top:0;z-index:5;background:#FBF6EEee;border-bottom:1px solid var(--line);padding:12px 16px;display:flex;align-items:center;justify-content:space-between}' +
'h1{margin:0;font-size:19px}main{max-width:720px;margin:0 auto;padding:16px}' +
'.tabs{display:flex;gap:8px;margin-bottom:14px}.tab{flex:1;height:44px;border-radius:22px;border:1.5px solid var(--line);background:#fff;font:inherit;font-weight:700;cursor:pointer}.tab.on{background:var(--brand);border-color:var(--brand);color:#fff}' +
'.card{background:#fff;border-radius:18px;padding:16px;box-shadow:0 1px 2px #0000000f,0 6px 18px #5038200f;margin-bottom:12px}' +
'label{display:block;font-weight:700;font-size:14px;margin:14px 0 6px}label small{font-weight:400;color:var(--muted)}' +
'textarea,input[type=text],input[type=date],input[type=password],input[type=search],select{width:100%;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:12px;background:#fff}' +
'textarea{min-height:200px;line-height:1.6}textarea:focus,input:focus,select:focus{outline:3px solid var(--soft);border-color:var(--brand)}' +
'.row{display:flex;flex-wrap:wrap;gap:8px}.chk{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border:1.5px solid var(--line);border-radius:18px;font-size:14px;background:#fff}' +
'.btn{height:48px;padding:0 20px;border-radius:24px;border:0;font:inherit;font-weight:700;cursor:pointer}.primary{background:var(--brand);color:#fff}.ghost{background:#F5EEE3;color:var(--ink2)}.danger{background:#FDE2DE;color:#A3261B}' +
'.thumbs{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.th{position:relative;width:84px;height:84px;border-radius:12px;overflow:hidden;background:#F5EEE3;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--muted);text-align:center}' +
'.th img{width:100%;height:100%;object-fit:cover}.th button{position:absolute;top:2px;right:2px;width:26px;height:26px;border-radius:13px;border:0;background:#000a;color:#fff;cursor:pointer}' +
'.msg{padding:12px 14px;border-radius:12px;margin:12px 0;font-size:14px}.ok{background:var(--soft);color:#0E5249}.err{background:#FDE2DE;color:#A3261B}' +
'.it{display:flex;gap:12px}.it .th{flex-shrink:0;width:64px;height:64px}.it h3{margin:2px 0;font-size:15px;line-height:1.45}.meta{font-size:12px;color:var(--muted)}' +
'.pill{display:inline-block;padding:1px 8px;border-radius:9px;font-size:12px;font-weight:700;margin-right:6px}.p發佈{background:var(--soft);color:#0E5249}.p待審{background:#FFE9D9;color:var(--hot)}.p隱藏{background:#EDEFF2;color:#46505C}' +
'.acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.acts .btn{height:38px;padding:0 14px;font-size:14px}.filter{display:flex;gap:6px;margin-bottom:10px}.hide{display:none}' +
'.cand-row{display:flex;gap:10px;align-items:flex-start;margin:0;font-weight:400}.cand-row input{width:22px;height:22px;flex-shrink:0;margin-top:2px;accent-color:var(--brand)}.cand .excerpt{margin-top:8px;-webkit-line-clamp:5}.cand.dup{opacity:.55}.tab{font-size:15px}' +
'.chipb{height:34px;padding:0 12px;border-radius:17px;border:1.5px solid var(--line);background:#fff;font:inherit;font-size:13px;cursor:pointer}.chipb.on{background:var(--brand);border-color:var(--brand);color:#fff}.chipb small{opacity:.7}' +
'.btn.small{height:36px;padding:0 14px;font-size:13px}.logrow{padding:8px 0;border-bottom:1px solid var(--line);font-size:14px}.logrow:last-child{border:0}.p已刪除{background:#FDE2DE;color:#A3261B}.p下架{background:#EDEFF2;color:#46505C}' +
'#toast{visibility:hidden;position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(120px);background:#2B2622;color:#fff;padding:12px 18px;border-radius:14px;font-size:14px;transition:transform .25s;z-index:9;max-width:90vw}#toast.show{visibility:visible;transform:translateX(-50%)}' +
'.excerpt{font-size:13px;color:var(--ink2);white-space:pre-line;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}' +
'</style></head><body>' +
'<header><h1>布達管理</h1><span class="row" style="gap:14px"><a href="' + CONFIG.SITE_URL + '" target="_blank" style="font-size:14px;color:var(--brand);font-weight:700">看網站 ›</a><a id="siteLink" href="#" style="font-size:14px;color:var(--brand);font-weight:700;display:none">試算表 ›</a></span></header>' +
'<main>' +
'<div id="init" class="card hide"><h2 style="margin:0 0 6px;font-size:18px">第一次使用：設定管理密碼</h2><p class="meta">設定後會自動在你的 Google 雲端硬碟建立「東門資訊站-布達管理」試算表和圖片資料夾。密碼請私下告訴需要管理的幹部。</p><label for="newPin">管理密碼 <small>至少 6 個字</small></label><input id="newPin" type="password" autocomplete="new-password"><label for="newPin2">再輸入一次</label><input id="newPin2" type="password" autocomplete="new-password"><p><button class="btn primary" onclick="init()">完成設定</button></p><div id="initMsg"></div></div>' +
'<div id="login" class="card hide"><label for="pin">管理密碼</label><input id="pin" type="password" autocomplete="current-password"><label for="who">你的稱呼 <small>例如：公關組 Winnie</small></label><input id="who" type="text"><p><button class="btn primary" onclick="login()">登入</button></p><div id="loginMsg"></div></div>' +
'<div id="app" class="hide">' +
'<div class="tabs"><button class="tab on" id="tNew" onclick="tab(\'new\')">貼公告</button><button class="tab" id="tImp" onclick="tab(\'imp\')">匯入紀錄</button><button class="tab" id="tList" onclick="tab(\'list\')">管理布達</button></div>' +
'<section id="pNew"><div class="card">' +
'<div id="editing" class="msg ok hide"></div>' +
'<label for="text">公告內容 <small>從 LINE 長按複製，整段貼上即可，連結會自動抓出來</small></label><textarea id="text" placeholder="把家代群的布達貼在這裡"></textarea>' +
'<label>圖片、影片或附件 <small>可一次選多個，PDF、Word、PPT、Excel 都可以；單一檔案 48MB 以內，影片太大請改貼 YouTube 或雲端連結</small></label>' +
'<input id="files" type="file" accept="image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.pps,.ppsx,.xls,.xlsx,.csv,.odt,.odp,.ods,.key,.pages,.numbers,.txt,.zip" multiple onchange="addFiles(this.files)"><div class="thumbs" id="thumbs"></div>' +
'<details><summary style="margin-top:14px;font-weight:700;cursor:pointer">進階：標題、類別、年級、截止日（不填會自動判斷）</summary>' +
'<label for="title">標題</label><input id="title" type="text" placeholder="留空會用內容第一行">' +
'<label for="cat">類別</label><select id="cat"><option value="">自動判斷</option></select>' +
'<label>年級 <small>不選＝全校</small></label><div class="row" id="grades"></div>' +
'<label for="dl">截止日</label><input id="dl" type="date">' +
'<label class="chk" style="margin-top:12px"><input id="urgent" type="checkbox"> 緊急（停課、食安等，會放在網站最上方）</label>' +
'</details>' +
'<label for="status">狀態</label><select id="status"><option>發佈</option><option>待審</option><option>下架</option></select>' +
'<div id="saveMsg"></div><p class="row"><button class="btn primary" id="saveBtn" onclick="save()">儲存</button><button class="btn ghost" onclick="resetForm()">清空</button></p>' +
'</div></section>' +
'<section id="pImp" class="hide"><div class="card">' +
'<p class="meta" style="margin-top:0">在 LINE 家代群：右上角「≡」→「其他設定」→「傳送聊天記錄」→ 存到「檔案」。再從這裡選那個 .txt。分析在你的手機上進行，只有你勾選匯入的布達會存到試算表。</p>' +
'<label for="lineFile">LINE 對話紀錄（.txt）</label><input id="lineFile" type="file" accept=".txt,text/plain">' +
'<label for="impFrom">從哪一天開始 <small>預設接續上次匯入</small></label><input id="impFrom" type="date">' +
'<label for="impWho">幹部的顯示名稱包含 <small>用 | 隔開</small></label><input id="impWho" type="text" value="' + CONFIG.OFFICER_PATTERN + '">' +
'<p><button class="btn primary" onclick="analyzeLine()">分析</button></p></div>' +
'<div id="impList"></div><div id="impMsg"></div>' +
'<div id="impBar" class="card hide" style="position:sticky;bottom:8px"><label for="impStatus" style="margin-top:0">匯入後的狀態</label><select id="impStatus"><option>待審</option><option>發佈</option></select><p class="row" style="margin-bottom:0"><button class="btn primary" id="impGo" onclick="doImport()">匯入</button></p></div>' +
'</section>' +
'<section id="pList" class="hide"><div class="card" style="padding:12px"><input id="lq" type="search" placeholder="搜尋標題、內容、發布者…" oninput="showList()" aria-label="搜尋布達"><div class="row" id="lStatus" style="margin-top:10px"></div><div class="row" id="lSource" style="margin-top:8px"></div></div><div class="row" style="justify-content:space-between;align-items:center;margin:4px 0 10px"><span class="meta" id="lCount"></span><span class="row"><button class="btn ghost small" onclick="loadList()">重新整理</button><button class="btn ghost small" onclick="showLog()">操作紀錄</button></span></div><div id="list"></div></section>' +
'</div></main><div id="toast" role="status" aria-live="polite"></div>' +
'<script>' +
'var PIN="",WHO="",media=[],editId="",items=[],CATS=' + JSON.stringify(CONFIG.CATEGORIES) + ';' +
'function $(i){return document.getElementById(i)}' +
'function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})}' +
'CATS.forEach(function(c){var o=document.createElement("option");o.textContent=c;$("cat").append(o)});' +
'for(var g=1;g<=6;g++){$("grades").insertAdjacentHTML("beforeend","<label class=\\"chk\\"><input type=checkbox value="+g+"> "+"一二三四五六"[g-1]+"年級</label>")}' +
'try{$("pin").value=localStorage.getItem("dmPin")||"";$("who").value=localStorage.getItem("dmWho")||""}catch(e){}' +
'function run(fn,args,ok,fail){var r=google.script.run.withSuccessHandler(ok).withFailureHandler(function(e){(fail||alert)(e.message||e)});r[fn].apply(r,args)}' +
'function login(){PIN=$("pin").value.trim();WHO=$("who").value.trim();run("apiLogin",[PIN],function(){try{localStorage.setItem("dmPin",PIN);localStorage.setItem("dmWho",WHO)}catch(e){};$("login").classList.add("hide");$("app").classList.remove("hide");run("apiSheetUrl",[PIN],function(u){var a=$("siteLink");a.href=u;a.target="_blank";a.textContent="試算表 ›";a.style.display="inline"})},function(m){$("loginMsg").innerHTML="<div class=\\"msg err\\">"+esc(m)+"</div>"})}' +
'function tab(t){["new","imp","list"].forEach(function(k){var T={new:"tNew",imp:"tImp",list:"tList"}[k],P={new:"pNew",imp:"pImp",list:"pList"}[k];$(T).classList.toggle("on",t==k);$(P).classList.toggle("hide",t!=k)});if(t=="list")loadList()}' +
'function thumbHtml(m,i,removable){var ext=((m.name||"").match(/\\.(\\w+)$/)||["",""])[1].toUpperCase();var inner=m.type=="image"&&m.id?"<img src=\\"https://drive.google.com/thumbnail?id="+esc(m.id)+"&sz=w200\\" alt=\\"\\">":"<span><b style=\\"font-size:14px;color:#136F63\\">"+(m.type=="video"?"影片":(ext||"附件"))+"</b><br>"+esc((m.name||"").replace(/\\.\\w+$/,"").slice(0,14))+"</span>";return "<div class=th>"+inner+(removable?"<button aria-label=移除 onclick=\\"rmMedia("+i+")\\">×</button>":"")+"</div>"}' +
'function drawThumbs(){$("thumbs").innerHTML=media.map(function(m,i){return thumbHtml(m,i,true)}).join("")}' +
'function rmMedia(i){media.splice(i,1);drawThumbs()}' +
'function addFiles(fs){var list=[].slice.call(fs);$("files").value="";(function next(){var f=list.shift();if(!f)return;if(f.size>48*1024*1024){alert(f.name+" 超過 48MB，請改貼連結");return next()}var ph={id:"",type:/^image/.test(f.type)?"image":/^video/.test(f.type)?"video":"file",name:"上傳中…"};media.push(ph);drawThumbs();var rd=new FileReader();rd.onload=function(){var b64=String(rd.result).split(",")[1];run("apiUpload",[PIN,f.name,f.type||"application/octet-stream",b64],function(m){var i=media.indexOf(ph);media[i]=m;drawThumbs();next()},function(e){media.splice(media.indexOf(ph),1);drawThumbs();alert("上傳失敗："+e);next()})};rd.readAsDataURL(f)})()}' +
'function form(){var gs=[].slice.call(document.querySelectorAll("#grades input:checked")).map(function(x){return x.value}).join(",");return{id:editId,text:$("text").value,title:$("title").value,category:$("cat").value,grades:gs,deadline:$("dl").value,urgent:$("urgent").checked,status:$("status").value,media:media.filter(function(m){return m.id})}}' +
'function save(){if(media.some(function(m){return !m.id})){alert("檔案還在上傳，請稍等");return}$("saveBtn").disabled=true;run("apiSave",[PIN,form(),WHO],function(r){$("saveBtn").disabled=false;$("saveMsg").innerHTML="<div class=\\"msg ok\\">已儲存！"+(r.instant?"網站約 1～2 分鐘後更新。":"網站會在下一個整點更新。")+"</div>";resetForm(true)},function(e){$("saveBtn").disabled=false;$("saveMsg").innerHTML="<div class=\\"msg err\\">"+esc(e)+"</div>"})}' +
'function resetForm(keepMsg){editId="";media=[];drawThumbs();["text","title","dl"].forEach(function(i){$(i).value=""});$("cat").value="";$("status").value="發佈";$("urgent").checked=false;[].forEach.call(document.querySelectorAll("#grades input"),function(x){x.checked=false});$("editing").classList.add("hide");if(!keepMsg)$("saveMsg").innerHTML=""}' +
'function edit(id){var x=items.filter(function(i){return i.id==id})[0];if(!x)return;tab("new");editId=id;media=x.media.slice();drawThumbs();$("text").value=x.text;$("title").value=x.title;$("cat").value=x.category;$("dl").value=x.deadline;$("urgent").checked=x.urgent;$("status").value=x.status;var gs=String(x.grades).split(/[,，、\\s]+/);[].forEach.call(document.querySelectorAll("#grades input"),function(i){i.checked=gs.indexOf(i.value)>=0});$("editing").textContent="正在編輯："+(x.title||x.text.slice(0,20));$("editing").classList.remove("hide");scrollTo(0,0)}' +
'function init(){var a=$("newPin").value.trim(),b=$("newPin2").value.trim();if(a!==b){$("initMsg").innerHTML="<div class=\\"msg err\\">兩次輸入的密碼不一樣</div>";return}$("initMsg").innerHTML="<div class=\\"msg ok\\">設定中，第一次大約需要 10 秒…</div>";run("apiInit",[a],function(r){$("initMsg").innerHTML="<div class=\\"msg ok\\">設定完成！試算表已建立：<a href=\\""+esc(r.sheetUrl)+"\\" target=_blank>打開試算表</a></div>";$("pin").value=a;setTimeout(function(){$("init").classList.add("hide");$("login").classList.remove("hide")},1500)},function(m){$("initMsg").innerHTML="<div class=\\"msg err\\">"+esc(m)+"</div>"})}' +
'run("apiStatus",[],function(st){if(!st.ready){$("init").classList.remove("hide")}else{$("login").classList.remove("hide");if($("pin").value)login()}});' +
'</script><script>var MEDIA_RE=/^\\[(照片|影片|檔案|相簿|記事本)\\]$/;' + detectAnnouncement.toString() + groupAnnouncements.toString() + '(' + importClient_.toString() + ')();(' + listClient_.toString() + ')();</script></body></html>';
