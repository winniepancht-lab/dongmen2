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

