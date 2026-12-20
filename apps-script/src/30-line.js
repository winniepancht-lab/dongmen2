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

// 由 95-pages.js 的 doPost 轉過來（網址上有 ?key= 的才是 LINE）
function lineWebhook_(e) {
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
