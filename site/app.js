// 首頁。外部來的文字一律用 textContent 放進畫面，不用 innerHTML。
(function () {
  const { okId, thumbUrl, viewUrl, previewUrl, scopeOf, SRC, GRADES, CAT, CAT_ORDER, org, taipeiToday, days, wd, md, gradeText, store, load, mine, calendarUrl, shareText, hasFull, lineShareUrl } = window.DM;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  const icon = (cat) => { const s = el('span', 'cat-icon'); const c = CAT[cat] || CAT['資訊']; s.style.background = c.bg; s.style.color = c.fg; s.innerHTML = c.icon; return s; };
  const today = taipeiToday();
  const SCOPES = { all: '全部', pa: '家長會', school: '學校' };

  // ---------- 狀態（年級與範圍記在手機，其餘放在網址，方便分享篩選結果） ----------
  const url = new URLSearchParams(location.search);
  const list = (k) => (url.get(k) ? url.get(k).split(',').filter(Boolean) : []);
  const state = {
    scope: SCOPES[url.get('s')] ? url.get('s') : (store('scope') || 'all'),
    grades: url.get('g') ? list('g').map(Number).filter((n) => n >= 1 && n <= 6) : (store('grades') || []),
    cats: list('c'),
    orgs: list('o'),
    q: url.get('q') || '',
    showStaff: url.get('staff') === '1',
    lastVisit: store('lastVisit'),
    data: null,
    asks: {},
    range: url.get('r') === 'all' ? 'all' : 'recent',   // recent：最近兩個月；all：本學期全部（依月份）
    arc: null,
    month: url.get('m') || '',
  };
  // 歷史公告：第一次要用時才下載
  let arcLoading = null;
  function loadArchive() {
    if (!arcLoading) arcLoading = fetch('data/archive.json?t=' + Date.now()).then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] }))
      .then((a) => { state.arc = a; if (state.data) update(); return a; });
    return arcLoading;
  }
  // 全部公告＝歷史＋目前（目前的資料比較新，蓋過歷史；布達以即時讀到的為準）
  function allItems() {
    const cur = state.data.items, ids = new Set(cur.map((it) => it.id));
    const boardLive = !!state.data.live;
    const old = ((state.arc && state.arc.items) || []).filter((it) => !ids.has(it.id) && it.ai && !(boardLive && it.source === 'board'));
    return cur.concat(old).sort((a, b) => String(b.postedAt || b.posted).localeCompare(String(a.postedAt || a.posted)));
  }
  window.DM.chrome('home');
  document.addEventListener('click', (e) => { document.querySelectorAll('details.share-menu[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
  // 家代提問專區：算出每則公告有幾則相關提問
  window.DM.liveJson('issues', 'issues.json').then((d) => {
    if (!d || !d.issues) return;
    d.issues.forEach((x) => (x.related || []).forEach((r) => { (state.asks[r.id] = state.asks[r.id] || []).push(x.id); }));
    if (state.data) update();
  }).catch(() => {});
  $('q').value = state.q;

  function syncUrl() {
    const p = new URLSearchParams();
    if (url.get('today')) p.set('today', url.get('today'));
    if (state.scope !== 'all') p.set('s', state.scope);
    if (state.grades.length) p.set('g', state.grades.join(','));
    if (state.cats.length) p.set('c', state.cats.join(','));
    if (state.orgs.length) p.set('o', state.orgs.join(','));
    if (state.q) p.set('q', state.q);
    if (state.showStaff) p.set('staff', '1');
    if (state.range === 'all') p.set('r', 'all');
    if (state.range === 'all' && state.month) p.set('m', state.month);
    const s = p.toString();
    history.replaceState(null, '', s ? '?' + s : location.pathname);
    store('grades', state.grades);
    store('scope', state.scope);
  }

  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  // ---------- 篩選 ----------
  const inScope = (it) => state.scope === 'all' || scopeOf(it) === state.scope;
  const pool = () => (state.range === 'all' && state.arc ? allItems() : state.data.items);
  const base = () => pool().filter((it) => it.ai && inScope(it) && (state.showStaff || it.ai.audience !== 'staff'));
  const matchQ = (it) => {
    if (!state.q) return true;
    const hay = [it.title, it.ai.summary, it.unit, it.ai.category, SRC[it.source], it.full ? it.text : ''].join(' ').toLowerCase();
    return state.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
  };
  const pass = (it, skip) =>
    (skip === 'g' || mine(it, state.grades)) &&
    (skip === 'c' || !state.cats.length || state.cats.includes(it.ai.category)) &&
    (skip === 'o' || !state.orgs.length || state.orgs.includes(org(it))) &&
    matchQ(it);
  const filtered = () => base().filter((it) => pass(it));

  function facetButton(label, count, on, onClick, extra) {
    const b = el('button', 'opt' + (on ? ' on' : '') + (extra ? ' ' + extra : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(on));
    b.append(el('span', '', label));
    if (count !== null) b.append(el('span', 'opt-n', String(count)));
    if (!count && !on) b.classList.add('zero');
    b.onclick = onClick;
    return b;
  }

  function renderScope() {
    const box = $('scopeTabs'); box.replaceChildren();
    const all = pool().filter((it) => it.ai && (state.showStaff || it.ai.audience !== 'staff'));
    Object.entries(SCOPES).forEach(([k, label]) => {
      const n = k === 'all' ? all.length : all.filter((it) => scopeOf(it) === k).length;
      const b = el('button', 'scope-tab scope-' + k + (state.scope === k ? ' on' : ''));
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(state.scope === k));
      b.append(el('span', 'scope-label', label), el('span', 'scope-n', String(n)));
      b.onclick = () => { state.scope = k; state.orgs = []; update(); };
      box.append(b);
    });
    $('scopeNote').textContent = state.scope === 'pa' ? '家長會布達、家長會網站與粉專' : state.scope === 'school' ? '學校官網公告（原文請點「看原文」）' : '學校與家長會的消息，一站看完';
  }

  function renderFacets() {
    const all = base();
    const fg = $('fGrade'); fg.replaceChildren();
    const pool = all.filter((it) => pass(it, 'g'));
    GRADES.forEach((label, i) => {
      const g = i + 1;
      const n = pool.filter((it) => mine(it, [g])).length;
      fg.append(facetButton(label, n, state.grades.includes(g), () => { state.grades = toggle(state.grades, g).sort(); update(); }));
    });
    const fc = $('fCat'); fc.replaceChildren();
    const poolC = all.filter((it) => pass(it, 'c'));
    CAT_ORDER.forEach((c) => {
      const n = poolC.filter((it) => it.ai.category === c).length;
      if (!n && !state.cats.includes(c)) return;
      const b = facetButton(c, n, state.cats.includes(c), () => { state.cats = toggle(state.cats, c); update(); }, 'cat');
      b.prepend(icon(c));
      fc.append(b);
    });
    const fo = $('fOrg'); fo.replaceChildren();
    const poolO = all.filter((it) => pass(it, 'o'));
    const orgs = [...new Set(all.map(org))].sort((a, b) => poolO.filter((x) => org(x) === b).length - poolO.filter((x) => org(x) === a).length);
    orgs.forEach((o) => {
      const n = poolO.filter((it) => org(it) === o).length;
      fo.append(facetButton(o, n, state.orgs.includes(o), () => { state.orgs = toggle(state.orgs, o); update(); }));
    });
    $('fStaff').checked = state.showStaff;

    const qg = $('quickGrades'); qg.replaceChildren();
    GRADES.forEach((label, i) => {
      const g = i + 1;
      const b = el('button', 'quick-chip' + (state.grades.includes(g) ? ' on' : ''), label.replace('年級', '年'));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(state.grades.includes(g)));
      b.setAttribute('aria-label', label);
      b.onclick = () => { state.grades = toggle(state.grades, g).sort(); update(); };
      qg.append(b);
    });

    const n = state.grades.length + state.cats.length + state.orgs.length + (state.q ? 1 : 0);
    const badgeEl = $('filterBadge');
    badgeEl.hidden = !n; badgeEl.textContent = n;
    const row = $('activeRow'); row.replaceChildren();
    row.hidden = !n;
    const chip = (text, rm) => { const b = el('button', 'active-chip'); b.type = 'button'; b.append(el('span', '', text), el('span', 'x', '×')); b.setAttribute('aria-label', '移除條件：' + text); b.onclick = rm; row.append(b); };
    state.grades.forEach((g) => chip(GRADES[g - 1], () => { state.grades = toggle(state.grades, g); update(); }));
    state.cats.forEach((c) => chip(c, () => { state.cats = toggle(state.cats, c); update(); }));
    state.orgs.forEach((o) => chip(o, () => { state.orgs = toggle(state.orgs, o); update(); }));
    if (state.q) chip('「' + state.q + '」', () => { state.q = ''; $('q').value = ''; update(); });
    if (n > 1) { const c = el('button', 'clear-link', '重設篩選'); c.type = 'button'; c.onclick = clearAll; row.append(c); }
    $('applyFilters').textContent = '顯示結果（' + filtered().length + '）';
  }

  function clearAll() { state.grades = []; state.cats = []; state.orgs = []; state.q = ''; $('q').value = ''; update(); }

  // ---------- 問候區 ----------
  function renderHero(items) {
    const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', hour: 'numeric', hour12: false }).format(new Date()));
    const greet = h < 5 ? '夜深了' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '午後好' : '晚安';
    $('heroDate').textContent = '📢 學校＋家長會公告整理・' + Number(today.slice(5, 7)) + ' 月 ' + Number(today.slice(8)) + ' 日 星期' + wd(today);
    const todos = items.filter(isTodo).sort((a, b) => a.ai.deadline.localeCompare(b.ai.deadline));
    $('heroTitle').textContent = greet + '，' + (state.grades.length ? gradeText(state.grades) + '的家長' : '各位家長');
    const next = todos[0];
    $('heroSub').textContent = next
      ? '最近的截止：' + next.title.slice(0, 28) + (next.title.length > 28 ? '…' : '') + '（' + (days(today, next.ai.deadline) === 0 ? '今天' : '還有 ' + days(today, next.ai.deadline) + ' 天') + '）'
      : '目前沒有要趕的截止日，喘口氣吧！';
    const box = $('heroStats'); box.replaceChildren();
    const stat = (n, label, cls, target) => { const a = el('a', 'stat ' + cls); a.href = target; a.append(el('b', '', String(n)), el('span', '', label)); box.append(a); };
    stat(todos.length, '則即將截止', 'warm', '#todoBlock');
    stat(items.filter(isNew).length, '則新公告', 'cool', '#newsTitle');
    const honors = items.filter((it) => it.ai.category === '榮譽' && days(it.posted, today) <= 14).length;
    if (honors) stat(honors, '則賀報', 'gold', '#honorBlock');
  }

  const openViewer = window.DM.openViewer;

  // ---------- 卡片的組成 ----------
  const hasDue = (it) => it.ai.audience === 'parent' && it.ai.deadline && days(today, it.ai.deadline) >= 0;
  const SOON_DAYS = 60;   // 「即將截止」只列這幾天內的；更晚的留在「最新公告」並標出截止日
  const isTodo = (it) => hasDue(it) && days(today, it.ai.deadline) <= SOON_DAYS;
  const isNew = (it) => (state.lastVisit ? (it.postedAt || '') > state.lastVisit : days(it.posted, today) <= 1);
  function link(href, cls, text) { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }

  function linkify(text) {
    const frag = document.createDocumentFragment();
    String(text).split(/(https?:\/\/[^\s"'<>）)】\]，。]+)/g).forEach((part, i) => {
      if (i % 2 && /^https?:\/\//.test(part)) frag.append(link(part, 'inline-link', part.length > 48 ? part.slice(0, 46) + '…' : part));
      else frag.append(document.createTextNode(part));
    });
    return frag;
  }
  function badge(it) {
    const sc = scopeOf(it);
    return el('span', 'src-badge ' + sc, sc === 'school' ? '學校' : '家長會');
  }
  function fileChip(name, onClick, href) {
    const ext = ((name || '').match(/\.(\w{2,5})$/) || ['', ''])[1].toUpperCase();
    const a = href ? link(href, 'file-chip') : el('button', 'file-chip');
    if (!href) { a.type = 'button'; a.onclick = onClick; }
    a.append(el('span', 'file-ext', ext || '檔案'), el('span', 'file-name', (name || '附件').replace(/\.\w{2,5}$/, '')));
    a.setAttribute('aria-label', '開啟附件 ' + (name || ''));
    return a;
  }
  function mediaEl(m, w, title) {
    if (!okId(m.id)) return null;
    if (m.type === 'file') return fileChip(m.name, () => openViewer(m, m.name));
    const b = el('button', 'media ' + m.type); b.type = 'button';
    const img = el('img'); img.loading = 'lazy'; img.alt = ''; img.src = thumbUrl(m.id, w);
    img.onerror = () => { img.remove(); b.classList.add('noimg'); b.append(el('span', 'file-label', m.type === 'video' ? '播放影片' : '看圖片')); };
    b.append(img);
    if (m.type === 'video') b.append(el('span', 'play', '▶'));
    b.setAttribute('aria-label', m.type === 'video' ? '播放影片' : '看大圖');
    b.onclick = () => openViewer(m, title);
    return b;
  }
  // 家長會網站文章裡的圖片（放在家長會網站上，點了開原圖）
  const webImgs = (it) => (it.images || []).filter((u) => /^https:\/\//.test(u));
  function webImg(u) {
    const a = link(u, 'media image', null); const img = el('img'); img.loading = 'lazy'; img.alt = ''; img.src = u;
    img.onerror = () => { img.remove(); a.classList.add('noimg'); a.append(el('span', 'file-label', '看圖片')); };
    a.append(img); a.setAttribute('aria-label', '看大圖'); return a;
  }
  function mediaStrip(it) {
    const ms = (it.media || []).filter((m) => okId(m.id) && m.type !== 'file'), ws = webImgs(it);
    if (!ms.length && !ws.length) return null;
    const box = el('div', 'media-strip');
    ms.slice(0, 3).forEach((m) => { const e = mediaEl(m, 400, it.title); if (e) box.append(e); });
    ws.slice(0, Math.max(0, 3 - box.childNodes.length)).forEach((u) => box.append(webImg(u)));
    const n = ms.length + ws.length; if (n > 3 && box.lastChild) box.lastChild.append(el('span', 'more-n', '+' + (n - 3)));
    return box;
  }
  function fileRow(it) {
    const box = el('div', 'file-row');
    (it.media || []).filter((m) => okId(m.id) && m.type === 'file').forEach((m) => box.append(mediaEl(m)));
    // 學校公告的附件（放在學校網站上）
    (it.attachments || []).filter((a) => /^https?:\/\//.test(a.url || '')).slice(0, 6).forEach((a) => box.append(fileChip(a.name, null, a.url)));
    return box.childNodes.length ? box : null;
  }
  function fullDetails(it) {
    const d = el('details', 'full');
    d.append(el('summary', '', '看完整內容'));
    const t = el('div', 'full-text'); t.append(linkify(it.text || '')); d.append(t);
    const ms = (it.media || []).filter((m) => okId(m.id) && m.type !== 'file');
    const ws = webImgs(it);
    if (ms.length || ws.length) { const g = el('div', 'media-grid'); ms.forEach((m) => { const e = mediaEl(m, 800, it.title); if (e) g.append(e); }); ws.forEach((u) => g.append(webImg(u))); d.append(g); }
    return d;
  }
  function actions(it, big) {
    const act = el('div', 'actions' + (big ? '' : ' small'));
    act.append(link(calendarUrl(it), 'act cal', '＋ 行事曆'), shareBtn(it));
    if (it.url) act.append(link(it.url, 'act more', '看原文'));
    const n = (state.asks[it.id] || []).length;
    if (n) { const a = el('a', 'act ask', '相關提問 ' + n); a.href = 'issues.html?rel=' + encodeURIComponent(it.id); act.append(a); }
    return act;
  }

  // 分享 LINE：有完整內文的布達可以選「濃縮摘要」或「完整全文」
  function shareBtn(it) {
    if (!hasFull(it)) return link(lineShareUrl(shareText(it, 'short')), 'act share', '分享 LINE');
    const wrap = el('details', 'share-menu');
    const sum = el('summary', 'act share', '分享 LINE ▾');
    const pop = el('div', 'share-pop');
    const opt = (mode, title, sub) => { const a = link(lineShareUrl(shareText(it, mode)), 'share-opt', null); a.append(el('b', '', title), el('small', '', sub)); a.addEventListener('click', () => { wrap.open = false; }); return a; };
    pop.append(opt('short', '濃縮摘要', '標題、重點、截止日與連結'), opt('full', '完整全文', '原文約 ' + it.text.trim().length + ' 字'));
    wrap.append(sum, pop);
    return wrap;
  }

  function renderTodos(items) {
    const box = $('todos'); box.replaceChildren();
    const list = items.filter(isTodo).sort((a, b) => a.ai.deadline.localeCompare(b.ai.deadline));
    if (!list.length) {
      const e = el('div', 'empty');
      e.append(el('span', 'empty-emoji', '✓'), el('span', '', state.q || state.cats.length || state.orgs.length ? '這個條件下沒有即將截止的公告' : '目前沒有即將截止的公告，太好了！'));
      box.append(e);
      return;
    }
    list.forEach((it) => {
      const left = days(today, it.ai.deadline);
      const card = el('article', 'todo ' + scopeOf(it) + (left <= 3 ? ' hot' : ''));
      const when = el('div', 'when');
      when.append(el('span', 'when-n', left === 0 ? '今天' : String(left)), el('span', 'when-l', left === 0 ? '截止' : '天後截止'));
      const body = el('div', 'todo-body');
      const meta = el('div', 'meta');
      meta.append(badge(it), icon(it.ai.category), el('span', 'meta-cat', it.ai.category), el('span', 'dot-sep', '・'), el('span', '', gradeText(it.ai.grades)), el('span', 'dot-sep', '・'), el('span', '', it.unit || org(it)));
      body.append(meta, el('h3', 'todo-title', it.title));
      if (it.ai.summary) body.append(el('p', 'sum', it.ai.summary));
      const strip = mediaStrip(it); if (strip) body.append(strip);
      const files = fileRow(it); if (files) body.append(files);
      body.append(el('p', 'deadline', '截止 ' + md(it.ai.deadline) + (it.ai.deadlineFrom ? '（取自附件，請以附件為準）' : '')));
      body.append(actions(it, true));
      if (it.full) body.append(fullDetails(it));
      card.append(when, body);
      box.append(card);
    });
  }

  function renderHonors(items) {
    const list = items.filter((it) => it.ai.category === '榮譽' && !isTodo(it)).slice(0, 12);
    const show = list.length && !(state.cats.length && !state.cats.includes('榮譽'));
    $('honorBlock').hidden = !show;
    if (!show) return;
    $('honorCount').textContent = list.length + ' 則';
    const box = $('honors'); box.replaceChildren();
    list.forEach((it, i) => {
      const a = el('a', 'honor h' + (i % 4));
      if (it.url) { a.href = it.url; a.target = '_blank'; a.rel = 'noopener'; }
      a.append(el('span', 'honor-badge', '賀'));
      a.append(el('span', 'honor-title', it.title.replace(/^(狂賀|賀)[！!]*\s*/, '')));
      a.append(el('span', 'honor-meta', (it.unit || org(it)) + '・' + Number(it.posted.slice(5, 7)) + '/' + Number(it.posted.slice(8))));
      box.append(a);
    });
  }

  function renderNews(items) {
    const box = $('news'); box.replaceChildren();
    const honorShown = !$('honorBlock').hidden;
    // 最新公告列出全部（有截止日的也在這裡，方便依發布時間找）
    const list = items.filter((it) => !(honorShown && it.ai.category === '榮譽' && !state.cats.includes('榮譽')));
    $('newsCount').textContent = list.length ? list.length + ' 則' : '';
    renderRange(list);
    $('newsLabel').textContent = state.range === 'all' ? '全部公告（依月份）' : '最新公告';
    let groups = [
      ['今天', (it) => days(it.posted, today) <= 0],
      ['這週', (it) => { const d = days(it.posted, today); return d > 0 && d <= 7; }],
      ['更早', (it) => days(it.posted, today) > 7],
    ];
    if (state.range === 'all') {
      const months = [...new Set(list.map((it) => it.posted.slice(0, 7)))];
      groups = months.filter((m) => !state.month || m === state.month).map((m) => [Number(m.slice(0, 4)) + ' 年 ' + Number(m.slice(5)) + ' 月', (it) => it.posted.slice(0, 7) === m, 'm-' + m]);
    }
    groups.forEach(([label, f, gid]) => {
      const g = list.filter(f);
      if (!g.length) return;
      const h = el('h3', 'group-label', label + (state.range === 'all' ? '（' + g.length + ' 則）' : '')); if (gid) h.id = gid;
      box.append(h);
      const ul = el('div', 'news-list');
      g.forEach((it) => {
        const a = el('article', 'news ' + scopeOf(it));
        a.append(icon(it.ai.category));
        const body = el('div', 'news-body');
        const top = el('div', 'news-meta');
        if (isNew(it)) top.append(el('span', 'new-tag', '新'));
        top.append(badge(it), el('span', 'meta-cat', it.ai.category), el('span', 'dot-sep', '・'), el('span', 'unit', it.unit || org(it)));
        if (it.ai.audience === 'external') top.append(el('span', 'tag', '轉知'));
        if (it.ai.audience === 'staff') top.append(el('span', 'tag', '給老師'));
        if (it.ai.grades && it.ai.grades.length) top.append(el('span', 'tag grade', gradeText(it.ai.grades)));
        if (hasDue(it)) top.append(el('span', 'tag due', (it.ai.deadline.slice(0, 4) !== today.slice(0, 4) && !isTodo(it) ? it.ai.deadline.slice(0, 4) + '/' : '') + md(it.ai.deadline).replace(/（.）/, '') + ' 截止'));
        top.append(el('span', 'news-date', Number(it.posted.slice(5, 7)) + '/' + Number(it.posted.slice(8))));
        if (it.expires && days(it.expires, today) > 0) top.append(el('span', 'tag old', '已下架'));
        const title = it.url && !it.full ? link(it.url, 'news-title') : el('div', 'news-title');
        title.textContent = it.title;
        body.append(top, title);
        if (it.ai.summary) body.append(el('div', 'news-sum', it.ai.summary));
        const strip = mediaStrip(it); if (strip) body.append(strip);
        const files = fileRow(it); if (files) body.append(files);
        body.append(actions(it, false));
        if (it.full) body.append(fullDetails(it));
        a.append(body);
        ul.append(a);
      });
      box.append(ul);
    });
    if (!list.length) {
      const e = el('div', 'empty');
      const filtering = state.grades.length + state.cats.length + state.orgs.length > 0;
      const msg = state.q ? '找不到符合「' + state.q + '」的公告，換個詞試試' : filtering ? '目前篩選條件下沒有符合的公告' : '目前沒有公告';
      e.append(el('span', 'empty-emoji', '?'), el('span', 'empty-text', msg));
      const btn = (text, fn) => { const b = el('button', 'btn ghost empty-btn', text); b.type = 'button'; b.onclick = fn; e.append(b); };
      if (state.q) btn('清除搜尋', () => { state.q = ''; $('q').value = ''; update(); });
      if (filtering) btn('重設篩選', clearAll);
      box.append(e);
    }
    const staffN = state.data.items.filter((it) => it.ai && it.ai.audience === 'staff' && inScope(it)).length;
    const t = $('staffToggle');
    t.hidden = !staffN;
    t.textContent = state.showStaff ? '收起給老師／行政的公告' : '另有 ' + staffN + ' 則給老師／行政的公告，點此顯示';
  }

  // 最近／全部（依月份）切換，搜尋時提示更早的結果
  function renderRange(list) {
    const box = $('rangeBar'); box.replaceChildren();
    const seg = el('div', 'range-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '時間範圍');
    [['recent', '最近兩個月'], ['all', '全部・依月份']].forEach(([k, label]) => {
      const b = el('button', 'range-b', label); b.type = 'button'; b.setAttribute('aria-pressed', String(state.range === k));
      b.onclick = () => { state.range = k; state.month = ''; if (k === 'all') loadArchive(); update(); $('newsTitle').scrollIntoView({ block: 'start', behavior: 'smooth' }); };
      seg.append(b);
    });
    box.append(seg);
    if (state.range === 'all') {
      if (!state.arc) { box.append(el('span', 'muted', '讀取歷史公告中…')); return; }
      const months = [...new Set(list.map((it) => it.posted.slice(0, 7)))];
      if (months.length > 1) {
        const mc = el('div', 'month-chips');
        [''].concat(months).forEach((m) => {
          const b = el('button', 'quick-chip' + (state.month === m ? ' on' : ''), m ? Number(m.slice(5)) + ' 月' : '全部月份'); b.type = 'button';
          b.setAttribute('aria-pressed', String(state.month === m));
          b.onclick = () => { state.month = m; update(); };
          mc.append(b);
        });
        box.append(mc);
      }
      const since = state.arc.since || '';
      box.append(el('p', 'muted range-note', '本學期' + (since ? '（' + Number(since.slice(5, 7)) + ' 月起）' : '') + '的學校公告、家長會網站與布達，依發布時間排列；學校已下架的也查得到。'));
    } else if (state.q) {
      if (!state.arc) { loadArchive(); return; }
      const ids = new Set(list.map((it) => it.id));
      const more = allItems().filter((it) => it.ai && !ids.has(it.id) && inScope(it) && pass(it)).length;
      if (more) { const b = el('button', 'more-btn', '更早的公告還有 ' + more + ' 則符合「' + state.q + '」，看全部 →'); b.type = 'button'; b.onclick = () => { state.range = 'all'; update(); }; box.append(b); }
    }
  }

  function renderStatus(d) {
    const up = new Date(d.updatedAt);
    $('updated').textContent = up.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) + ' 更新';
    window.DM.setUpdated(up);
    const bad = Object.values(d.sources || {}).filter((s) => s.state === 'error');
    $('sourceStatus').textContent = bad.length ? bad.map((s) => s.name).join('、') + ' 暫時抓不到，先顯示上次的資料' : '';
  }

  function update() {
    if (!state.data) return;
    syncUrl();
    document.body.dataset.scope = state.scope;
    renderScope();
    renderFacets();
    const items = filtered();
    const recent = state.data.items.filter((it) => it.ai && inScope(it) && (state.showStaff || it.ai.audience !== 'staff'));
    renderHero(recent.filter((it) => mine(it, state.grades)));
    // 看「全部」時只列消息，不重複顯示即將截止、賀報
    $('todoBlock').hidden = state.range === 'all';
    if (state.range === 'all') { $('honorBlock').hidden = true; renderNews(items); return; }
    renderTodos(items);
    renderHonors(items);
    renderNews(items);
  }

  // ---------- 手機的篩選面板 ----------
  const sheet = $('filters'), scrim = $('scrim');
  function openSheet() { sheet.classList.add('open'); scrim.hidden = false; document.body.classList.add('lock'); $('closeFilters').focus(); }
  function closeSheet() { sheet.classList.remove('open'); scrim.hidden = true; document.body.classList.remove('lock'); $('openFilters').focus(); }
  $('openFilters').onclick = openSheet;
  $('closeFilters').onclick = closeSheet;
  $('applyFilters').onclick = closeSheet;
  scrim.onclick = closeSheet;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet.classList.contains('open')) closeSheet(); });
  $('clearAll').onclick = clearAll;
  $('fStaff').onchange = (e) => { state.showStaff = e.target.checked; update(); };
  $('staffToggle').onclick = () => { state.showStaff = !state.showStaff; update(); };
  let timer;
  $('q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { state.q = e.target.value.trim(); update(); }, 200); });

  if (state.range === 'all') loadArchive();
  load().then((d) => {
    state.data = d;
    renderStatus(d);
    update();
    // 再即時讀一次家長會布達（剛存檔的布達馬上看得到）
    window.DM.live(d).then((d2) => { if (d2 !== d) { state.data = d2; update(); } store('lastVisit', new Date().toISOString()); });
  }).catch(() => {
    $('todos').replaceChildren(el('div', 'empty', '資料讀取失敗，請稍後再試'));
    $('updated').textContent = '';
  });
})();
