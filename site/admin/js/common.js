// 管理頁共用：登入、切換分頁、呼叫伺服器、提示訊息、上傳檔案
// （2.0 起管理頁放在網站上，google.script.run 由 js/gas.js 轉成呼叫 Apps Script 網址）
var PIN = '', WHO = '';
function $(i) { return document.getElementById(i); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function run(fn, args, ok, fail) {
  var r = google.script.run.withSuccessHandler(ok || function () {}).withFailureHandler(function (e) { (fail || function (m) { toast('⚠ ' + m, true); })(e && e.message ? e.message : String(e)); });
  r[fn].apply(r, args);
}
function call(fn) { var args = [].slice.call(arguments, 1); return new Promise(function (res, rej) { run(fn, args, res, rej); }); }
function toast(m, long) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, long ? 5000 : 2600); }
function fmt(t) { if (!t) return ''; var d = new Date(new Date(t).getTime() + 8 * 3600000).toISOString(); return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16); }
function ymd(t) { return t ? new Date(new Date(t).getTime() + 8 * 3600000).toISOString().slice(0, 10) : ''; }
function todayYmd() { return ymd(new Date()); }
function msg(id, text, ok) { $(id).innerHTML = text ? '<div class="msg ' + (ok === false ? 'err' : 'ok') + '">' + text + '</div>' : ''; }

// ---------- 分頁 ----------
var onTab = {};
function showMod(m) {
  [].forEach.call(document.querySelectorAll('.mod'), function (b) { b.classList.toggle('on', b.getAttribute('data-mod') === m); });
  var box = m === 'rep' ? 'lunch' : m;   // 「👥 家代」和「🍱 試菜」共用同一個畫面，分頁不同
  ['home', 'board', 'issue', 'lunch', 'set'].forEach(function (k) { $('mod-' + k).classList.toggle('hide', k !== box); });
  try { sessionStorage.setItem('dmMod', m); } catch (e) {}   // 重新整理會留在原本的地方；下次重新打開則從首頁開始
  if (box === 'lunch') { if (window.LUNCH_ADMIN) LUNCH_ADMIN.show(m); return; }
  var cur = document.querySelector('#mod-' + m + ' .tab.on');
  if (cur) showTab(cur.getAttribute('data-tab'));
}
function showTab(id) {
  var mod = $(id).parentNode;
  [].forEach.call(mod.querySelectorAll('.tab'), function (b) {
    var t = b.getAttribute('data-tab'); b.classList.toggle('on', t === id); $(t).classList.toggle('hide', t !== id);
  });
  if (onTab[id]) onTab[id]();
}
document.addEventListener('click', function (e) {
  if (e.target.closest('[data-go-issue]')) { showMod('issue'); scrollTo(0, 0); return; }
  var g = e.target.closest('[data-goto]'); if (g) { goTo(g.getAttribute('data-goto')); return; }
  var b = e.target.closest('[data-mod]'); if (b) { showMod(b.getAttribute('data-mod')); return; }
  var t = e.target.closest('[data-tab]'); if (t) showTab(t.getAttribute('data-tab'));
});

// 一次跳到某個項目的某個分頁，例如 goTo('lunch/pend')、goTo('issue/i-pend')
function goTo(path) {
  var p = path.split('/'), m = p[0], t = p[1];
  if (t === 'b-pend') { bStatus = '待審'; bSource = ''; t = 'b-list'; } else if (t === 'b-list') bStatus = '';
  if (t && (m === 'lunch' || m === 'rep') && window.LUNCH_ADMIN) LUNCH_ADMIN.open(m, t);
  showMod(m); if (t && m !== 'lunch' && m !== 'rep') showTab(t);
  scrollTo(0, 0);
}

// ---------- 登入 ----------
function login() {
  PIN = $('pin').value.trim(); WHO = $('who').value.trim();
  if (!WHO) { msg('loginMsg', '請填你的稱呼，操作紀錄會記下是誰改的', false); return; }
  msg('loginMsg', '登入中…');
  run('apiLogin', [PIN], function () {
    try { localStorage.setItem('dmPin', PIN); localStorage.setItem('dmWho', WHO); } catch (e) {}
    window.WHO = WHO; msg('loginMsg', '');
    $('login').classList.add('hide'); $('app').classList.remove('hide'); $('mods').classList.remove('hide');
    run('apiSheetUrl', [PIN], function (u) { var a = $('siteLink'); a.href = u; a.style.display = 'inline-block'; });
    if (window.LUNCH_ADMIN) LUNCH_ADMIN.start(PIN).then(function () { var mm = sessionStorage.getItem('dmMod'); if (mm === 'lunch' || mm === 'rep') LUNCH_ADMIN.show(mm); })
      .catch(function (e) { $('lunchErr').textContent = '⚠️ 試菜資料讀取失敗：' + e.message; });
    var m = 'home'; try { m = sessionStorage.getItem('dmMod') || 'home'; } catch (e) {}
    showMod(m);
    refreshPending();
  }, function (m) { msg('loginMsg', esc(m), false); });
}
function initPin() {
  var a = $('newPin').value.trim(), b = $('newPin2').value.trim();
  if (a !== b) { msg('initMsg', '兩次輸入的密碼不一樣', false); return; }
  msg('initMsg', '設定中，第一次大約需要 10 秒…');
  run('apiInit', [a], function (r) {
    msg('initMsg', '設定完成！試算表已建立：<a href="' + esc(r.sheetUrl) + '" target="_blank">打開試算表</a>');
    $('pin').value = a;
    setTimeout(function () { $('init').classList.add('hide'); $('login').classList.remove('hide'); }, 1500);
  }, function (m) { msg('initMsg', esc(m), false); });
}
// 試菜待審數（由試菜後台算好後呼叫）
window.setLunchBadge = function (n) { var b = $('lunchN'); if (b) { b.textContent = n; b.classList.toggle('hide', !n); } };
function refreshPending() {
  run('apiIssueList', [PIN], function (r) {
    window.ISSUES = r.issues;
    var n = r.issues.filter(function (x) { return x.status === '待審核' && !x.deleted; }).length;
    ['pendN', 'pendN2'].forEach(function (id) { $(id).textContent = n; $(id).classList.toggle('hide', !n); });
    if (window.drawHome) drawHome();
  }, function () {});
}

// ---------- 上傳檔案（一次一個，避免超過單次大小限制） ----------
function uploadFiles(files, fnName, extraArgs, onEach, maxMb) {
  var list = [].slice.call(files || []);
  return new Promise(function (resolve) {
    var out = [];
    (function next() {
      var f = list.shift();
      if (!f) { resolve(out); return; }
      if (f.size > (maxMb || 48) * 1024 * 1024) { toast(f.name + ' 超過 ' + (maxMb || 48) + 'MB，請改貼連結', true); next(); return; }
      var ph = { id: '', type: /^image/.test(f.type) ? 'image' : /^video/.test(f.type) ? 'video' : 'file', name: '上傳中…' };
      if (onEach) onEach('start', ph);
      var rd = new FileReader();
      rd.onload = function () {
        var b64 = String(rd.result).split(',')[1];
        run(fnName, extraArgs.concat([f.name, f.type || 'application/octet-stream', b64]), function (m) { out.push(m); if (onEach) onEach('done', ph, m); next(); },
          function (e) { if (onEach) onEach('fail', ph); toast('上傳失敗：' + e, true); next(); });
      };
      rd.readAsDataURL(f);
    })();
  });
}
function thumbHtml(m, i, removable, rmFn) {
  var ext = ((m.name || '').match(/\.(\w+)$/) || ['', ''])[1].toUpperCase();
  var inner = m.type === 'image' && m.id ? '<img src="https://drive.google.com/thumbnail?id=' + esc(m.id) + '&sz=w200" alt="">'
    : '<span><b style="font-size:14px;color:#3f7ddb">' + (m.type === 'video' ? '影片' : (ext || '附件')) + '</b><br>' + esc((m.name || '').replace(/\.\w+$/, '').slice(0, 14)) + '</span>';
  return '<div class="th">' + inner + (removable ? '<button aria-label="移除" onclick="' + (rmFn || 'rmMedia') + '(' + i + ')">×</button>' : '') + '</div>';
}

function logout() {
  try { localStorage.removeItem('dmPin'); } catch (e) {}
  location.reload();
}
function start() {
  $('siteHome').href = CFG.siteUrl || './';
  $('logoutBtn').onclick = logout;
  run('apiConfig', [], function (c) {
    Object.assign(CFG, c);
    var front = (window.CONFIG || {}).VERSION;
    if (c.version !== front) { var w = $('verWarn'); w.textContent = '⚠️ Apps Script 是 ' + c.version + ' 版、網站是 ' + front + ' 版，部分功能可能不正常。請把最新的 Code.gs 貼進 Apps Script 並部署為「新版本」。'; w.classList.remove('hide'); }
  }, function () {});
  $('loginBtn').onclick = login;
  $('initBtn').onclick = initPin;
  $('pin').addEventListener('keydown', function (e) { if (e.key === 'Enter') login(); });
  try { $('pin').value = localStorage.getItem('dmPin') || ''; $('who').value = localStorage.getItem('dmWho') || ''; } catch (e) {}
  if (typeof homeInit === 'function') homeInit();
  if (typeof boardInit === 'function') boardInit();
  if (typeof importInit === 'function') importInit();
  if (typeof issuesInit === 'function') issuesInit();
  if (typeof settingsInit === 'function') settingsInit();
  run('apiStatus', [], function (st) {
    if (!st.ready) $('init').classList.remove('hide');
    else { $('login').classList.remove('hide'); if ($('pin').value && $('who').value) login(); }
  }, function (m) { $('login').classList.remove('hide'); msg('loginMsg', '目前連不到後台資料。請先檢查網路、過幾分鐘再試一次；一直不行的話，請負責網站的幹部看交接資料。<details><summary>給負責網站的人</summary>' + esc(m) + '<br>請確認 js/config.js 的網址，以及 Apps Script 已部署為「所有人」可存取。</details>', false); });
}
