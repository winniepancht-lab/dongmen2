// 布達：匯入 LINE 對話紀錄（在手機上分析，只送出勾選的布達）
(function () {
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


window.importInit = function () {
  $('impWho').value = CFG.officer;
  try { $('impFrom').value = localStorage.getItem('dmImpFrom') || new Date(Date.now() - 6 * 86400000 + 8 * 3600000).toISOString().slice(0, 10); } catch (e) {}
};
// 給「家長提問」的 LINE 匯入共用
window.parseLineChat = parseLine;
})();
