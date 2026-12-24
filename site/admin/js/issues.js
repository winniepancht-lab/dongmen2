// 家代提問議題（後台）：待審核、議題清單與編輯、LINE 匯入、統計
(function () {
  var I = [];             // 全部議題（含已刪除）
  var f = { st: '', cat: '', misc: '' };
  var cur = null;         // 編輯中的議題
  var posts = null;       // 網站上的公告（關聯用）
  var CATS = CFG.issueCats, ST = CFG.issueStatus;
  var catColor = function (m) { var c = CATS.filter(function (x) { return x.name === m; })[0]; return c ? c.color : '#46505C'; };
  var catPill = function (x) { return '<span class="catp" style="color:' + catColor(x.main) + '">' + esc(x.main) + (x.sub ? '・' + esc(x.sub) : '') + '</span>'; };
  var stPill = function (s) { return '<span class="st st' + esc(s) + '">' + esc(s) + '</span>'; };
  var live = function () { return I.filter(function (x) { return !x.deleted; }); };
  var byId = function (id) { return I.filter(function (x) { return x.id === id; })[0]; };
  var childrenOf = function (id) { return live().filter(function (x) { return x.mergedTo === id; }); };
  var titleOf = function (x) { return x.title || String(x.question || '').replace(/\s+/g, ' ').slice(0, 40) || '（未命名）'; };

  // 本學期的第一天：依今天日期推算（8/1 或 2/1），換學期不用改程式
  function semStart() { var t = todayYmd(), y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7)); return m >= 8 ? y + '-08-01' : m === 1 ? (y - 1) + '-08-01' : y + '-02-01'; }

  window.issuesInit = function () {
    onTab['i-pend'] = function () { loadIssues(renderPending); };
    onTab['i-list'] = function () { loadIssues(renderList); };
    onTab['i-stat'] = function () { loadIssues(renderStats); };

    $('iq').oninput = renderList;
    $('qWho').value = CFG.officer;
    $('qFrom').value = semStart();
  };

  window.loadIssues = function (then) {
    run('apiIssueList', [PIN], function (r) {
      I = r.issues; window.ISSUES = I;
      var n = I.filter(function (x) { return x.status === '待審核' && !x.deleted; }).length;
      ['pendN', 'pendN2'].forEach(function (id) { $(id).textContent = n; $(id).classList.toggle('hide', !n); });
      (then || function () {})();
    });
  };

  function mediaThumbs(list) { return (list || []).length ? '<div class="thumbs">' + list.map(function (m, i) { return thumbHtml(m, i, false); }).join('') + '</div>' : ''; }
  function relHtml(list) { return (list || []).length ? '<div class="meta" style="margin-top:6px">相關公告：' + list.map(function (r) { return esc(r.title); }).join('、') + '</div>' : ''; }
  function lastReply(x) { var r = (x.replies || [])[x.replies.length - 1]; return r ? '<div class="rbox"><b>' + esc(r.by) + '回覆</b>（' + esc(r.at) + '）\n' + esc(String(r.text).slice(0, 160)) + (r.text.length > 160 ? '…' : '') + '</div>' : ''; }

  // ---------- 待審核 ----------
  function renderPending() {
    var l = live().filter(function (x) { return x.status === '待審核'; });
    $('pendList').innerHTML = l.length ? l.map(function (x) {
      var id = esc(x.id);
      return '<div class="card"><div class="meta imeta">' + stPill('待審核') + esc(fmt(x.created)) + '・' + esc(x.source) + '・<b>' + esc(x.cls) + ' ' + esc(x.asker) + '</b></div>' +
        '<div style="margin-top:6px">' + catPill(x) + '</div><h3 style="margin:6px 0 0;font-size:16px">' + esc(x.title || '（沒有填標題）') + '</h3>' +
        '<div class="qbox">' + esc(x.question) + '</div>' + mediaThumbs(x.media) + relHtml(x.related) +
        '<div class="acts">' +
        '<button class="btn primary" onclick="openIssue(\'' + id + '\',{pub:true})">整理後公開</button>' +
        '<button class="btn ghost" onclick="issueAct(\'' + id + '\',\'status\',{status:\'處理中\'},\'已收進議題（不公開）\')">收進議題（先不公開）</button>' +
        '<button class="btn ghost" onclick="pickMerge(\'' + id + '\')">併入既有議題</button>' +
        '<button class="btn ghost" onclick="rejectIssue(\'' + id + '\')">不處理</button>' +
        '<button class="btn danger" onclick="delIssue(\'' + id + '\')">刪除</button></div></div>';
    }).join('') : '<div class="card"><p class="meta" style="margin:0">目前沒有待審核的提問。</p></div>';
  }

  // ---------- 議題清單 ----------
  function renderList() {
    var all = I;
    chips('iStatus', ST.concat(['已刪除']), f.st, function (v) { f.st = v; }, function (x) { return x.status; }, all, renderList);
    chips('iCat', CATS.map(function (c) { return c.name; }), f.cat, function (v) { f.cat = v; }, function (x) { return x.main; }, live(), renderList);
    chips('iMisc', ['公開', '不公開', '已併入', '家代提問', 'LINE匯入', '幹部新增', '試菜網'], f.misc, function (v) { f.misc = v; }, miscKey, live(), renderList);
    var q = ($('iq').value || '').trim().toLowerCase();
    var l = all.filter(function (x) {
      if (f.st ? x.status !== f.st : x.deleted) return false;
      if (f.cat && x.main !== f.cat) return false;
      if (f.misc && !miscMatch(x, f.misc)) return false;
      if (!q) return true;
      return [x.title, x.question, x.summary, x.asker, x.cls, x.main, x.sub, (x.replies || []).map(function (r) { return r.text; }).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) { return (b.pinned - a.pinned) || String(b.created).localeCompare(String(a.created)); });
    $('iCount').textContent = '共 ' + l.length + ' 則' + (f.st ? '' : '（不含已刪除）');
    shown = l.slice(0, 200);
    $('issueList').innerHTML = l.length ? shown.map(card).join('') : '<p class="meta">沒有符合的議題</p>';
    drawBulk();
  }
  // 多選：一起公開、取消公開、改進度、併入
  var sel = {}, shown = [];
  function drawBulk() {
    var ids = Object.keys(sel).filter(function (k) { return sel[k]; }), box = $('iBulk');
    if (!box) return;
    box.classList.toggle('hide', !shown.length); box.classList.toggle('none', !ids.length);
    box.innerHTML = '<label class="chk" style="margin:0"><input type="checkbox" id="selAll"' + (ids.length && ids.length === shown.filter(function (x) { return !x.deleted; }).length ? ' checked' : '') + '> 全選</label>' +
      '<span class="meta">已選 ' + ids.length + ' 則</span>' + (ids.length ? '<button class="btn small primary" onclick="bulkAct(\'publish\')">公開</button><button class="btn small ghost" onclick="bulkAct(\'unpublish\')">取消公開</button>' +
      '<select id="bulkSt" style="width:auto"><option value="">改進度…</option>' + ST.filter(function (s) { return s !== '待審核'; }).map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select>' +
      '<button class="btn small ghost" onclick="bulkMerge()">併入同一則</button><button class="btn small ghost" onclick="bulkClear()">取消選取</button>' : '');
    $('selAll').onchange = function () { var v = this.checked; shown.forEach(function (x) { if (!x.deleted) sel[x.id] = v; }); renderList(); };
    if ($('bulkSt')) $('bulkSt').onchange = function () { if (this.value) bulkAct('status', { status: this.value }); };
  }
  window.selIssue = function (id, v) { sel[id] = v; drawBulk(); };
  window.bulkClear = function () { sel = {}; renderList(); };
  window.bulkAct = function (action, extra) {
    var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
    if (!ids.length) return;
    toast('處理中…');
    var errs = [];
    (function next() {
      var id = ids.shift();
      if (!id) { sel = {}; toast(errs.length ? '有 ' + errs.length + ' 則沒成功：' + errs[0] : '完成', !!errs.length); loadIssues(refreshCurrent); return; }
      call('apiIssueAction', PIN, id, action, WHO, extra || {}).catch(function (e) { errs.push(e.message || e); }).then(next);
    })();
  };
  window.bulkMerge = function () {
    var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
    if (ids.length < 2) { toast('請至少選兩則'); return; }
    openSheet('要以哪一則為主議題？', '<p class="meta">其他 ' + (ids.length - 1) + ' 則會併入主議題，不再單獨顯示。</p><div class="pick">' + ids.map(function (id) { var x = byId(id); return '<button data-main="' + esc(id) + '">' + stPill(x.status) + esc(titleOf(x)) + '</button>'; }).join('') + '</div>');
    [].forEach.call($('isBody').querySelectorAll('[data-main]'), function (b) {
      b.onclick = function () { var main = b.getAttribute('data-main'); sel[main] = false; closeIssue(); bulkAct('merge', { into: main }); };
    });
  };
  function miscKey(x) { return x.mergedTo ? '已併入' : x.pub ? '公開' : '不公開'; }
  function miscMatch(x, v) {
    if (v === '公開') return x.pub && !x.mergedTo; if (v === '不公開') return !x.pub && !x.mergedTo; if (v === '已併入') return !!x.mergedTo;
    return String(x.source).indexOf(v) === 0;
  }
  function card(x) {
    var id = esc(x.id), kids = childrenOf(x.id), parent = x.mergedTo ? byId(x.mergedTo) : null;
    var acts = x.deleted ? '<button class="btn ghost" onclick="issueAct(\'' + id + '\',\'restore\',{},\'已還原（不公開）\')">還原</button>'
      : '<button class="btn ghost" onclick="openIssue(\'' + id + '\')">編輯</button>' +
        (x.mergedTo ? '<button class="btn ghost" onclick="issueAct(\'' + id + '\',\'unmerge\',{},\'已取消合併\')">取消合併</button>'
          : (x.pub ? '<button class="btn ghost" onclick="issueAct(\'' + id + '\',\'unpublish\',{},\'已取消公開\')">取消公開</button>' : '<button class="btn primary" onclick="' + (x.title && (x.summary || (x.source !== '家代提問' && (x.replies || []).some(function (r) { return r.pub !== false && r.text; }))) ? 'issueAct(\'' + id + '\',\'publish\',{},\'已公開\')' : 'openIssue(\'' + id + '\',{pub:true})') + '">公開</button>') +
            '<button class="btn ghost" onclick="pickMerge(\'' + id + '\')">併入…</button>') +
        '<button class="btn danger" onclick="delIssue(\'' + id + '\')">刪除</button>';
    return '<div class="card"><div class="meta imeta">' + (x.deleted ? '' : '<input type="checkbox" class="isel" aria-label="選取" onchange="selIssue(\'' + id + '\',this.checked)"' + (sel[x.id] ? ' checked' : '') + '>') + stPill(x.status) + (x.major ? '<span class="pill" style="background:#FDE2DE;color:#A3261B">重大</span>' : '') + (x.mergedTo ? '<span class="privp">已併入</span>' : x.pub ? '<span class="pubp">公開</span>' : '<span class="privp">不公開</span>') +
      (x.pinned ? '<span class="pill" style="background:#FFF3C4;color:#7A5600">置頂</span>' : '') + esc(fmt(x.created)) + '・' + esc(x.source) + (x.asker ? '・' + esc(x.cls) + ' ' + esc(x.asker) : '') + '</div>' +
      '<div style="margin-top:6px">' + catPill(x) + '</div><h3 style="margin:6px 0 0;font-size:16px">' + esc(titleOf(x)) + '</h3>' +
      (x.summary ? '<div class="excerpt" style="margin-top:4px">' + esc(x.summary) + '</div>' : '<div class="excerpt" style="margin-top:4px">' + esc(x.question) + '</div>') +
      lastReply(x) + relHtml(x.related) +
      (kids.length ? '<div class="meta" style="margin-top:6px">已併入 ' + kids.length + ' 則提問（共 ' + (kids.length + 1) + ' 人次）</div>' : '') +
      (parent ? '<div class="meta" style="margin-top:6px">併入：' + esc(titleOf(parent)) + '</div>' : '') +
      (x.modified ? '<div class="meta" style="margin-top:4px">' + (x.deleted ? '刪除' : '最後修改') + '：' + esc(fmt(x.modified)) + (x.modifiedBy ? '・' + esc(x.modifiedBy) : '') + '</div>' : '') +
      '<div class="acts">' + acts + '</div></div>';
  }

  window.issueAct = function (id, action, extra, okMsg) {
    run('apiIssueAction', [PIN, id, action, WHO, extra || {}], function () { toast(okMsg || '已更新'); loadIssues(refreshCurrent); });
  };
  function refreshCurrent() {
    var t = document.querySelector('#mod-issue .tab.on'); if (!t) return;
    var tab = t.getAttribute('data-tab');
    if (tab === 'i-pend') renderPending(); else if (tab === 'i-list') renderList(); else if (tab === 'i-stat') renderStats();
  }
  window.rejectIssue = function (id) {
    var note = prompt('不處理（結案、不公開）。\n要給提問的家代一句說明嗎？（只有他看得到，可以留空）', '謝謝提問，這個問題已在其他公告說明。');
    if (note === null) return;
    issueAct(id, 'reject', { note: note }, '已標記不處理');
  };
  window.delIssue = function (id) {
    if (!confirm('確定刪除嗎？\n刪除後家代那邊也看不到這則；想讓家代知道結果，請改用「不處理」。\n刪除的議題會保存在「已刪除議題」，可以還原。')) return;
    issueAct(id, 'delete', {}, '已刪除，可在「已刪除」還原');
  };
  window.pickMerge = function (id) {
    var me = byId(id);
    var cands = live().filter(function (x) { return x.id !== id && !x.mergedTo && x.status !== '待審核'; })
      .map(function (x) { return { x: x, s: sim(titleOf(me) + me.question + me.summary, titleOf(x) + x.summary + x.question) + (x.main === me.main ? 0.05 : 0) }; })
      .sort(function (a, b) { return b.s - a.s; }).slice(0, 30);
    openSheet('併入哪一則議題？', '<p class="meta">相似度高的排在前面。併入後這則提問不再單獨顯示，統計仍會算一次提問。</p><div class="pick">' +
      cands.map(function (c) { return '<button onclick="issueAct(\'' + esc(id) + '\',\'merge\',{into:\'' + esc(c.x.id) + '\'},\'已併入\');closeIssue()">' + stPill(c.x.status) + esc(titleOf(c.x)) + ' <span class="meta">' + esc(c.x.main) + '・相似 ' + Math.round(c.s * 100) + '%</span></button>'; }).join('') + '</div>');
  };

  // ---------- 編輯視窗 ----------
  function openSheet(title, html) { $('isTitle').textContent = title; $('isBody').innerHTML = html; $('issueSheet').classList.remove('hide'); $('isBody').scrollTop = 0; }
  // 有打字或改過東西時，關閉前先問，避免不小心按到就白打
  var touched = false, saving = false;
  window.closeIssue = function (force) {
    if (cur && touched && force !== true && !confirm('剛剛的修改還沒儲存，確定要關閉嗎？')) return;
    $('issueSheet').classList.add('hide'); cur = null; touched = false;
  };
  ['input', 'change'].forEach(function (t) { $('isBody').addEventListener(t, function (e) { if (cur && e.target.id !== 'eRelQ') touched = true; }); });
  $('isBody').addEventListener('click', function (e) { if (cur && e.target.closest('[onclick^="add"],[onclick^="issueRm"],[onclick^="fill"],[onclick^="major"],#eRelPick button')) touched = true; });
  window.addEventListener('beforeunload', function (e) { if (cur && touched) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('issueSheet').classList.contains('hide')) closeIssue(); });

  window.openIssue = function (id, opt) {
    opt = opt || {};
    var x = id ? JSON.parse(JSON.stringify(byId(id))) : { id: '', main: CATS[0].name, sub: '', title: '', question: '', summary: '', status: '處理中', pub: false, replies: [], related: [], media: [], pinned: false, note: '', source: '幹部新增', asker: '', cls: '', date: todayYmd(), tl: [], qa: [], major: false };
    x.tl = x.tl || []; x.qa = x.qa || [];
    if (opt.pub) { x.pub = true; if (x.status === '待審核') x.status = '處理中'; }
    cur = x; touched = false; saving = false;
    var catOpts = CATS.map(function (c) { return '<option' + (c.name === x.main ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('');
    var fromRep = x.source === '家代提問';
    var fillBtn = '<p class="row" style="margin:6px 0 0"><button class="btn ghost small" onclick="fillSummary()">用提問原文帶入公開內容（自動遮蔽姓名）</button></p>';
    var statusHtml = '<h3 class="sec">③ 進度與公開</h3>' +
      '<div class="grid2"><div><label for="eDate">事件日期</label><input id="eDate" type="date" value="' + esc(x.date || '') + '"></div><div><label for="eSt">處理進度</label><select id="eSt">' + ST.map(function (s) { return '<option' + (s === x.status ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div></div><p class="meta" style="margin:6px 0 0">只是分享資訊、不用等回覆的，進度選「結案」，前台就不會寫「追蹤中」。</p>' +
      '<div class="row" style="margin-top:12px"><label class="chk"><input id="ePub" type="checkbox"' + (x.pub ? ' checked' : '') + '> 公開到網站</label><label class="chk"><input id="ePin" type="checkbox"' + (x.pinned ? ' checked' : '') + '> 置頂</label></div>' +
      (fromRep || childrenOf(x.id).some(function (c) { return c.source === '家代提問'; }) ? '<label for="eNote">給提問家代的說明 <small>只有提問的家代看得到</small></label><textarea id="eNote" style="min-height:70px">' + esc(x.note) + '</textarea>' : '');
    openSheet(id ? '編輯議題' : '新增議題',
      '<h3 class="sec">① 內容</h3><div class="grid2"><div><label for="eMain">主分類</label><select id="eMain">' + catOpts + '</select></div><div><label for="eSub">子分類</label><select id="eSub"></select></div></div>' +
      '<label for="eTitle">標題 <small>前台顯示；不填會用公開內容（或回覆）的第一行</small></label><input id="eTitle" type="text" value="' + esc(x.title) + '">' +
      (fromRep ? '<label for="eQ">提問原文 <small>家代送出的內容（不能修改，不會公開）</small></label><textarea id="eQ" style="min-height:110px" readonly>' + esc(x.question) + '</textarea><p class="meta">提問人：' + esc(x.cls) + ' ' + esc(x.asker) + '（不會公開）</p>' : '') +
      '<label for="eSum">公開內容 <small>選填。家長看得到，可以像貼布達一樣整段貼上；只想放回覆就留空。不要放提問人姓名、班級</small></label><textarea id="eSum" style="min-height:140px">' + esc(x.summary) + '</textarea>' +
      (fromRep ? fillBtn : '<details class="adv"' + (x.question || x.asker ? ' open' : '') + '><summary>提問原文與提問人（選填，不會公開）</summary><label for="eQ">提問原文</label><textarea id="eQ" style="min-height:90px">' + esc(x.question) + '</textarea>' + fillBtn +
        '<div class="grid2"><div><label for="eAsker">提問人 <small>統計用</small></label><input id="eAsker" type="text" value="' + esc(x.asker) + '"></div><div><label for="eCls">班級</label><input id="eCls" type="text" value="' + esc(x.cls) + '" placeholder="例如 102"></div></div></details>') +
      '<h3 class="sec">② 回覆 <small>可以有多則：學校、家長會、營養師…；還沒有回覆可以先空著</small></h3><div id="eReplies"></div><p class="row" style="margin:6px 0 0"><button class="btn ghost small" onclick="addReply()">＋ 新增回覆</button></p>' +
      statusHtml +
      '<details class="adv"' + (x.media.length ? ' open' : '') + '><summary>附件與照片' + (x.media.length ? '（' + x.media.length + '）' : '') + '</summary><p class="meta">勾選「公開」才會出現在前台，公開前請確認沒有個資</p><div id="eMedia"></div>' +
      '<input id="eFiles" aria-label="選擇附件" type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.pps,.ppsx,.xls,.xlsx,.csv,.odt,.odp,.ods,.txt,.zip" style="margin-top:6px"></details>' +
      '<details class="adv"' + (x.related.length ? ' open' : '') + '><summary>相關公告' + (x.related.length ? '（' + x.related.length + '）' : '') + '</summary><p class="meta">學校公告或家長會布達，前台會互相連結</p><div id="eRel"></div>' +
      '<input id="eRelQ" type="search" placeholder="搜尋公告標題，點選加入…" style="margin-top:6px"><div class="pick hide" id="eRelPick"></div></details>' +
      '<details class="adv"' + (x.major || x.tl.length || x.qa.length ? ' open' : '') + '><summary>重大事件才需要：時間軸、Q&amp;A</summary>' +
      '<div class="row" style="margin-top:10px;align-items:center"><label class="chk"><input id="eMajor" type="checkbox"' + (x.major ? ' checked' : '') + '> 重大事件（置頂，時間軸分四階段顯示）</label><button class="btn ghost small" onclick="majorTemplate()">套用重大事件範本</button></div>' +
      '<label>時間軸 <small>事件經過、查核、校方說明、改善進度；前台依日期排列</small></label><div id="eTl"></div><p class="row" style="margin:6px 0 0"><button class="btn ghost small" onclick="addTl()">＋ 新增一段</button></p>' +
      '<label>Q&amp;A <small>家長常問的問題與回答</small></label><div id="eQa"></div><p class="row" style="margin:6px 0 0"><button class="btn ghost small" onclick="addQa()">＋ 新增一題</button></p>' +
      '</details>' +
      kidsHtml(x) +
      '<div id="eMsg"></div><p class="row" style="position:sticky;bottom:calc(-16px - env(safe-area-inset-bottom));z-index:3;background:var(--bg);padding:10px 0 18px;margin:0"><button class="btn primary" onclick="saveIssue()">儲存</button><button class="btn ghost" onclick="closeIssue()">不修改，關閉</button></p>');
    $('eMain').onchange = fillSubs; fillSubs(); $('eSub').value = x.sub;
    drawReplies(); drawRel(); drawMedia(); drawTl(); drawQa();
    $('eRelQ').oninput = searchPosts; $('eRelQ').onfocus = searchPosts;
    $('eFiles').onchange = function () { addIssueFiles(this.files); this.value = ''; };   // 先讀檔再清空：清空欄位時，選到的檔案清單也會一起被清掉
  };
  function addIssueFiles(fs) {
    var x = cur;   // 記住是哪一則：上傳到一半換到別則時，照片不會跑錯地方
    uploadFiles(fs, 'apiUpload', [PIN], function (st, ph, m) {
      var i = x.media.indexOf(ph);
      if (st === 'start') x.media.push(ph);
      else if (i >= 0) { if (st === 'done') { m.pub = !!ph.pub; m.cap = ph.cap || ''; x.media[i] = m; } else x.media.splice(i, 1); }
      if (cur === x) drawMedia();
    }, 48);
  }
  function kidsHtml(x) {
    var kids = childrenOf(x.id);
    return kids.length ? '<label>已併入的提問（' + kids.length + '）</label>' + kids.map(function (k) { return '<div class="qbox"><span class="meta">' + esc(fmt(k.created)) + '・' + esc(k.cls) + ' ' + esc(k.asker) + '</span>\n' + esc(k.question) + '</div>'; }).join('') : '';
  }
  function fillSubs() { var c = CATS.filter(function (x) { return x.name === $('eMain').value; })[0]; $('eSub').innerHTML = '<option value="">（未分）</option>' + c.subs.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join(''); }
  window.fillSummary = function () { $('eSum').value = maskText($('eQ').value, (cur.asker ? [cur.asker] : [])).trim(); };
  function drawReplies() {
    $('eReplies').innerHTML = cur.replies.map(function (r, i) {
      return '<div class="reply-row"><div class="grid2"><select onchange="cur_r(' + i + ',\'by\',this.value)">' + CFG.replyBy.map(function (b) { return '<option' + (b === r.by ? ' selected' : '') + '>' + b + '</option>'; }).join('') + '</select><input type="date" value="' + esc(r.at || '') + '" onchange="cur_r(' + i + ',\'at\',this.value)"></div>' +
        '<textarea style="min-height:90px;margin-top:6px" oninput="cur_r(' + i + ',\'text\',this.value)">' + esc(r.text) + '</textarea>' +
        '<div class="row" style="margin-top:6px;align-items:center"><label class="chk" style="margin:0"><input type="checkbox"' + (r.pub !== false ? ' checked' : '') + ' onchange="cur_r(' + i + ',\'pub\',this.checked)"> 公開</label><span class="meta">' + esc(r.src || '') + '</span><button class="btn danger small" onclick="issueRm(\'replies\',' + i + ')">移除</button></div></div>';
    }).join('') || '<p class="meta">還沒有回覆（＝追蹤中）</p>';
  }
  window.drawRepliesG = drawReplies;
  window.cur_r = function (i, k, v) { cur.replies[i][k] = v; };
  window.cur_m = function (i, v) { cur.media[i].pub = v; };
  window.cur_cap = function (i, v) { cur.media[i].cap = v; };
  window.issueRm = function (k, i) { cur[k].splice(i, 1); ({ replies: drawReplies, related: drawRel, media: drawMedia, tl: drawTl, qa: drawQa })[k](); };
  // 時間軸、Q&A（沿用試菜網的重大事件格式）
  var TLN = { 通報: '事件發生與通報經過', 查核: '當日與後續查核', 說明: '校方與營養師正式說明', 改善: '後續預防與改善措施', 進度: '進度更新', 提問: '家代提問' };
  function drawTl() {
    $('eTl').innerHTML = cur.tl.map(function (t, i) {
      return '<div class="reply-row"><div class="grid2"><select onchange="cur_t(' + i + ',\'k\',this.value)">' + (CFG.tlKinds || Object.keys(TLN)).map(function (k) { return '<option value="' + k + '"' + (k === t.k ? ' selected' : '') + '>' + k + '：' + TLN[k] + '</option>'; }).join('') + '</select>' +
        '<input type="date" value="' + esc(t.d || '') + '" onchange="cur_t(' + i + ',\'d\',this.value)"></div>' +
        '<textarea style="min-height:70px;margin-top:6px" oninput="cur_t(' + i + ',\'t\',this.value)">' + esc(t.t) + '</textarea>' +
        '<div class="row" style="margin-top:6px"><button class="btn danger small" onclick="issueRm(\'tl\',' + i + ')">移除</button></div></div>';
    }).join('') || '<p class="meta">沒有時間軸</p>';
  }
  function drawQa() {
    $('eQa').innerHTML = cur.qa.map(function (t, i) {
      return '<div class="reply-row"><input type="text" placeholder="問題" value="' + esc(t.q) + '" oninput="cur_q(' + i + ',\'q\',this.value)">' +
        '<textarea style="min-height:60px;margin-top:6px" placeholder="回答（還不知道可以先留空）" oninput="cur_q(' + i + ',\'a\',this.value)">' + esc(t.a) + '</textarea>' +
        '<div class="row" style="margin-top:6px"><button class="btn danger small" onclick="issueRm(\'qa\',' + i + ')">移除</button></div></div>';
    }).join('') || '<p class="meta">沒有 Q&amp;A</p>';
  }
  window.cur_t = function (i, k, v) { cur.tl[i][k] = v; };
  window.cur_q = function (i, k, v) { cur.qa[i][k] = v; };
  window.addTl = function () { cur.tl.push({ d: todayYmd(), k: '進度', t: '' }); drawTl(); };
  window.addQa = function () { cur.qa.push({ q: '', a: '' }); drawQa(); };
  window.majorTemplate = function () {
    $('eMajor').checked = true; $('ePin').checked = true;
    var d = $('eDate').value || todayYmd();
    ['通報', '查核', '說明', '改善'].forEach(function (k) { if (!cur.tl.some(function (t) { return t.k === k; })) cur.tl.push({ d: d, k: k, t: '（尚待更新）' }); });
    ['孩子吃了會不會有影響？需要注意什麼？', '學校和廠商後續怎麼處理？', '之後要怎麼避免再發生？'].forEach(function (q) { if (!cur.qa.some(function (t) { return t.q === q; })) cur.qa.push({ q: q, a: '' }); });
    drawTl(); drawQa(); toast('已加入四段時間軸與常見問題，請把「尚待更新」改成實際內容');
  };
  window.addReply = function () { cur.replies.push({ by: '家長會', text: '', at: todayYmd(), src: '後台', pub: true }); drawReplies(); };
  function drawRel() {
    $('eRel').innerHTML = cur.related.map(function (r, i) { return '<div class="rel-row"><span>' + esc(r.src ? '【' + r.src + '】' : '') + esc(r.title) + '</span><button class="btn danger small" onclick="issueRm(\'related\',' + i + ')">移除</button></div>'; }).join('') || '<p class="meta">還沒有關聯公告</p>';
  }
  window.drawRelG = drawRel;
  function searchPosts() {
    var go = function () {
      var q = $('eRelQ').value.trim().toLowerCase();
      var l = posts.filter(function (p) { return !q || p.title.toLowerCase().indexOf(q) >= 0; }).slice(0, 30);
      $('eRelPick').classList.remove('hide');
      $('eRelPick').innerHTML = l.map(function (p, i) { return '<button data-i="' + posts.indexOf(p) + '">【' + esc(p.src) + '】' + esc(p.title) + ' <span class="meta">' + esc(p.date) + '</span></button>'; }).join('') || '<p class="meta" style="padding:10px">找不到</p>';
      [].forEach.call($('eRelPick').querySelectorAll('button'), function (b) { b.onclick = function () { var p = posts[Number(b.getAttribute('data-i'))]; if (!cur.related.some(function (r) { return r.id === p.id; })) cur.related.push({ id: p.id, title: p.title, src: p.src, url: p.url }); drawRel(); $('eRelPick').classList.add('hide'); $('eRelQ').value = ''; }; });
    };
    if (posts) return go();
    run('apiPosts', [PIN], function (l) { posts = l; go(); });
  }
  function drawMedia() {
    $('eMedia').innerHTML = cur.media.map(function (m, i) {
      return '<div class="rel-row"><span style="display:flex;gap:8px;align-items:center">' + thumbHtml(m, i, false).replace('class="th"', 'class="th" style="width:56px;height:56px"') + esc(m.name || (m.type === 'image' ? '照片' : '檔案')) + '</span>' +
        '<span class="row" style="flex-wrap:nowrap"><label class="chk" style="margin:0"><input type="checkbox"' + (m.pub ? ' checked' : '') + ' onchange="cur_m(' + i + ',this.checked)"> 公開</label><button class="btn danger small" onclick="issueRm(\'media\',' + i + ')">移除</button></span>' +
        '<input type="text" class="cap" placeholder="圖說（選填，前台顯示在照片下方）" value="' + esc(m.cap || '') + '" oninput="cur_cap(' + i + ',this.value)">' + (m.from === 'rep' ? '<span class="meta">家代提供</span>' : '') + '</div>';
    }).join('') || '<p class="meta">沒有附件</p>';
  }
  window.drawMediaG = drawMedia;
  window.saveIssue = function () {
    if (saving) return;
    if (![$('eTitle').value, $('eQ').value, $('eSum').value].some(function (v) { return v.trim(); })) { msg('eMsg', '還沒有內容，請至少填標題', false); $('eTitle').focus(); return; }
    if ($('ePub').checked) {
      var shown1 = cur.replies.filter(function (r) { return r.pub !== false && String(r.text || '').trim(); }), body1 = $('eSum').value.trim() || (shown1[0] ? shown1[0].text.trim() : '');
      if (!$('eTitle').value.trim()) {   // 只從會公開的文字取標題，不用提問原文
        if (!body1) { msg('eMsg', '要公開的話，請填標題，或寫一點公開內容', false); $('eTitle').focus(); return; }
        $('eTitle').value = body1.split('\n')[0].trim().slice(0, 40);
      }
      if (!body1 && !cur.media.some(function (m) { return m.pub; }) && !cur.tl.some(function (t) { return String(t.t).trim(); }) && !cur.qa.some(function (t) { return String(t.q).trim(); }) && !confirm('沒有填公開內容，也沒有回覆，網站上只會看到標題：\n「' + $('eTitle').value.trim() + '」\n\n確定要這樣公開嗎？')) return;
    }
    if (cur.media.some(function (m) { return !m.id; })) { toast('檔案還在上傳，請稍等'); return; }
    var d = {
      id: cur.id, main: $('eMain').value, sub: $('eSub').value, title: $('eTitle').value, question: $('eQ').value, summary: $('eSum').value,
      status: $('eSt').value, pub: $('ePub').checked, pinned: $('ePin').checked, date: $('eDate').value, replies: cur.replies, related: cur.related, media: cur.media,
      note: $('eNote') ? $('eNote').value : cur.note, source: cur.source,
      major: $('eMajor').checked, tl: cur.tl.filter(function (t) { return String(t.t).trim() && t.t !== '（尚待更新）'; }), qa: cur.qa.filter(function (t) { return String(t.q).trim(); }),
    };
    if (d.major) d.pinned = true;
    if ($('eAsker')) { d.asker = $('eAsker').value; d.cls = $('eCls').value; }
    if (d.pub && cur.media.some(function (m) { return m.pub; }) && !confirm('有附件設為公開。確認照片和檔案裡沒有學生正臉、姓名等個資？')) return;
    msg('eMsg', '儲存中…'); saving = true;
    run('apiIssueSave', [PIN, d, WHO], function (r) {
      toast(d.pub ? '已儲存並公開' + '，家長重新整理網站就看得到' : '已儲存');
      closeIssue(true); loadIssues(refreshCurrent);
    }, function (e) { saving = false; msg('eMsg', esc(e), false); });
  };

  // ---------- 匯出 ----------
  window.exportIssues = function () {
    var head = ['ID', '建立時間', '來源', '提問人', '班級', '主分類', '子分類', '標題', '提問原文', '公開摘要', '進度', '公開', '回覆', '相關公告', '合併至', '最後修改', '修改者'];
    var rows = live().map(function (x) { return [x.id, fmt(x.created), x.source, x.asker, x.cls, x.main, x.sub, x.title, x.question, x.summary, x.status, x.pub ? '是' : '否', (x.replies || []).map(function (r) { return r.by + '：' + r.text; }).join(' / '), (x.related || []).map(function (r) { return r.title; }).join(' / '), x.mergedTo, fmt(x.modified), x.modifiedBy]; });
    downloadCsv('家代提問議題_' + todayYmd() + '.csv', [head].concat(rows));
  };

  // ---------- 統計 ----------
  var period = 'sem';
  function inPeriod(x) {
    var d = ymd(x.created), t = todayYmd();
    if (period === 'sem') return d >= semStart();
    if (period === '30') return d >= ymd(Date.now() - 30 * 86400000);
    if (period === '90') return d >= ymd(Date.now() - 90 * 86400000);
    if (period === 'custom') return (!$('sFrom').value || d >= $('sFrom').value) && (!$('sTo').value || d <= $('sTo').value);
    return true;
  }
  function bars(title, map, total, color) {
    var keys = Object.keys(map).sort(function (a, b) { return map[b] - map[a]; });
    if (!keys.length) return '';
    var max = Math.max.apply(null, keys.map(function (k) { return map[k]; }));
    return '<div class="card"><h2 class="h">' + esc(title) + '</h2><div class="bars">' + keys.map(function (k) {
      return '<div class="bar"><span>' + esc(k) + '</span><span class="track"><span class="fill" style="width:' + Math.round(map[k] / max * 100) + '%;background:' + (typeof color === 'function' ? color(k) : (color || 'var(--brand)')) + '"></span></span><span>' + map[k] + (total ? ' <small class="meta">' + Math.round(map[k] / total * 100) + '%</small>' : '') + '</span></div>';
    }).join('') + '</div></div>';
  }
  function count(list, fn) { var m = {}; list.forEach(function (x) { var k = fn(x); if (k === '' || k == null) return; m[k] = (m[k] || 0) + 1; }); return m; }
  function renderStats() {
    $('sPeriod').innerHTML = [['sem', '本學期'], ['30', '近 30 天'], ['90', '近 3 個月'], ['all', '全部'], ['custom', '自訂']].map(function (p) { return '<button class="chipb' + (period === p[0] ? ' on' : '') + '" data-p="' + p[0] + '">' + p[1] + '</button>'; }).join('');
    [].forEach.call($('sPeriod').querySelectorAll('button'), function (b) { b.onclick = function () { period = b.getAttribute('data-p'); renderStats(); }; });
    $('sCustom').classList.toggle('hide', period !== 'custom');
    $('sFrom').onchange = $('sTo').onchange = renderStats;
    var asks = live().filter(inPeriod), topics = asks.filter(function (x) { return !x.mergedTo; });
    var askers = {}; asks.forEach(function (x) { if (x.asker) { var k = x.asker; askers[k] = askers[k] || { name: x.asker, cls: x.cls, n: 0, last: '' }; askers[k].n++; if (x.created > askers[k].last) askers[k].last = x.created; } });
    var answered = topics.filter(function (x) { return (x.replies || []).length || x.status === '已回覆' || x.status === '結案'; });
    var withFirst = topics.filter(function (x) { return x.firstReply && x.created; });
    var avg = withFirst.length ? (withFirst.reduce(function (s, x) { return s + (new Date(x.firstReply) - new Date(x.created)) / 86400000; }, 0) / withFirst.length) : null;
    var kpi = function (n, l) { return '<div class="kpi"><b>' + n + '</b><span>' + l + '</span></div>'; };
    var rel = {}; topics.forEach(function (x) { (x.related || []).forEach(function (r) { rel[r.title] = (rel[r.title] || 0) + 1 + childrenOf(x.id).length; }); });
    var people = Object.keys(askers).map(function (k) { return askers[k]; }).sort(function (a, b) { return b.n - a.n; });
    var topCat = Object.keys(count(asks, function (x) { return x.main; })).sort(function (a, b) { return count(asks, function (x) { return x.main; })[b] - count(asks, function (x) { return x.main; })[a]; })[0];
    $('statBody').innerHTML =
      '<div class="kpis">' + kpi(asks.length, '提問數（人次）') + kpi(topics.length, '議題數（合併後）') + kpi(people.length, '提問人數') +
      kpi(topics.length ? Math.round(answered.length / topics.length * 100) + '%' : '–', '已回覆比例') + kpi(avg == null ? '–' : avg < 1 ? (avg * 24).toFixed(1) + ' 小時' : avg.toFixed(1) + ' 天', '平均首次回覆') +
      kpi(asks.filter(function (x) { return x.status === '待審核'; }).length, '待審核') + kpi(topics.filter(function (x) { return x.pub; }).length, '已公開議題') + '</div>' +
      bars('主分類（提問人次）', count(asks, function (x) { return x.main; }), asks.length, catColor) +
      (topCat ? bars('「' + topCat + '」的子分類', count(asks.filter(function (x) { return x.main === topCat; }), function (x) { return x.sub || '（未分）'; }), 0, catColor(topCat)) : '') +
      bars('處理進度（議題）', count(topics, function (x) { return x.status; }), topics.length, '#1F4E8C') +
      bars('提問年級', count(asks, function (x) { return x.grade ? x.grade + ' 年級' : ''; }), 0, '#9A2659') +
      bars('來源', count(asks, function (x) { return x.source; }), asks.length, '#553C9A') +
      bars('月份（提問人次）', count(asks, function (x) { return ymd(x.created).slice(0, 7); }), 0, '#E8833A') +
      bars('最常被問到的公告', rel, 0, '#17663F') +
      '<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 class="h" style="margin:0">提問者（不公開）</h2><button class="btn ghost small" onclick="exportAskers()">匯出 CSV</button></div>' +
      '<div class="tblwrap"><table class="tbl"><thead><tr><th>班級</th><th>姓名</th><th>提問數</th><th>最近一次</th></tr></thead><tbody>' +
      people.slice(0, 100).map(function (p) { return '<tr><td>' + esc(p.cls) + '</td><td>' + esc(p.name) + '</td><td>' + p.n + '</td><td>' + esc(fmt(p.last)) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
    window._askers = people;
  }
  window.exportAskers = function () { downloadCsv('提問者統計_' + todayYmd() + '.csv', [['班級', '姓名', '提問數', '最近一次']].concat((window._askers || []).map(function (p) { return [p.cls, p.name, p.n, fmt(p.last)]; }))); };

  // ---------- LINE 匯入提問 ----------
  var qc = [];
  var Q_RE = /請問|想問|想請教|請教|是否|能否|可否|可以.{0,8}嗎|會不會|有沒有|為什麼|為何|怎麼|如何|建議|反映|反應|疑問|擔心|[？?]/;
  var CAT_KW = [
    ['校園安全與設施', '設施與環境', /蚊|消毒|病媒蚊|登革熱|廁所|冷氣|飲水機|電梯|施工|整修|操場/],
    ['午餐與食安', '廠商與合約', /午餐.{0,10}(?:廠商|合約|招標)|團膳|換廠|新北食品|第一餐盒|午餐供應委員會|違約|(?:午餐|餐盒).{0,6}契約/], ['午餐與食安', '食安與衛生', /衛生|(?<!蚊)蟲|異物|頭髮|食安|中毒|快篩|稽查|腹瀉|嘔吐|拉肚子|腸胃|油品/],
    ['午餐與食安', '溫度與供餐', /溫度|保溫|冷掉|涼|送餐|晚到|供餐時間/], ['午餐與食安', '特殊飲食／過敏', /過敏|素食|特殊飲食/], ['午餐與食安', '菜色與份量', /菜色|份量|吃不飽|不夠吃|口味|剩食|菜單/],
    ['午餐與食安', '', /午餐|營養|餐盒|便當|餐點|蒸飯|合作社|食材/],
    ['家長會事務', '捐款與募款', /捐款|募款|收據|匯款|贊助/], ['家長會事務', '會務與經費', /經費|會費|預算|帳|團購|預購/], ['家長會事務', '家代與會議', /家代|委員|會議|選舉|開會/],
    ['活動與志工', '志工', /志工/], ['活動與志工', '講座與親職', /講座|親職|讀書會/], ['活動與志工', '校外教學與營隊', /校外教學|營隊|戶外|畢旅/], ['活動與志工', '校慶與節慶', /校慶|運動會|體表|聖誕|園遊會|表演|典禮|畢業|活動/],
    ['課程與課後', '課後照顧與社團', /課後|社團|課照|安親|才藝/], ['課程與課後', '幼兒園', /幼兒園|附幼|幼稚園/], ['課程與課後', '課程與評量', /課程|作業|考試|評量|上課|英語|游泳/],
    ['校園安全與設施', '上下學與交通', /接送|放學|上學|交通|導護|停車|校門|路隊/], ['校園安全與設施', '安全與防災', /安全|防災|空襲|地震|避難|霸凌|受傷/], ['校園安全與設施', '設施與環境', /廁所|冷氣|設施|環境|教室|操場|維修|飲水機|電梯|施工/],
    ['健康衛生', '傳染病與防疫', /流感|腸病毒|疫苗|傳染|確診|口罩/], ['健康衛生', '身體健康與保健', /健康|視力|身高|體重|牙齒/],
  ];
  function guessCat(t) { for (var i = 0; i < CAT_KW.length; i++) if (CAT_KW[i][2].test(t)) return { main: CAT_KW[i][0], sub: CAT_KW[i][1] }; return { main: '其他', sub: '' }; }
  function bigrams(s) { s = String(s).replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, ''); var o = {}; for (var i = 0; i < s.length - 1; i++) o[s.slice(i, i + 2)] = 1; return o; }
  function sim(a, b) { var A = bigrams(a), B = bigrams(b), n = 0, ka = Object.keys(A), kb = Object.keys(B); ka.forEach(function (k) { if (B[k]) n++; }); return ka.length && kb.length ? n / Math.min(ka.length, kb.length) * (2 * n / (ka.length + kb.length) + 0.5) / 1.5 : 0; }
  window.issueSim = sim;
  function nameParts(who) {
    var core = String(who).replace(/[\d\/_\-（）()【】\[\]\s]+/g, ' ').replace(/(家代|家長|會長|副會|公關|委員|媽媽|爸爸|媽咪|班|年)/g, ' ');
    var out = [];
    core.split(/\s+/).forEach(function (w) { if (/^[\u4e00-\u9fff]{2,4}$/.test(w)) { out.push(w); if (w.length >= 3) out.push(w.slice(-2)); } });
    return out;
  }
  function maskText(t, names) {
    var s = String(t || '');
    (names || []).forEach(function (n) { nameParts(n).forEach(function (p) { if (p.length >= 2) s = s.split(p).join('○○'); }); });
    return s.replace(/@\S+\s?/g, '').replace(/\((emoji|hands together|smile|bow|moon grin|ok|emotional)\)/gi, '')
      .replace(/[\u4e00-\u9fff]{1,3}(營養師)/g, '營養師').replace(/[\u4e00-\u9fff○]{1,3}(媽媽|爸爸|媽咪|把拔)/g, '家長')
      .replace(/[\u4e00-\u9fff]{1,2}(老師)(?=[，,。\s！!？?]|$)/g, '老師').replace(/^○○?[，,、\s]*(早安|午安|晚安|您好|你好)?[，,、!！~～\s]*/, '').trim();
  }
  window.maskText = maskText;
  function clsOf(who) { var m = String(who).match(/^\s*([1-6]\d{2})/); return m ? m[1] : ''; }
  function shortTitle(t) {
    var s = t, prev;
    do { prev = s; s = s.replace(/^((大家|各位|老師們|家代們)?(早安|午安|晚安|您好|你好)|(大家|各位)好)[!！~～，,、。\s]*/, '').replace(/^(不好意思|打擾了|想請問一下|想請問|請問一下|請問|想問一下|想問|再請教|請教一下|請教)[，,、\s]*/, ''); } while (s !== prev);
    s = (s.split(/[。！？!?\n]/)[0] || s).trim();
    return s.length > 32 ? s.slice(0, 30) + '…' : s;
  }

  // 候選清單（沿用試菜網「LINE 對話議題萃取」的做法）：分析 → 逐則審查修正 → 勾選匯入並上架。
  // 清單存在這台裝置，可以分好幾次審；內容已遮蔽姓名。
  var ib = [];
  try { ib = JSON.parse(localStorage.getItem('dm_ib') || '[]'); } catch (e) { ib = []; }
  var ibf = { cat: '', reply: false };
  function saveIb() { try { localStorage.setItem('dm_ib', JSON.stringify(ib)); } catch (e) { toast('候選清單太大，存不進這台裝置，請先匯入一部分', true); } }
  function catSel(x, i) {
    var c = CATS.filter(function (k) { return k.name === x.main; })[0] || CATS[CATS.length - 1];
    return '<select data-k="main" data-q="' + i + '">' + CATS.map(function (k) { return '<option' + (k.name === x.main ? ' selected' : '') + '>' + esc(k.name) + '</option>'; }).join('') + '</select>' +
      '<select data-k="sub" data-q="' + i + '"><option value="">（細項未分）</option>' + c.subs.map(function (k) { return '<option' + (k === x.sub ? ' selected' : '') + '>' + esc(k) + '</option>'; }).join('') + '</select>';
  }
  window.analyzeQuestions = function () {
    var file = $('qFile').files[0];
    if (!file) { toast('請先選擇 LINE 匯出的 .txt 檔'); return; }
    var from = $('qFrom').value || semStart(), to = $('qTo').value || '9999';
    var off; try { off = new RegExp($('qWho').value.trim() || CFG.officer); } catch (e) { off = new RegExp(CFG.officer); }
    $('qList').innerHTML = '<p class="meta">分析中…（整學期的對話約需幾秒）</p>';
    var rd = new FileReader();
    rd.onload = function () {
      var msgs = LC.parse(rd.result).filter(function (m) { return m.d >= from && m.d <= to; });
      var have = {}; ib.forEach(function (x) { have[x.key] = 1; }); live().forEach(function (x) { if (x.key) have[x.key] = 1; });
      var exist = live().filter(function (x) { return !x.mergedTo; }).map(function (x) { return { ID: x.id, '日期': ymd(x.created), '標題': titleOf(x), '摘要': x.summary || x.question, '回覆': (x.replies || []).map(function (r) { return r.text; }).join(' ') }; });
      var add = LC.discuss(msgs, { officer: off, cat: function (t) { return guessCat(t); }, issues: exist, byDay: $('qDay').checked })
        .filter(function (x) { return !have[x.key]; })
        .map(function (x) { x.on = true; x.pub = true; x.by = /營養師/.test(x.reply) ? '營養師' : /學校|處|主任|校方|老師/.test(x.reply) ? '學校' : '家長會'; x.status = x.reply ? '已回覆' : '處理中'; return x; });
      ib = ib.concat(add).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
      saveIb();
      toast('看過 ' + msgs.length + ' 則訊息，新增 ' + add.length + ' 則候選議題', true);
      drawQ();
    };
    rd.readAsText(file, 'utf-8');
  };
  function ibShown() { return ib.map(function (x, i) { return [x, i]; }).filter(function (p) { return (!ibf.cat || p[0].main === ibf.cat) && (!ibf.reply || p[0].reply); }); }
  function drawQ() {
    if (!ib.length) { $('qList').innerHTML = '<div class="card"><p class="meta" style="margin:0">候選清單是空的。選好對話紀錄後按「分析」。</p></div>'; $('qBar').classList.add('hide'); return; }
    var cnt = {}; ib.forEach(function (x) { cnt[x.main] = (cnt[x.main] || 0) + 1; });
    var l = ibShown(), on = ib.filter(function (x) { return x.on; }).length;
    var head = '<div class="card"><p class="meta" style="margin:0 0 8px">候選 <b>' + ib.length + '</b> 則（' + ib[0].d.slice(5) + '～' + ib[ib.length - 1].d.slice(5) + '），已勾選 <b>' + on + '</b> 則。請逐則確認標題、描述、回覆是否正確、沒有可辨識身分的內容；可以改分類、合併、或取消勾選。</p>' +
      '<div class="chipbox">' + ['全部'].concat(CATS.map(function (c) { return c.name; })).filter(function (k) { return k === '全部' || cnt[k]; }).map(function (k) { var v = k === '全部' ? '' : k; return '<button class="chipb' + (ibf.cat === v ? ' on' : '') + '" data-ibcat="' + esc(v) + '">' + esc(k) + ' ' + (v ? cnt[k] : ib.length) + '</button>'; }).join('') + '</div>' +
      '<div class="row" style="margin-top:8px"><label class="chk" style="margin:0"><input type="checkbox" id="ibReply"' + (ibf.reply ? ' checked' : '') + '> 只看有回覆的</label>' +
      '<button class="btn small ghost" data-iba="all">全選（目前顯示的）</button><button class="btn small ghost" data-iba="none">全不選</button><button class="btn small ghost" data-iba="merge">合併勾選的</button><button class="btn small danger" data-iba="clear">清空清單</button></div></div>';
    $('qList').innerHTML = head + l.map(function (p) {
      var x = p[0], i = p[1];
      return '<div class="card cand' + (x.on ? '' : ' off') + '"><div class="row" style="align-items:center"><label class="chk" style="margin:0"><input type="checkbox" data-k="on" data-q="' + i + '"' + (x.on ? ' checked' : '') + '> 匯入</label>' +
        '<input type="date" data-k="d" data-q="' + i + '" value="' + esc(x.d) + '" style="width:auto">' +
        '<span class="meta">' + x.raw.length + ' 則訊息' + (x.asks > 1 ? '・' + x.asks + ' 位家代提到' : '') + '</span></div>' +
        '<select data-k="act" data-q="' + i + '" style="margin-top:8px"><option value="new">➕ 新增為議題</option>' + x.match.map(function (m) { return '<option value="' + esc(m.id) + '"' + (x.act === m.id ? ' selected' : '') + '>🔄 補充到既有議題：' + esc(m.title) + '（相似 ' + Math.round(m.s * 100) + '%）</option>'; }).join('') + '</select>' +
        (x.act === 'new' ? '<div class="grid2" style="margin-top:8px">' + catSel(x, i) + '</div><label>標題</label><input type="text" data-k="title" data-q="' + i + '" value="' + esc(x.title) + '">' : '<p class="meta">會加到既有議題的時間軸與回覆。</p>') +
        '<label>問題描述（公開）</label><textarea data-k="summary" data-q="' + i + '" style="min-height:80px">' + esc(x.summary) + '</textarea>' +
        '<label>回覆（公開）</label><div class="grid2"><select data-k="by" data-q="' + i + '">' + CFG.replyBy.map(function (b) { return '<option' + (b === x.by ? ' selected' : '') + '>' + b + '</option>'; }).join('') + '</select>' +
        '<select data-k="status" data-q="' + i + '">' + ST.filter(function (s2) { return s2 !== '待審核'; }).map(function (s2) { return '<option' + (s2 === x.status ? ' selected' : '') + '>' + s2 + '</option>'; }).join('') + '</select></div>' +
        '<textarea data-k="reply" data-q="' + i + '" style="min-height:70px;margin-top:6px" placeholder="沒有回覆就留空">' + esc(x.reply) + '</textarea>' +
        (x.act === 'new' ? '<label class="chk"><input type="checkbox" data-k="pub" data-q="' + i + '"' + (x.pub ? ' checked' : '') + '> 匯入後直接上架（公開）</label>' : '') +
        '<details style="margin-top:6px"><summary class="meta" style="cursor:pointer">看原始對話（已遮蔽姓名，只在這台裝置）</summary>' + x.raw.map(function (m) { return '<div class="qbox" style="' + (m.off ? 'background:#e8f1ff' : '') + '"><span class="meta">' + esc(m.d.slice(5) + ' ' + (m.t || '')) + (m.off ? '・幹部' : '・家代') + '</span>\n' + esc(m.text) + '</div>'; }).join('') + '</details></div>';
    }).join('');
    $('qBar').classList.remove('hide');
    $('qGo').textContent = '匯入勾選的 ' + on + ' 則';
    [].forEach.call($('qList').querySelectorAll('[data-q]'), function (el) {
      el.onchange = el.oninput = function (e) {
        var x = ib[Number(el.getAttribute('data-q'))], k = el.getAttribute('data-k');
        x[k] = el.type === 'checkbox' ? el.checked : el.value;
        if (k === 'main') x.sub = '';
        saveIb();
        if (e.type === 'change' && (k === 'on' || k === 'act' || k === 'main')) drawQ();
      };
    });
    [].forEach.call($('qList').querySelectorAll('[data-ibcat]'), function (b) { b.onclick = function () { ibf.cat = b.getAttribute('data-ibcat'); drawQ(); }; });
    $('ibReply').onchange = function () { ibf.reply = this.checked; drawQ(); };
    [].forEach.call($('qList').querySelectorAll('[data-iba]'), function (b) {
      b.onclick = function () {
        var a = b.getAttribute('data-iba');
        if (a === 'all' || a === 'none') ibShown().forEach(function (p) { p[0].on = a === 'all'; });
        if (a === 'clear') { if (!confirm('清空候選清單？（已經匯入的不受影響）')) return; ib = []; }
        if (a === 'merge') {
          var sel = ib.filter(function (x) { return x.on; }); if (sel.length < 2) { toast('請至少勾選兩則'); return; }
          var m = sel[0];
          sel.slice(1).forEach(function (x) { m.summary = LC.merge(m.summary, x.summary); m.reply = LC.merge(m.reply, x.reply); m.raw = m.raw.concat(x.raw); m.asks += x.asks; if (x.reply && m.status !== '已回覆') m.status = '已回覆'; });
          ib = ib.filter(function (x) { return !x.on || x === m; }); toast('已合併成 1 則，請再確認描述');
        }
        saveIb(); drawQ();
      };
    });
  }
  window.importQuestions = function () {
    var sel = ib.filter(function (x) { return x.on; });
    if (!sel.length) { toast('還沒有勾選'); return; }
    var empty = sel.filter(function (x) { return x.act === 'new' && (!String(x.title).trim() || !String(x.summary).trim()); });
    if (empty.length) { toast('有 ' + empty.length + ' 則沒有標題或描述', true); return; }
    var pubN = sel.filter(function (x) { return x.act === 'new' && x.pub; }).length;
    if (!confirm('匯入 ' + sel.length + ' 則' + (pubN ? '，其中 ' + pubN + ' 則會直接公開在網站' : '') + '？\n公開前請確認內容沒有可辨識身分的資訊。')) return;
    $('qGo').disabled = true;
    var batch = sel.slice(), done = { added: 0, updated: 0, skipped: 0 };
    (function next() {
      var part = batch.splice(0, 40);
      if (!part.length) {
        $('qGo').disabled = false;
        var keys = {}; sel.forEach(function (x) { keys[x.key] = 1; });
        ib = ib.filter(function (x) { return !keys[x.key]; }); saveIb(); drawQ();
        msg('qMsg', '已匯入：新增 ' + done.added + ' 則、補充既有 ' + done.updated + ' 則' + (done.skipped ? '（' + done.skipped + ' 則之前匯入過）' : '') + '。可到「議題」再修改。');
        loadIssues(); return;
      }
      call('apiIssueImport', PIN, part.map(function (x) {
        return { key: x.key, ts: x.d + 'T12:00:00+08:00', into: x.act !== 'new' ? x.act : '', title: x.title, summary: x.summary, question: x.raw.filter(function (m) { return !m.off; }).map(function (m) { return m.text; }).join('\n---\n').slice(0, 4000),
          main: x.main, sub: x.sub, pub: !!x.pub, status: x.status, asks: x.asks, replies: String(x.reply).trim() ? [{ by: x.by, text: x.reply, at: x.d }] : [] };
      }), WHO).then(function (r) { done.added += r.added; done.updated += r.updated || 0; done.skipped += r.skipped; toast('匯入中…已完成 ' + (sel.length - batch.length) + ' / ' + sel.length); next(); })
        .catch(function (e) { $('qGo').disabled = false; toast(e.message || e, true); });
    })();
  };
  onTab['i-imp'] = function () { if (!I.length) loadIssues(drawQ); else drawQ(); };
})();

function downloadCsv(name, rows) {
  var csv = '\ufeff' + rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
