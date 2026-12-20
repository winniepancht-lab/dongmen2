// 網站設定：相關連結、製作資訊、更新方式、手機推播、操作紀錄
// （家代名冊與 QR Code 在「🍱 試菜 → ⚙️ QR 與設定」，試菜與提問共用同一個個人連結）
(function () {
  var LINKS = [], ST = null;
  window.settingsInit = function () {
    onTab['s-links'] = function () { loadLinks(); loadSettings(); };
    onTab['s-update'] = loadSettings;
    onTab['s-push'] = loadPush;
  };

  // ---------- 網站連結 ----------
  function loadLinks() { run('apiLinks', [PIN], function (l) { LINKS = l; drawLinks(); }); }
  function drawLinks() {
    $('linksList').innerHTML = LINKS.map(function (l, i) {
      return '<div class="card"><div class="grid2"><div><label>名稱</label><input type="text" data-i="' + i + '" data-k="name" value="' + esc(l.name) + '"></div><div><label>網址</label><input type="text" data-i="' + i + '" data-k="url" value="' + esc(l.url) + '" placeholder="https://"></div></div>' +
        '<label>說明</label><input type="text" data-i="' + i + '" data-k="note" value="' + esc(l.note) + '">' +
        '<div class="row" style="margin-top:10px;align-items:center"><label class="chk" style="margin:0"><input type="checkbox" data-i="' + i + '" data-k="on"' + (l.on ? ' checked' : '') + '> 顯示在網站</label>' +
        '<button class="btn ghost small" onclick="moveLink(' + i + ',-1)" aria-label="往上">↑</button><button class="btn ghost small" onclick="moveLink(' + i + ',1)" aria-label="往下">↓</button><button class="btn danger small" onclick="rmLink(' + i + ')">刪除</button></div></div>';
    }).join('');
    [].forEach.call($('linksList').querySelectorAll('[data-k]'), function (el) {
      el.oninput = el.onchange = function () { var l = LINKS[Number(el.getAttribute('data-i'))], k = el.getAttribute('data-k'); l[k] = k === 'on' ? el.checked : el.value; };
    });
  }
  window.addLink = function () { LINKS.push({ name: '', url: '', note: '', on: true }); drawLinks(); };
  window.rmLink = function (i) { LINKS.splice(i, 1); drawLinks(); };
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
  window.copyPushKey = function () { navigator.clipboard.writeText($('pushKey').value).then(function () { toast('已複製'); }); };
})();
