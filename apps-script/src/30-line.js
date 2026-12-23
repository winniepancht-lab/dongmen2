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
