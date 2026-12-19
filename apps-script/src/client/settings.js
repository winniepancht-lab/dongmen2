// 設定：家代名冊與個人提問連結（QR Code）、網站相關連結、其他
(function () {
  var R = [], EXEC = '', LINKS = [];
  window.settingsInit = function () {
    onTab['s-roster'] = loadRoster;
    onTab['s-links'] = loadLinks;
    $('rq').oninput = drawRoster;
  };
  function linkOf(r) { return EXEC + '?t=' + r.token; }
  function invite(r) {
    return '【東門資訊站・家代提問】\n' + r.cls + ' ' + r.name + ' 家代您好：\n這是您專屬的提問連結，有學校或家長會的問題可以從這裡提問，也能查看處理進度與回覆。\n' + linkOf(r) + '\n（這個連結等同您的身分，請不要轉傳給別人）';
  }
  function loadRoster() {
    $('rosterList').innerHTML = '<p class="meta">讀取中…</p>';
    Promise.all([call('apiRoster', PIN), EXEC ? Promise.resolve(EXEC) : call('apiExecUrl', PIN)]).then(function (a) { R = a[0]; EXEC = a[1]; drawRoster(); }).catch(function (e) { toast(e, true); });
  }
  function drawRoster() {
    var q = ($('rq').value || '').trim();
    if (!R.length) { var dt = document.querySelector('#s-roster details'); if (dt) dt.open = true; }
    var l = R.filter(function (r) { return !q || (r.cls + ' ' + r.name).indexOf(q) >= 0; });
    $('rCount').textContent = '共 ' + R.length + ' 位（啟用 ' + R.filter(function (r) { return r.on; }).length + ' 位）' + (q ? '，符合 ' + l.length + ' 位' : '');
    $('rosterList').innerHTML = l.length ? '<div class="card" style="padding:8px 12px"><div class="tblwrap"><table class="tbl"><thead><tr><th><input type="checkbox" id="rAll" aria-label="全選"></th><th>班級</th><th>姓名</th><th>提問</th><th>最近使用</th><th></th></tr></thead><tbody>' +
      l.map(function (r) {
        var n = esc(r.name);
        return '<tr' + (r.on ? '' : ' style="opacity:.5"') + '><td><input type="checkbox" class="rsel" value="' + n + '" aria-label="選取 ' + n + '"></td><td>' + esc(r.cls) + '</td><td>' + n + (r.on ? '' : '（停用）') + '</td><td>' + r.asks + '</td><td>' + esc(fmt(r.lastUsed)) + '</td>' +
          '<td style="white-space:nowrap"><button class="btn ghost small" onclick="rosterQr(\'' + n + '\')">連結／QR</button> <button class="btn ghost small" onclick="rosterMore(\'' + n + '\')">更多</button></td></tr>';
      }).join('') + '</tbody></table></div></div>' : '<div class="card"><p class="meta" style="margin:0">還沒有家代。請先在上方「匯入或新增家代」貼上名冊。</p></div>';
    if ($('rAll')) $('rAll').onchange = function () { var v = this.checked; [].forEach.call(document.querySelectorAll('.rsel'), function (c) { c.checked = v; }); };
  }
  function selected() { var names = [].map.call(document.querySelectorAll('.rsel:checked'), function (c) { return c.value; }); return R.filter(function (r) { return names.indexOf(r.name) >= 0 && r.on; }); }

  window.importRoster = function () {
    var lines = $('rosterText').value.split(/\n+/).map(function (l) {
      var m = l.trim().match(/^([1-6]\d{2})\s*[,，\t ]\s*(.+)$/) || l.trim().match(/^(.+?)\s*[,，\t ]\s*([1-6]\d{2})$/);
      if (!m) return null;
      return /^[1-6]\d{2}$/.test(m[1]) ? { cls: m[1], name: m[2].trim() } : { cls: m[2], name: m[1].trim() };
    }).filter(Boolean);
    if (!lines.length) { toast('格式看不懂，請一行一位：班級 姓名（例如 102 王小明）', true); return; }
    var mode = $('rosterMode').value;
    if (mode === 'replace' && !confirm('名冊會以這 ' + lines.length + ' 位為準，沒列到的家代會被停用（連結失效）。確定嗎？')) return;
    run('apiRosterImport', [PIN, lines, mode, WHO], function (r) { toast('新增 ' + r.added + ' 位、更新 ' + r.updated + ' 位' + (r.off ? '、停用 ' + r.off + ' 位' : '')); $('rosterText').value = ''; loadRoster(); });
  };
  window.resetAll = function () {
    if (!confirm('全部家代都換新連結？\n舊的 QR Code 與連結會全部失效，需要重新發給每一位家代。')) return;
    run('apiRosterAction', [PIN, '', 'resetAll', WHO, {}], function () { toast('已全部換新，請重新發送連結'); loadRoster(); });
  };
  window.rosterMore = function (name) {
    var r = R.filter(function (x) { return x.name === name; })[0];
    var act = function (a, label, cls) { return '<button class="btn ' + (cls || 'ghost') + '" data-a="' + a + '">' + label + '</button>'; };
    $('qrTitle').textContent = r.cls + ' ' + r.name;
    $('qrBody').innerHTML = '<p class="meta">提問 ' + r.asks + ' 則・最近使用 ' + esc(fmt(r.lastUsed) || '還沒用過') + '</p>' +
      '<div class="grid2"><div><label for="rnCls">班級</label><input id="rnCls" type="text" value="' + esc(r.cls) + '"></div><div><label for="rnName">姓名</label><input id="rnName" type="text" value="' + esc(r.name) + '"></div></div>' +
      '<div class="acts">' + act('rename', '儲存修改', 'primary') + act('reset', '換新連結（舊 QR 失效）') + act(r.on ? 'off' : 'on', r.on ? '停用' : '啟用') + act('delete', '刪除', 'danger') + '</div>';
    $('qrSheetBox').classList.remove('hide');
    [].forEach.call($('qrBody').querySelectorAll('[data-a]'), function (b) {
      b.onclick = function () {
        var a = b.getAttribute('data-a');
        if (a === 'reset' && !confirm('換新連結後，' + name + ' 手上的舊 QR 會失效，要重新發給他。確定嗎？')) return;
        if (a === 'delete' && !confirm('刪除 ' + name + '？他的提問紀錄會保留。')) return;
        run('apiRosterAction', [PIN, name, a, WHO, { name: $('rnName').value, cls: $('rnCls').value }], function () {
          toast({ rename: '已修改', reset: '已換新連結', on: '已啟用', off: '已停用', delete: '已刪除' }[a]);
          $('qrSheetBox').classList.add('hide'); loadRoster();
          if (a === 'reset') setTimeout(function () { rosterQr(name); }, 1200);
        });
      };
    });
  };

  // ---------- QR 圖卡 ----------
  function qrCard(r) {
    var W = 560, c = document.createElement('canvas'), x = c.getContext('2d'), q = QR.make(linkOf(r)), px = Math.floor(400 / (q.size + 8)), qs = (q.size + 8) * px, H = 130 + qs + 150;
    var F = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
    c.width = W; c.height = H;
    x.fillStyle = '#FBF6EE'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#136F63'; x.fillRect(0, 0, W, 10);
    x.textAlign = 'center'; x.fillStyle = '#2B2622'; x.font = '700 34px ' + F; x.fillText('東門資訊站・家代提問', W / 2, 62);
    x.fillStyle = '#6E655C'; x.font = '400 20px ' + F; x.fillText('掃描 QR Code 提問、查看回覆', W / 2, 98);
    QR.draw(x, q, (W - qs) / 2, 116, px);
    x.fillStyle = '#2B2622'; x.font = '700 32px ' + F; x.fillText(r.cls + '　' + r.name, W / 2, 116 + qs + 52);
    x.fillStyle = '#B4500C'; x.font = '400 18px ' + F; x.fillText('這是您專屬的連結，請勿轉傳', W / 2, 116 + qs + 92);
    return c;
  }
  window.rosterQr = function (name) {
    var r = R.filter(function (x) { return x.name === name; })[0];
    var c = qrCard(r), url = c.toDataURL('image/png');
    $('qrTitle').textContent = r.cls + ' ' + r.name + ' 的提問連結';
    $('qrBody').innerHTML = '<div style="text-align:center"><img src="' + url + '" alt="' + esc(r.cls + ' ' + r.name) + ' 的 QR Code" style="max-width:280px;width:100%;border-radius:14px;border:1px solid var(--line)"></div>' +
      '<label for="qrLink">連結</label><input id="qrLink" type="text" readonly value="' + esc(linkOf(r)) + '">' +
      '<div class="acts"><button class="btn primary" id="cpInv">複製邀請訊息</button><button class="btn ghost" id="cpLink">複製連結</button><a class="btn ghost" style="display:inline-flex;align-items:center;text-decoration:none" href="' + url + '" download="' + esc(r.cls + r.name) + '_提問QR.png">下載圖卡</a></div>' +
      '<p class="meta">手機可以長按圖片儲存，再用 LINE 私訊給家代。</p>';
    $('qrSheetBox').classList.remove('hide');
    $('cpInv').onclick = function () { copy(invite(r), '已複製邀請訊息，可以貼到 LINE 私訊'); };
    $('cpLink').onclick = function () { copy(linkOf(r), '已複製連結'); };
  };
  window.qrSheet = function () {
    var rs = selected();
    if (!rs.length) { toast('請先勾選家代'); return; }
    $('qrTitle').textContent = '選取的 ' + rs.length + ' 位家代';
    $('qrBody').innerHTML = '<p class="meta">每張圖卡可以長按儲存或下載。</p><div>' + rs.map(function (r) { var u = qrCard(r).toDataURL('image/png'); return '<a class="qr-card" href="' + u + '" download="' + esc(r.cls + r.name) + '_提問QR.png"><img src="' + u + '" alt="' + esc(r.cls + ' ' + r.name) + '"><div class="meta">' + esc(r.cls + ' ' + r.name) + '</div></a>'; }).join('') + '</div>';
    $('qrSheetBox').classList.remove('hide');
  };
  window.copyInvites = function () {
    var rs = selected();
    if (!rs.length) { toast('請先勾選家代'); return; }
    copy(rs.map(invite).join('\n\n———\n\n'), '已複製 ' + rs.length + ' 位的邀請訊息');
  };
  function copy(t, ok) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(ok); }, function () { prompt('請複製：', t); }); }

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
  window.saveLinks = function () { run('apiLinksSave', [PIN, LINKS, WHO], function (r) { toast('已儲存' + (r.instant ? '，網站約 1～2 分鐘後更新' : '，網站下一個整點更新')); loadLinks(); }); };

  // ---------- 其他 ----------
  window.lunchImport = function () {
    msg('lunchMsg', '讀取試菜網中…');
    run('apiLunchImport', [PIN, WHO], function (r) { msg('lunchMsg', '搬移完成：新增 ' + r.added + ' 則' + (r.skipped ? '，' + r.skipped + ' 則之前搬過' : '') + '。可到「家長提問 → 議題」檢查。'); }, function (e) { msg('lunchMsg', esc(e), false); });
  };
})();
