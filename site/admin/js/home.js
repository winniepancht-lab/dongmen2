// 後台首頁：今天要處理什麼、系統狀況；使用說明與交接清單的內容寫在 admin.html
(function () {
  var boards = null, sys = null, built = null, asked = false;
  window.homeInit = function () {
    onTab['h-today'] = load;
    onTab['h-hand'] = function () { if (sys) $('handSheet').href = sys.sheetUrl; };
    var done = {}; try { done = JSON.parse(localStorage.getItem('dmHand') || '{}'); } catch (e) {}
    var boxes = [].slice.call(document.querySelectorAll('[data-hand]'));
    var save = function () { boxes.forEach(function (b) { done[b.getAttribute('data-hand')] = b.checked; }); try { localStorage.setItem('dmHand', JSON.stringify(done)); } catch (e) {} };
    boxes.forEach(function (b) { b.checked = !!done[b.getAttribute('data-hand')]; b.onchange = save; });
    $('handClear').onclick = function () { boxes.forEach(function (b) { b.checked = false; }); save(); };
  };
  function load() {
    drawHome();
    run('apiList', [PIN], function (r) { boards = r.filter(function (x) { return x.status === '待審'; }).length; drawHome(); }, function () {});
    run('apiSettings', [PIN], function (s) { sys = s; $('handSheet').href = s.sheetUrl; drawHome(); }, function () {});
    if (asked) refreshPending(); asked = true;   // 登入時已經讀過一次提問，之後回到首頁才重讀
    fetch(CFG.siteUrl + 'data/items.json?t=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) { built = d; drawHome(); }).catch(function () {});
  }
  function todo(n, icon, label, note, go) {
    return '<button class="todo' + (n ? ' on' : '') + '" data-goto="' + go + '"><span class="ti">' + icon + '</span><span class="tt"><b>' + label + '</b><small>' + note + '</small></span><span class="tn">' + (n === null ? '…' : n || '✓') + '</span></button>';
  }
  function dot(ok, t) { return '<li class="' + (ok ? 'good' : 'bad') + '">' + (ok ? '✅ ' : '⚠️ ') + t + '</li>'; }
  window.drawHome = function () {
    if (!$('hTodo') || !PIN) return;
    var L = window.LUNCH_ADMIN && LUNCH_ADMIN.S && LUNCH_ADMIN.S(), iss = window.ISSUES;
    var ni = iss ? iss.filter(function (x) { return x.status === '待審核' && !x.deleted; }).length : null;
    var nl = L ? L.records.filter(function (r) { return r['狀態'] === '待審'; }).length : null;
    var duty = L ? L.schedule.filter(function (x) { return x.d === L.today; }) : [];
    var left = duty.filter(function (x) { return LUNCH_ADMIN.stOf(x.n, L.today) === 'today'; }).length;
    var total = (ni || 0) + (nl || 0) + (boards || 0), ready = ni !== null && nl !== null && boards !== null;
    $('hTodo').innerHTML = '<p class="hsum">' + (!ready ? '讀取中…' : total ? '有 <b>' + total + '</b> 件事等你處理' : '🎉 目前都處理完了') + '</p>' +
      todo(ni, '💬', '家代提問', ni ? ni + ' 則提問還沒處理' : '沒有待處理的提問', 'issue/i-pend') +
      todo(nl, '🍱', '試菜紀錄', nl ? nl + ' 筆等你核可才會上線' : '沒有待審核的紀錄', 'lunch/pend') +
      todo(boards, '📢', '公告', boards ? boards + ' 則待審，還沒公開' : '沒有待審的公告', 'board/b-pend') +
      (L ? '<p class="meta" style="margin:8px 4px 0">' + (duty.length ? '今天輪值試菜 ' + duty.length + ' 位' + (left ? '，還有 ' + left + ' 位沒填' : '，都填好了') : '今天沒有排試菜') + '。<button class="linkb" data-goto="lunch/day">看每日輪值</button></p>' : '');
    if (!sys) return;
    var front = (window.CONFIG || {}).VERSION, h = [], old = built && built.updatedAt ? (Date.now() - new Date(built.updatedAt).getTime()) / 3600000 : 0;
    if (sys.version !== front) h.push(dot(false, '後台程式要更新：請負責網站的人把最新的 Code.gs 貼進 Apps Script，並部署成「新版本」。'));
    if (built) h.push(dot(old < 30, '學校公告最後更新：' + esc(fmt(built.updatedAt)) + (old < 30 ? '' : '，已經超過一天沒有更新，請到「設定 → 公告更新」按「立即更新」')));
    if (sys.lastRun && sys.lastResult !== 'ok') h.push(dot(false, '上次通知網站更新沒有成功，常見原因是 GitHub 權杖過期。<button class="linkb" data-goto="set/s-update">去更換</button>'));
    else if (!sys.hasToken) h.push(dot(false, '還沒設定 GitHub 權杖，「立即更新」不能用；公告仍會自動更新，只是比較慢。<button class="linkb" data-goto="set/s-update">去設定</button>'));
    if (!h.some(function (x) { return x.indexOf('bad') > 0; })) h.unshift(dot(true, '一切正常'));
    $('hSys').innerHTML = '<ul class="hsys">' + h.join('') + '</ul>';
  };
})();
