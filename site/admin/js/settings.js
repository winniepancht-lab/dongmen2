// 網站設定：相關連結、製作資訊、更新方式、手機推播、操作紀錄
// （家代名冊與 QR Code 在「👥 家代」，試菜與提問共用同一個個人連結）
(function () {
  var LINKS = [], ST = null;
  window.settingsInit = function () {
    onTab['s-links'] = function () { loadLinks(); loadSettings(); };
    onTab['s-update'] = loadSettings;
    onTab['s-push'] = loadPush;
    onTab['s-line'] = function () { lineLoad(); };
    onTab['s-more'] = function () { showLog('logBox'); };
  };

  // ---------- 網站連結 ----------
  function loadLinks() { run('apiLinks', [PIN], function (l) { LINKS = l; drawLinks(); }); }
  function drawLinks() {
    $('linksList').innerHTML = LINKS.map(function (l, i) {
      return '<details class="card lk"' + (l.url || l.name ? '' : ' open') + '><summary><b>' + esc(l.name || '（新連結）') + '</b> ' + (l.on && l.url ? '<span class="pubp">顯示中</span>' : '<span class="privp">' + (l.url ? '沒有顯示' : '沒填網址，不會顯示') + '</span>') + '</summary><div class="grid2"><div><label>名稱</label><input type="text" data-i="' + i + '" data-k="name" value="' + esc(l.name) + '"></div><div><label>網址</label><input type="text" data-i="' + i + '" data-k="url" value="' + esc(l.url) + '" placeholder="https://"></div></div>' +
        '<label>說明</label><input type="text" data-i="' + i + '" data-k="note" value="' + esc(l.note) + '">' +
        '<div class="row" style="margin-top:10px;align-items:center"><label class="chk" style="margin:0"><input type="checkbox" data-i="' + i + '" data-k="on"' + (l.on ? ' checked' : '') + '> 顯示在網站</label>' +
        '<button class="btn ghost small" onclick="moveLink(' + i + ',-1)" aria-label="往上">↑</button><button class="btn ghost small" onclick="moveLink(' + i + ',1)" aria-label="往下">↓</button><button class="btn danger small" onclick="rmLink(' + i + ')">刪除</button></div></details>';
    }).join('');
    [].forEach.call($('linksList').querySelectorAll('[data-k]'), function (el) {
      el.oninput = el.onchange = function () { var l = LINKS[Number(el.getAttribute('data-i'))], k = el.getAttribute('data-k'); l[k] = k === 'on' ? el.checked : el.value; };
    });
  }
  window.addLink = function () { LINKS.push({ name: '', url: '', note: '', on: true }); drawLinks(); };
  window.rmLink = function (i) { if ((LINKS[i].name || LINKS[i].url) && !confirm('刪除「' + (LINKS[i].name || LINKS[i].url) + '」這個連結？\n（按「儲存連結」後才會真的從網站拿掉）')) return; LINKS.splice(i, 1); drawLinks(); };
  window.moveLink = function (i, d) { var j = i + d; if (j < 0 || j >= LINKS.length) return; var t = LINKS[i]; LINKS[i] = LINKS[j]; LINKS[j] = t; drawLinks(); };
  window.saveLinks = function () { run('apiLinksSave', [PIN, LINKS, WHO], function () { toast('已儲存，網站重新整理就看得到'); loadLinks(); }); };
  window.saveCredit = function () {
    run('apiSettingsSave', [PIN, { credit: $('credit').value, contact: $('contact').value }, WHO], function (s) { ST = s; toast('已儲存，網站重新整理就看得到'); });
  };

  // ---------- 更新方式 ----------
  function loadSettings() {
    run('apiSettings', [PIN], function (s) {
      ST = s;
      if ($('credit')) { $('credit').value = s.credit; $('contact').value = s.contact; }
      $('ghBox').open = !s.hasToken;
      $('updHours').value = String(s.updateHours);
      $('ghRepo').value = s.repo || 'winniepancht-lab/dongmen2';
      $('ghState').innerHTML = s.hasToken ? '<span class="pubp">已設定</span>' + (s.lastRun ? '最後一次：' + esc(fmt(s.lastRun)) + '（' + esc(s.lastResult === 'ok' ? '成功' : s.lastResult) + '）' : '') : '<span class="privp">還沒設定</span>';
      $('updNowBtn').disabled = !s.hasToken;
      $('verInfo').textContent = 'Apps Script ' + s.version + '・網站 ' + ((window.CONFIG || {}).VERSION || '?');
      $('sheetLink').href = s.sheetUrl;
      fetch(CFG.siteUrl + 'data/items.json?t=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
        $('lastBuild').textContent = fmt(d.updatedAt) + '（' + Object.keys(d.sources || {}).map(function (k) { var x = d.sources[k]; return x.name + (x.state === 'ok' ? ' ✓' : x.state === 'skipped' ? ' －' : ' ✗'); }).join('、') + '）';
      }).catch(function () { $('lastBuild').textContent = '讀不到'; });
    });
  }
  window.saveUpdate = function () {
    run('apiSettingsSave', [PIN, { updateHours: Number($('updHours').value) }, WHO], function (s) {
      ST = s; toast(s.updateHours ? '已設定：每 ' + (s.updateHours >= 24 ? '天早上 6 點' : s.updateHours + ' 小時') + '整理一次' : '已關閉定時整理（GitHub 仍會每小時自己跑一次，但可能延遲）');
      if (s.updateHours && !s.hasToken) toast('提醒：還沒設定 GitHub 權杖，定時整理要設定後才會生效', true);
    });
  };
  window.saveGitHub = function () {
    var repo = $('ghRepo').value.trim(), tok = $('ghToken').value.trim();
    if (!tok && !(ST && ST.hasToken)) { toast('請貼上權杖'); return; }
    msg('ghMsg', '儲存並測試中…');
    run('apiGitHubSave', [PIN, repo, tok, WHO], function (r) {
      $('ghToken').value = '';
      msg('ghMsg', r.ok ? '設定完成，已觸發一次整理，約 1～2 分鐘後網站更新。' : '已儲存，但測試失敗：' + esc(r.settings.lastResult), r.ok);
      loadSettings();
    }, function (e) { msg('ghMsg', esc(e), false); });
  };
  window.updateNow = function () {
    $('updNowBtn').disabled = true;
    run('apiUpdateNow', [PIN, WHO], function (r) {
      $('updNowBtn').disabled = false;
      toast(r.ok ? '已開始整理，約 1～2 分鐘後網站更新學校、家長會網站的公告' : '沒有成功：' + r.reason, !r.ok);
      loadSettings();
    }, function (e) { $('updNowBtn').disabled = false; toast(e, true); });
  };

  // ---------- 手機推播 ----------
  function loadPush() {
    run('apiPushStatus', [PIN], function (s) {
      $('pushState').innerHTML = s.ready ? '<span class="pubp">已啟用</span>目前 ' + s.subs + ' 個裝置訂閱（家長會 ' + (s.byScope.pa || 0) + '、學校 ' + (s.byScope.school || 0) + '）' : '<span class="privp">還沒啟用</span>';
      $('pushKeyBox').classList.toggle('hide', !s.ready);
      $('pushKey').value = s.pushKey || '';
      $('pushSetupBtn').textContent = s.ready ? '重新產生金鑰（舊的訂閱會失效）' : '啟用手機推播';
    });
  }
  var b64u = function (buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  window.pushSetup = async function () {
    if ($('pushKeyBox').classList.contains('hide') === false && !confirm('重新產生金鑰後，所有家長都要重新按「開啟通知」。確定嗎？')) return;
    try {
      var kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      var pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
      run('apiPushSetup', [PIN, pub, jwk.d, WHO], function () { toast('推播金鑰已產生'); loadPush(); });
    } catch (e) { toast('這個瀏覽器不能產生金鑰，請改用電腦版 Chrome', true); }
  };
  // ---------- LINE 小幫手 ----------
  var LN = null, ROLE = { lunch: '試菜群（整理試菜回報）', board: '家代群（記錄幹部布達）', '': '不處理' };
  window.lineLoad = function (e) { run('apiLine', [PIN], function (l) { drawLine(l); if (e) toast('已重新整理：' + (l.groups || []).filter(function (g) { return !g.left; }).length + ' 個群組'); }); };
  window.lineAuto = function (on) { run('apiLineAuto', [PIN, !!on, WHO], function (r) { toast(on ? '已設定：對得到名冊就直接上線' : '已設定：一律先待審'); drawLine(r); }); };
  window.lineCheck = function (fix) {
    var hook = $('lnHook').value; if (!hook) { toast('先完成第 1 步', true); return; }
    $('lnCheck').innerHTML = '<p class="meta">檢查中…（約 5 秒）</p>';
    run('apiLineCheck', [PIN, hook, !!fix, WHO], function (r) {
      var ok = '✅ ', no = '❌ ', rows = [];
      rows.push((r.same ? ok + 'LINE 上的 Webhook 網址正確' : no + 'LINE 上的 Webhook 網址跟這裡不一樣' + (r.endpoint ? '（目前是另一個網址）' : '（還沒填）') + '，請按「自動填到 LINE 並檢查」'));
      rows.push(r.active ? ok + '「Use webhook」已開啟' : no + '「Use webhook」沒開：到 LINE Developers Console →「Messaging API」分頁 → Webhook settings 打開它');
      rows.push(r.reached ? ok + 'LINE 送來的測試已收到，連線正常' + (r.test && r.test.statusCode == 302 ? '（LINE 那邊顯示 302 是 Apps Script 的正常現象，可以忽略）' : '') : no + 'LINE 的測試沒有送到這裡' + (r.test && r.test.reason ? '（LINE 回報：' + esc(String(r.test.reason)) + (r.test.statusCode ? ' ' + r.test.statusCode : '') + '）' : '') + '。請確認 Apps Script 部署的「誰可以存取」是「所有人」');
      $('lnCheck').innerHTML = '<div class="qbox">' + rows.join('<br>') + (r.same && r.active && r.reached ? '<br><b>都正常了！</b>到試菜群傳一句話，再按下面的「重新整理」，群組就會出現。' : '') + '</div>';
      drawLine(r.line);
    }, function (m) { $('lnCheck').innerHTML = '<p class="er">' + esc(m) + '</p>'; });
  };
  function drawLine(l) {
    LN = l; var s = l.stat || {};
    $('lnState').innerHTML = (l.hasToken && l.hasSecret ? '<span class="pubp">金鑰已設定</span>' : '<span class="pubn">還沒設定金鑰</span>') +
      (s.last ? '　最後收到訊息：' + esc(fmt(Date.parse(s.last))) : '　還沒收到任何訊息') + (s.lastRec ? '<br>最後整理的試菜：' + esc(s.lastRec) : '') + (s.lastMenu ? '<br>教育部菜單：' + esc(s.lastMenu) : '') + (s.lastErr ? '<br><span class="er">最近的錯誤：' + esc(s.lastErr) + '</span>' : '');
    if (!drawLine.done) { drawLine.done = 1; $('lnKeys').open = !(l.hasToken && l.hasSecret); $('lnWeb').open = !(l.hasToken && l.hasSecret && s.last); }
    $('lnHook').value = l.key ? CONFIG.GAS_URL + '?key=' + l.key : '';
    $('lnAuto').checked = l.autoLunch !== false;
    var gs = (l.groups || []).filter(function (g) { return !g.left; });
    $('lnGroups').innerHTML = gs.length ? gs.map(function (g) {
      return '<div class="row" style="align-items:center;justify-content:space-between;border-top:1px solid #eee;padding:8px 0"><b>' + esc(g.name || '（群組名稱讀取中）') + '</b>' +
        '<select data-lg="' + esc(g.id) + '" style="width:auto">' + Object.keys(ROLE).map(function (k) { return '<option value="' + k + '"' + (g.role === k ? ' selected' : '') + '>' + ROLE[k] + '</option>'; }).join('') + '</select></div>';
    }).join('') : '<p class="meta">還沒有群組。完成 1、2 步後，把小幫手邀進試菜群，再按「重新整理」。</p>';
    [].forEach.call($('lnGroups').querySelectorAll('[data-lg]'), function (el) {
      el.onchange = function () { run('apiLineGroup', [PIN, el.getAttribute('data-lg'), el.value, WHO], function (r) { toast('已設定為「' + ROLE[el.value] + '」'); drawLine(r); }); };
    });
  }
  window.lineSave = function () {
    var t = $('lnToken').value.trim(), s = $('lnSecret').value.trim();
    if (!t && !s && !(LN && LN.hasToken)) { toast('請先貼上 Channel access token 和 Channel secret', true); return; }
    run('apiLineSave', [PIN, { token: t, secret: s }, WHO], function (r) { $('lnToken').value = ''; $('lnSecret').value = ''; toast('✅ 已儲存' + (r.bot ? '，連上「' + r.bot + '」' : '') + '。下一步：按第 2 步的「自動填到 LINE 並檢查」', true); drawLine(r); });
  };
  window.lineCopy = function () { var v = $('lnHook').value; if (!v) { toast('先完成第 1 步', true); return; } navigator.clipboard.writeText(v).then(function () { toast('已複製 Webhook 網址'); }, function () { $('lnHook').select(); }); };
  window.lineKeyReset = function () { if (!confirm('換新網址後，舊網址立刻失效，換好後要再按一次「自動填到 LINE 並檢查」才會繼續收訊息。確定嗎？')) return; run('apiLineKeyReset', [PIN, WHO], function (r) { drawLine(r); toast('已換新網址，請再按一次「自動填到 LINE 並檢查」', true); }); };
  window.copyPushKey = function () { navigator.clipboard.writeText($('pushKey').value).then(function () { toast('已複製'); }); };
})();
