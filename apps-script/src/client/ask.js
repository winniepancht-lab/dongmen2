// 家代提問頁（中台）：用個人連結進來，提問、看自己提問的進度與回覆
var INFO = null, sel = { main: '', sub: '' }, qMedia = [], qRel = [], editId = '', recent = null;
function $(i) { return document.getElementById(i); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function run(fn, args, ok, fail) { var r = google.script.run.withSuccessHandler(ok || function () {}).withFailureHandler(function (e) { (fail || function (m) { toast('⚠ ' + m, true); })(e && e.message ? e.message : String(e)); }); r[fn].apply(r, args); }
function toast(m, long) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, long ? 5000 : 2600); }
function fmt(t) { if (!t) return ''; var d = new Date(new Date(t).getTime() + 8 * 3600000).toISOString(); return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16); }
var T = CFG.token;

function showTab(id) {
  [].forEach.call(document.querySelectorAll('.tab'), function (b) { var t = b.getAttribute('data-tab'); b.classList.toggle('on', t === id); $(t).classList.toggle('hide', t !== id); });
}
document.addEventListener('click', function (e) { var t = e.target.closest('[data-tab]'); if (t) showTab(t.getAttribute('data-tab')); });

function load(then) {
  run('apiAskInfo', [T], function (r) {
    INFO = r;
    $('loading').classList.add('hide'); $('app').classList.remove('hide');
    $('hello').textContent = r.cls + ' ' + r.name + ' 家代您好';
    $('limitN').textContent = r.limit;
    drawCats(); drawMine();
    if (then) then();
  }, function (m) { $('loading').classList.add('hide'); $('bad').classList.remove('hide'); $('badMsg').textContent = m; });
}
function drawCats() {
  $('mainCats').innerHTML = INFO.cats.map(function (c) { return '<button type="button" class="chipb' + (sel.main === c.name ? ' on' : '') + '" data-c="' + esc(c.name) + '" style="height:42px;font-size:15px">' + esc(c.name) + '</button>'; }).join('');
  [].forEach.call($('mainCats').querySelectorAll('button'), function (b) { b.onclick = function () { sel.main = b.getAttribute('data-c'); sel.sub = ''; drawCats(); }; });
  var c = INFO.cats.filter(function (x) { return x.name === sel.main; })[0];
  $('subWrap').classList.toggle('hide', !c);
  if (c) {
    $('subCats').innerHTML = c.subs.map(function (s) { return '<button type="button" class="chipb' + (sel.sub === s ? ' on' : '') + '" data-s="' + esc(s) + '">' + esc(s) + '</button>'; }).join('');
    [].forEach.call($('subCats').querySelectorAll('button'), function (b) { b.onclick = function () { sel.sub = sel.sub === b.getAttribute('data-s') ? '' : b.getAttribute('data-s'); drawCats(); }; });
  }
}
function thumb(m, i) {
  var inner = m.type === 'image' && m.id ? '<img src="https://drive.google.com/thumbnail?id=' + esc(m.id) + '&sz=w200" alt="">' : '<span>' + (m.type === 'video' ? '影片' : '檔案') + '<br>' + esc((m.name || '').slice(0, 12)) + '</span>';
  return '<div class="th">' + inner + (i >= 0 ? '<button aria-label="移除" onclick="qMedia.splice(' + i + ',1);drawThumbs()">×</button>' : '') + '</div>';
}
function drawThumbs() { $('qThumbs').innerHTML = qMedia.map(function (m, i) { return thumb(m, i); }).join(''); }
function drawRel() { $('relSel').innerHTML = qRel.map(function (r, i) { return '<div class="rel-row"><span>【' + esc(r.src) + '】' + esc(r.title) + '</span><button class="btn danger small" onclick="qRel.splice(' + i + ',1);drawRel()">移除</button></div>'; }).join(''); }
function searchRel() {
  var go = function () {
    var q = $('relQ').value.trim();
    var l = recent.filter(function (p) { return !q || p.title.indexOf(q) >= 0; }).slice(0, 20);
    $('relPick').classList.remove('hide');
    $('relPick').innerHTML = l.map(function (p) { return '<button type="button" data-i="' + recent.indexOf(p) + '">【' + esc(p.src) + '】' + esc(p.title) + ' <span class="meta">' + esc(p.date) + '</span></button>'; }).join('') || '<p class="meta" style="padding:10px">找不到</p>';
    [].forEach.call($('relPick').querySelectorAll('button'), function (b) { b.onclick = function () { var p = recent[Number(b.getAttribute('data-i'))]; if (qRel.length < 3 && !qRel.some(function (r) { return r.id === p.id; })) qRel.push(p); drawRel(); $('relPick').classList.add('hide'); $('relQ').value = ''; }; });
  };
  if (recent) return go();
  run('apiAskRecent', [T], function (r) { recent = r; go(); });
}
function addFiles(fs) {
  var list = [].slice.call(fs);
  (function next() {
    var f = list.shift(); if (!f) return;
    if (qMedia.length >= 6) { toast('最多 6 個檔案'); return; }
    if (f.size > INFO.fileMb * 1024 * 1024) { toast(f.name + ' 超過 ' + INFO.fileMb + 'MB'); return next(); }
    var ph = { id: '', type: /^image/.test(f.type) ? 'image' : /^video/.test(f.type) ? 'video' : 'file', name: '上傳中…' };
    qMedia.push(ph); drawThumbs();
    var rd = new FileReader();
    rd.onload = function () {
      run('apiAskUpload', [T, f.name, f.type || 'application/octet-stream', String(rd.result).split(',')[1]], function (m) { qMedia[qMedia.indexOf(ph)] = m; drawThumbs(); next(); },
        function (e) { qMedia.splice(qMedia.indexOf(ph), 1); drawThumbs(); toast('上傳失敗：' + e, true); next(); });
    };
    rd.readAsDataURL(f);
  })();
}
function clearForm() {
  editId = ''; sel = { main: '', sub: '' }; qMedia = []; qRel = [];
  ['qTitle', 'qText', 'qDate'].forEach(function (i) { $(i).value = ''; });
  drawCats(); drawThumbs(); drawRel(); $('editing').classList.add('hide'); $('sendBtn').textContent = '送出提問'; $('qMsg').innerHTML = '';
}
function send() {
  if (!sel.main) { toast('請先選問題類別'); return; }
  if ($('qText').value.trim().length < 5) { toast('請多寫一點內容'); return; }
  if (qMedia.some(function (m) { return !m.id; })) { toast('檔案還在上傳，請稍等'); return; }
  $('sendBtn').disabled = true;
  run('apiAskSubmit', [T, { id: editId, main: sel.main, sub: sel.sub, title: $('qTitle').value, question: $('qText').value, date: $('qDate').value, media: qMedia, related: qRel.map(function (r) { return { id: r.id, title: r.title, src: r.src, url: r.url }; }) }], function () {
    $('sendBtn').disabled = false;
    toast(editId ? '已修改' : '已送出，謝謝您！家長會會盡快處理', true);
    clearForm(); load(function () { showTab('a-mine'); });
  }, function (e) { $('sendBtn').disabled = false; $('qMsg').innerHTML = '<div class="msg err">' + esc(e) + '</div>'; });
}
function drawMine() {
  var l = INFO.mine;
  $('mineN').textContent = l.length; $('mineN').classList.toggle('hide', !l.length);
  $('mineList').innerHTML = l.length ? l.map(function (x, i) {
    var st = x.status === '家長會確認中' ? 'st待審核' : x.status === '已回覆' ? 'st已回覆' : x.status === '已結案' || x.status === '已處理完畢' ? 'st結案' : 'st處理中';
    return '<div class="card"><div class="meta"><span class="st ' + st + '">' + esc(x.status) + '</span>' + esc(fmt(x.created)) + '・' + esc(x.main) + (x.sub ? '・' + esc(x.sub) : '') + '</div>' +
      '<h3 style="margin:6px 0 0;font-size:16px">' + esc(x.title || '（沒有標題）') + '</h3><div class="qbox">' + esc(x.question) + '</div>' +
      (x.media.length ? '<div class="thumbs">' + x.media.map(function (m) { return thumb(m, -1); }).join('') + '</div>' : '') +
      x.replies.map(function (r) { return '<div class="rbox"><b>' + esc(r.by) + '回覆</b>（' + esc(r.at) + '）\n' + esc(r.text) + '</div>'; }).join('') +
      (x.note ? '<div class="rbox"><b>家長會說明</b>\n' + esc(x.note) + '</div>' : '') +
      (x.publicId ? '<p style="margin:10px 0 0"><a href="' + esc(CFG.siteUrl) + 'issues.html#i-' + esc(x.publicId) + '" target="_blank" style="font-weight:700">在網站上看這個議題 ›</a></p>' : '') +
      (x.editable ? '<div class="acts"><button class="btn ghost" onclick="editMine(' + i + ')">修改</button><button class="btn danger" onclick="withdraw(\'' + esc(x.id) + '\')">撤回</button></div>' : '') + '</div>';
  }).join('') : '<div class="card"><p class="meta" style="margin:0">您還沒有提問過。</p></div>';
}
function editMine(i) {
  var x = INFO.mine[i];
  editId = x.id; sel = { main: x.main, sub: x.sub }; qMedia = x.media.slice(); qRel = [];
  $('qTitle').value = x.title; $('qText').value = x.question; $('qDate').value = '';
  drawCats(); drawThumbs(); drawRel();
  $('editing').innerHTML = '正在修改您的提問　<button class="btn ghost small" onclick="clearForm()">不修改，關閉</button>'; $('editing').classList.remove('hide');
  $('sendBtn').textContent = '儲存修改';
  showTab('a-new'); scrollTo(0, 0);
}
function withdraw(id) {
  if (!confirm('確定撤回這則提問嗎？')) return;
  run('apiAskWithdraw', [T, id], function () { toast('已撤回'); load(); });
}
$('siteHome').href = CFG.siteUrl;
$('qFiles').onchange = function () { addFiles(this.files); this.value = ''; };
$('relQ').oninput = searchRel; $('relQ').onfocus = searchRel;
$('sendBtn').onclick = send;
$('clearBtn').onclick = function () { if (($('qText').value || qMedia.length) && !confirm('要清空嗎？')) return; clearForm(); };
load();
