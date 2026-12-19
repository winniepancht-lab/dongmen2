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
