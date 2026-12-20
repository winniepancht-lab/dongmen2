// 家代提問專區。外部來的文字一律用 textContent，不用 innerHTML。
(function () {
  const { okId, thumbUrl, md, store, lineShareUrl, homeUrl, openViewer, linkify } = window.DM;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  const ST = { 追蹤中: 'track', 已回覆: 'replied', 已結案: 'closed' };
  const url = new URLSearchParams(location.search);
  const state = { q: url.get('q') || '', cat: url.get('c') || '', sub: url.get('sub') || '', st: url.get('st') || '', rel: url.get('rel') || '', sort: store('issSort') || 'new', data: null, open: location.hash.replace('#i-', '') };
  window.DM.chrome('issues');
  $('q').value = state.q; $('sort').value = state.sort;

  const color = (main) => { const c = (state.data.cats || []).find((x) => x.name === main); return c ? c.color : '#46505C'; };
  const lastReply = (x) => x.replies[x.replies.length - 1];
  const text = (x) => [x.title, x.summary, x.main, x.sub, x.replies.map((r) => r.by + r.text).join(' '), x.related.map((r) => r.title).join(' '), x.tl.map((t) => t.t).join(' '), x.qa.map((t) => t.q + t.a).join(' ')].join(' ').toLowerCase();
  const TLN = { 通報: '① 事件發生與通報經過', 查核: '② 當日與後續查核', 說明: '③ 校方與營養師正式說明', 改善: '④ 後續預防與改善措施', 進度: '進度更新', 提問: '家代提問' };

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q); if (state.cat) p.set('c', state.cat); if (state.sub) p.set('sub', state.sub); if (state.st) p.set('st', state.st); if (state.rel) p.set('rel', state.rel);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash);
  }
  function base() {
    const q = state.q.trim().toLowerCase();
    return state.data.issues.filter((x) => (!q || q.split(/\s+/).every((w) => text(x).includes(w))) && (!state.rel || x.related.some((r) => r.id === state.rel)));
  }

  function renderStats() {
    const l = state.data.issues, box = $('issStats');
    box.replaceChildren();
    [['議題', l.length], ['已回覆', l.filter((x) => x.status !== '追蹤中').length], ['追蹤中', l.filter((x) => x.status === '追蹤中').length]].forEach(([k, n]) => {
      const s = el('div', 'stat'); s.append(el('b', '', String(n)), el('span', '', k)); box.append(s);
    });
  }
  function renderCats(list) {
    const box = $('catList'); box.replaceChildren();
    const all = el('button', 'cat-row' + (state.cat ? '' : ' on')); all.type = 'button';
    all.append(el('span', 'cat-dot'), el('span', 'cat-name', '全部'), el('span', 'cat-n', String(list.length)));
    all.onclick = () => { state.cat = ''; state.sub = ''; update(); };
    box.append(all);
    const max = Math.max(1, ...state.data.cats.map((c) => list.filter((x) => x.main === c.name).length));
    state.data.cats.forEach((c) => {
      const n = list.filter((x) => x.main === c.name).length;
      if (!n && state.cat !== c.name) return;
      const b = el('button', 'cat-row' + (state.cat === c.name ? ' on' : '')); b.type = 'button';
      const dot = el('span', 'cat-dot'); dot.style.background = c.color;
      const bar = el('span', 'cat-bar'); const f = el('span'); f.style.width = Math.round((n / max) * 100) + '%'; f.style.background = c.color; bar.append(f);
      const name = el('span', 'cat-name', c.name); name.append(bar);
      b.append(dot, name, el('span', 'cat-n', String(n)));
      b.onclick = () => { state.cat = state.cat === c.name ? '' : c.name; state.sub = ''; update(); };
      box.append(b);
    });
    const subs = $('subRow'); subs.replaceChildren();
    const c = state.data.cats.find((x) => x.name === state.cat);
    subs.hidden = !c;
    if (c) {
      const inCat = list.filter((x) => x.main === c.name);
      [''].concat(c.subs).forEach((s) => {
        const n = s ? inCat.filter((x) => x.sub === s).length : inCat.length;
        if (s && !n) return;
        const b = el('button', 'chip', (s || '全部' + c.name) + ' ' + n); b.type = 'button';
        b.setAttribute('aria-pressed', String(state.sub === s));
        b.onclick = () => { state.sub = s; update(); };
        subs.append(b);
      });
    }
  }
  function renderSeg(list) {
    const box = $('stSeg'); box.replaceChildren();
    [['', '全部'], ['追蹤中', '追蹤中'], ['已回覆', '已回覆'], ['已結案', '已結案']].forEach(([v, label]) => {
      const n = v ? list.filter((x) => x.status === v).length : list.length;
      const b = el('button', 'seg-b', label + ' ' + n); b.type = 'button';
      b.setAttribute('aria-pressed', String(state.st === v));
      b.onclick = () => { state.st = v; update(); };
      box.append(b);
    });
  }

  function shareText(x) {
    const r = lastReply(x);
    return ['【東門資訊站・家代提問】' + x.title, x.summary, r ? '▶ ' + r.by + '回覆：' + (r.text.length > 300 ? r.text.slice(0, 300) + '…' : r.text) : '▶ 家長會追蹤中', homeUrl() + 'issues.html#i-' + x.id].filter(Boolean).join('\n');
  }
  function relLink(r) {
    const a = el('a', 'rel-link', (r.src ? '【' + r.src + '】' : '') + r.title);
    a.href = r.url || './?q=' + encodeURIComponent(r.title) + '&s=' + (r.src === '學校' ? 'school' : 'pa');
    if (r.url) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }
  function card(x) {
    const open = state.open === x.id;
    const c = el('article', 'iss ' + (ST[x.status] || 'track') + (x.pinned ? ' pinned' : '') + (x.major ? ' major' : '') + (open ? ' hl' : '')); c.id = 'i-' + x.id;
    const meta = el('div', 'iss-meta');
    const cat = el('span', 'iss-cat', x.main + (x.sub ? '・' + x.sub : '')); cat.style.color = color(x.main); cat.style.background = color(x.main) + '14';
    meta.append(el('span', 'iss-st', x.status), cat);
    if (x.major) meta.append(el('span', 'iss-major', '📣 重大事件'));
    else if (x.pinned) meta.append(el('span', 'iss-pin', '置頂'));
    meta.append(el('span', 'muted', md(x.created)));
    c.append(meta, el('h3', 'iss-title', x.title));
    if (x.summary) c.append(linkify(el('p', 'iss-sum'), x.summary));
    const r = lastReply(x);
    const det = el('details', 'iss-more'); det.open = open;
    if (r) {
      const box = el('div', 'iss-reply'); box.append(el('b', '', r.by + '回覆' + (r.at ? '（' + md(r.at) + '）' : '')), linkify(el('p'), r.text));
      c.append(box);
    } else if (x.status === '追蹤中') c.append(el('p', 'iss-wait', '家長會追蹤中，有回覆會更新在這裡。'));
    const more = x.replies.length > 1 || x.related.length || x.media.length || x.tl.length || x.qa.length;
    const sum = el('summary', 'iss-more-s', more ? '看完整內容' + (x.tl.length ? '（時間軸 ' + x.tl.length + ' 段）' : x.replies.length > 1 ? '（' + x.replies.length + ' 則回覆）' : '') + ' ▾' : '分享與連結 ▾');
    det.append(sum);
    // 時間軸：重大事件固定四階段，還沒有內容的顯示「尚待更新」
    if (x.tl.length || x.major) {
      const tl = el('div', 'iss-tl');
      const kinds = x.major ? ['通報', '查核', '說明', '改善'] : [];
      kinds.forEach((k) => { if (!x.tl.some((t) => t.k === k)) x.tl.push({ k, d: '', t: '', todo: true }); });
      const order = (t) => { const i = kinds.indexOf(t.k); return x.major && i >= 0 ? i : 9; };
      x.tl.slice().sort((a, b) => order(a) - order(b) || String(a.d).localeCompare(String(b.d))).forEach((t) => {
        const r = el('div', 'tl-row k-' + t.k + (t.todo ? ' tbd' : ''));
        r.append(el('b', '', (TLN[t.k] || t.k) + (t.d ? '　' + md(t.d) : '')), t.todo ? el('p', '', '尚待更新') : linkify(el('p'), t.t));
        tl.append(r);
      });
      det.append(tl);
    }
    if (x.qa.length) {
      const qa = el('div', 'iss-qa');
      qa.append(el('b', 'iss-qa-h', '常見問題'));
      x.qa.forEach((t) => { const d = el('details', 'qa-i'); d.append(el('summary', '', 'Q：' + t.q), linkify(el('p'), t.a ? 'A：' + t.a : 'A：尚待回覆')); qa.append(d); });
      det.append(qa);
    }
    x.replies.slice(0, -1).reverse().forEach((y) => { const b = el('div', 'iss-reply old'); b.append(el('b', '', y.by + '回覆' + (y.at ? '（' + md(y.at) + '）' : '')), linkify(el('p'), y.text)); det.append(b); });
    if (x.related.length) { const rl = el('div', 'iss-rel'); rl.append(el('span', 'muted', '相關公告')); x.related.forEach((y) => rl.append(relLink(y))); det.append(rl); }
    if (x.media.length) {
      const ms = el('div', 'iss-media');
      x.media.filter((m) => okId(m.id)).forEach((m) => {
        const fig = el('figure', 'iss-fig');
        const a = el('button', 'iss-th'); a.type = 'button'; a.setAttribute('aria-label', m.type === 'video' ? '播放影片' : m.type === 'file' ? '看附件' : '看大圖');
        if (m.type !== 'file') { const img = el('img'); img.src = thumbUrl(m.id, 400); img.alt = m.cap || m.name || '照片'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.onerror = () => { img.remove(); a.append(el('span', '', m.type === 'video' ? '▶ 影片' : '照片')); }; a.append(img); if (m.type === 'video') a.append(el('span', 'play', '▶')); }
        else a.append(el('span', '', '📄 ' + ((m.name || '附件').match(/\.(\w+)$/) || ['', '檔案'])[1].toUpperCase() + '\n' + (m.name || '').replace(/\.\w+$/, '').slice(0, 16)));
        a.onclick = () => openViewer(m, m.cap || m.name || x.title);
        fig.append(a);
        if (m.cap) fig.append(el('figcaption', '', m.cap));
        ms.append(fig);
      });
      det.append(ms);
    }
    const act = el('div', 'actions small');
    const sh = el('a', 'act share', '分享 LINE'); sh.href = lineShareUrl(shareText(x)); sh.target = '_blank'; sh.rel = 'noopener';
    const cp = el('button', 'act more', '複製連結'); cp.type = 'button';
    cp.onclick = () => { const u = homeUrl() + 'issues.html#i-' + x.id; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => { cp.textContent = '已複製'; }, () => prompt('請複製：', u)); };
    act.append(sh, cp);
    det.append(act);
    c.append(det);
    if (x.asks > 1) c.append(el('p', 'iss-asks', x.asks + ' 位家代反映過'));
    return c;
  }

  function update() {
    syncUrl();
    const b = base();
    renderCats(b);
    const inCat = b.filter((x) => (!state.cat || x.main === state.cat) && (!state.sub || x.sub === state.sub));
    renderSeg(inCat);
    const l = inCat.filter((x) => !state.st || x.status === state.st);
    const by = { new: (a, b) => b.created.localeCompare(a.created), asks: (a, b) => b.asks - a.asks || b.created.localeCompare(a.created), reply: (a, b) => ((lastReply(b) || {}).at || '').localeCompare((lastReply(a) || {}).at || '') };
    l.sort((a, b) => (b.pinned - a.pinned) || by[state.sort](a, b));
    const rn = $('relNote');
    rn.hidden = !state.rel;
    if (state.rel) {
      const r = state.data.issues.flatMap((x) => x.related).find((y) => y.id === state.rel);
      rn.replaceChildren(el('span', '', '只看跟這則公告有關的提問：' + (r ? r.title : '')));
      const x = el('button', 'act more', '看全部'); x.type = 'button'; x.onclick = () => { state.rel = ''; update(); }; rn.append(x);
    }
    $('count').textContent = l.length ? '共 ' + l.length + ' 則' : '';
    const box = $('issues'); box.replaceChildren();
    if (!l.length) {
      const e = el('div', 'empty');
      e.append(el('span', 'empty-emoji', '🔍'), el('span', '', state.data.issues.length ? '這個條件下沒有提問，換個關鍵字或類別看看' : '目前還沒有公開的提問'));
      box.append(e);
    } else l.forEach((x) => box.append(card(x)));
    if (state.open) { const t = $('i-' + state.open); if (t) { t.scrollIntoView({ block: 'start' }); state.open = ''; } }
  }

  let timer;
  $('q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.q = $('q').value; update(); }, 200); });
  $('sort').onchange = () => { state.sort = $('sort').value; store('issSort', state.sort); update(); };
  window.addEventListener('hashchange', () => { state.open = location.hash.replace('#i-', ''); update(); });

  window.DM.liveJson('issues', 'issues.json').catch(() => ({ cats: [], issues: [] })).then((d) => {
    state.data = { cats: d.cats || [], issues: (d.issues || []).map((x) => ({ replies: [], related: [], media: [], tl: [], qa: [], asks: 1, sub: '', summary: '', ...x })) };
    if (d.updatedAt) $('updated').textContent = '家代提問・' + md(d.updatedAt.slice(0, 10)) + ' 更新';
    renderStats();
    update();
  });
})();
