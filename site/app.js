// 首頁：所有外部內容一律用 textContent 放進畫面，不用 innerHTML，避免被注入
(function () {
  const { SRC, taipeiToday, days, md, gradeText, store, load, mine, calendarUrl, shareText, lineShareUrl } = window.DM;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  const today = taipeiToday();
  const state = {
    grades: store('grades') || [],
    showStaff: false,
    q: '',
    lastVisit: store('lastVisit'),
    data: null,
  };

  function renderChips() {
    const box = $('gradeChips');
    box.replaceChildren();
    ['全部', '一年級', '二年級', '三年級', '四年級', '五年級', '六年級'].forEach((label, v) => {
      const b = el('button', 'chip', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(v === 0 ? state.grades.length === 0 : state.grades.includes(v)));
      b.onclick = () => {
        state.grades = v === 0 ? [] : state.grades.includes(v) ? state.grades.filter((x) => x !== v) : [...state.grades, v].sort();
        store('grades', state.grades);
        render();
      };
      box.append(b);
    });
  }

  function isNew(it) {
    if (state.lastVisit) return (it.postedAt || '') > state.lastVisit;
    return days(it.posted, today) <= 1;
  }

  function matches(it) {
    if (!state.q) return true;
    const hay = (it.title + ' ' + (it.ai.summary || '') + ' ' + (it.unit || '')).toLowerCase();
    return state.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
  }

  function renderAlerts(items) {
    const box = $('alerts');
    box.replaceChildren();
    items.filter((it) => it.ai.urgent && days(it.posted, today) <= 3).forEach((it) => {
      const wrap = el('div', 'alert');
      const inner = el('div', 'wrap');
      const txt = el('div');
      txt.append(el('strong', '', '緊急：' + it.title + '　'));
      if (it.ai.summary) txt.append(document.createTextNode(it.ai.summary + ' '));
      if (it.url) { const a = el('a', '', '看原文'); a.href = it.url; a.target = '_blank'; a.rel = 'noopener'; txt.append(a); }
      inner.append(txt);
      wrap.append(inner);
      box.append(wrap);
    });
  }

  function renderTodos(items) {
    const box = $('todos');
    box.replaceChildren();
    const list = items
      .filter((it) => it.ai.deadline && days(today, it.ai.deadline) >= 0 && it.ai.audience === 'parent')
      .sort((a, b) => a.ai.deadline.localeCompare(b.ai.deadline));
    $('todoCount').textContent = list.length + ' 件';
    if (!list.length) { box.append(el('div', 'empty', state.q ? '沒有符合的待辦' : '目前沒有要處理的事')); return; }
    const tpl = $('tplTodo');
    list.forEach((it) => {
      const n = tpl.content.firstElementChild.cloneNode(true);
      const left = days(today, it.ai.deadline);
      if (left <= 3) n.classList.add('hot');
      n.querySelector('.count b').textContent = left === 0 ? '今天' : left;
      n.querySelector('.count small').textContent = left === 0 ? '截止' : '天後截止';
      n.querySelector('.meta').textContent = [it.ai.category, gradeText(it.ai.grades), md(it.ai.deadline) + ' 截止', SRC[it.source]].join('・');
      n.querySelector('h3').textContent = it.title;
      n.querySelector('.sum').textContent = it.ai.summary || '';
      n.querySelector('.cal').href = calendarUrl(it);
      n.querySelector('.share').href = lineShareUrl(shareText(it));
      const link = n.querySelector('.link');
      if (it.url) link.href = it.url; else link.remove();
      box.append(n);
    });
  }

  function renderNews(items) {
    const box = $('news');
    box.replaceChildren();
    const pool = items.filter((it) => !(it.ai.audience === 'parent' && it.ai.deadline && days(today, it.ai.deadline) >= 0));
    const staffN = pool.filter((it) => it.ai.audience === 'staff').length;
    const list = pool.filter((it) => state.showStaff || state.q || it.ai.audience !== 'staff');
    const groups = [
      ['今天', (it) => days(it.posted, today) <= 0],
      ['這週', (it) => { const d = days(it.posted, today); return d > 0 && d <= 7; }],
      ['更早', (it) => days(it.posted, today) > 7],
    ];
    let newN = 0;
    groups.forEach(([label, f]) => {
      const g = list.filter(f);
      if (!g.length) return;
      box.append(el('h3', 'group-label', label));
      const ul = el('div', 'list');
      g.forEach((it) => {
        const a = el('a', 'item');
        if (it.url) { a.href = it.url; a.target = '_blank'; a.rel = 'noopener'; }
        const meta = el('div', 'item-meta');
        if (isNew(it)) { meta.append(el('span', 'dot')); newN++; }
        meta.append(el('span', 'src src-' + it.source, SRC[it.source]));
        meta.append(el('span', '', '・' + (it.unit || '') + (it.ai.audience === 'staff' ? '・給老師／行政' : it.ai.audience === 'external' ? '・轉知校外資訊' : '')));
        a.append(meta, el('div', 'item-title', it.title));
        if (it.ai.summary) a.append(el('div', 'item-sum', it.ai.summary));
        ul.append(a);
      });
      box.append(ul);
    });
    if (!list.length) box.append(el('div', 'empty', state.q ? '找不到符合的公告' : '目前沒有消息'));
    $('newCount').textContent = newN ? newN + ' 則是新的' : '';
    const t = $('staffToggle');
    t.hidden = !staffN || !!state.q;
    t.textContent = state.showStaff ? '收起給老師／行政的公告' : '另有 ' + staffN + ' 則給老師／行政的公告，點此展開';
  }

  function renderStatus(d) {
    const up = new Date(d.updatedAt);
    $('updated').textContent = (up.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })) + ' 更新';
    const box = $('sourceStatus');
    box.replaceChildren();
    const bad = Object.values(d.sources || {}).filter((s) => s.state === 'error');
    if (bad.length) box.append(el('span', 'warn', bad.map((s) => s.name).join('、') + ' 暫時抓不到，先顯示上次的資料'));
  }

  function render() {
    if (!state.data) return;
    renderChips();
    const items = state.data.items.filter((it) => it.ai && mine(it, state.grades) && matches(it));
    renderAlerts(state.data.items.filter((it) => it.ai));
    renderTodos(items);
    renderNews(items);
  }

  $('staffToggle').onclick = () => { state.showStaff = !state.showStaff; render(); };
  $('searchToggle').onclick = () => {
    const row = $('searchRow');
    row.hidden = !row.hidden;
    $('searchToggle').setAttribute('aria-expanded', String(!row.hidden));
    if (!row.hidden) $('q').focus(); else { $('q').value = ''; state.q = ''; render(); }
  };
  $('q').addEventListener('input', (e) => { state.q = e.target.value.trim(); render(); });

  renderChips();
  load().then((d) => {
    state.data = d;
    renderStatus(d);
    render();
    // 記下這次來訪時間，下次用來標「新」
    store('lastVisit', new Date().toISOString());
  }).catch(() => {
    $('todos').replaceChildren(el('div', 'empty', '資料讀取失敗，請稍後再試'));
    $('updated').textContent = '';
  });
})();
