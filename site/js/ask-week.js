// 家代提問週報：這一週新的提問、有新回覆的提問、還在追蹤的事，依類別整理；可複製成 LINE 文字
(() => {
  const { $, E, md, wd } = H;
  const day = (s) => String(s || '').slice(0, 10);
  const ST = { 追蹤中: 'wait', 已回覆: 'ok', 已結案: 'done' };
  (async () => {
    let d;
    try { d = await DM.liveJson('issues', 'issues.json'); } catch (e) { $('rep').innerHTML = '<div class="empty">資料暫時載入失敗，請稍後重新整理 🙏</div>'; return; }
    const L = (d.issues || []).map((x) => Object.assign({ replies: [], sub: '', summary: '' }, x));
    const cats = (d.cats || []).map((c) => c.name);
    const today = DM.taipeiToday();
    const param = new URLSearchParams(location.search).get('w');
    const k = H.monday(H.norm(param) || today), end = H.addDays(k, 6), inW = (s) => day(s) >= k && day(s) <= end;
    const fresh = L.filter((x) => inW(x.created || x.date));
    const answered = L.filter((x) => !fresh.includes(x) && x.replies.some((r) => inW(r.at)));
    const open = L.filter((x) => x.status === '追蹤中' && !fresh.includes(x) && day(x.created || x.date) <= end);
    document.title = `${md(k)}–${md(end)} 家代提問週報・東門資訊站`;
    $('nav').innerHTML = `<a href="?w=${H.addDays(k, -7)}">‹ 上一週</a><a href="?w=${H.monday(today)}">本週</a><a href="?w=${H.addDays(k, 7)}">下一週 ›</a><button onclick="DM.printPage()">🖨️ 列印／存成 PDF</button>`;
    const byCat = (list) => cats.concat(['其他']).filter((c, i, a) => a.indexOf(c) === i).map((c) => [c, list.filter((x) => (x.main || '其他') === c)]).filter(([, l]) => l.length);
    const last = (x) => x.replies[x.replies.length - 1];
    const card = (x, showNew) => { const r = last(x), rs = showNew ? x.replies.filter((y) => inW(y.at)).slice(-1)[0] || r : r;
      return `<div class="aw-card"><span class="chip ${ST[x.status] || 'in'}">${E(x.status)}</span> <span class="aw-cat">${E(x.main)}${x.sub ? '・' + E(x.sub) : ''}・${md(day(x.created || x.date))}${x.asks > 1 ? `・${x.asks} 位家代反映` : ''}</span>
<h3>${E(x.title)}</h3>${x.summary ? `<p>${E(x.summary)}</p>` : ''}${rs ? `<div class="rep"><b>${E(rs.by)}回覆${rs.at ? `（${md(day(rs.at))}）` : ''}</b>\n${E(rs.text)}</div>` : ''}
<a class="more" href="issues.html#i-${encodeURIComponent(x.id)}">看完整內容 ›</a></div>`; };
    const sec = (title, list, showNew) => list.length ? `<h2>${title}（${list.length}）</h2>` + byCat(list).map(([c, l]) => `<h3 class="mu" style="margin:14px 0 0;font-size:.95rem">${E(c)}</h3>` + l.map((x) => card(x, showNew)).join('')).join('') : '';
    let h = `<h1>🙋 家代提問週報 <small>${md(k)}（一）– ${md(end)}（日）</small></h1><p class="mu">這一週家代向家長會提出的問題、學校與家長會的回覆，依類別整理。</p>`;
    h += `<div class="st"><div><b>${fresh.length}</b>🆕 本週新提問</div><div><b>${answered.length}</b>💬 之前提問有新回覆</div><div><b>${open.length}</b>⏳ 仍在追蹤</div></div>`;
    if (!fresh.length && !answered.length) h += '<div class="empty">🌱 這一週沒有新的提問或回覆</div>';
    h += sec('🆕 本週新提問', fresh) + sec('💬 有新回覆', answered, true) + sec('⏳ 仍在追蹤', open);
    // 給家代轉貼到班群的文字
    const T = [`🙋 東門資訊站｜家代提問週報 ${md(k)}–${md(end)}`];
    const lines = (title, list) => { if (!list.length) return; T.push('', title); byCat(list).forEach(([c, l]) => l.forEach((x) => { const r = last(x); T.push(`・【${c}】${x.title}${r ? '（' + r.by + '已回覆）' : '（追蹤中）'}`); })); };
    lines('🆕 本週新提問', fresh); lines('💬 有新回覆', answered); lines('⏳ 仍在追蹤', open);
    if (T.length === 1) T.push('', '這週沒有新的提問或回覆。');
    T.push('', '完整內容 👉 ' + DM.homeUrl() + 'ask-week.html?w=' + k);
    h += `<div class="aw-copy"><h2>複製到 LINE</h2><textarea id="awText" aria-label="週報文字">${E(T.join('\n'))}</textarea><button id="awCopy">📋 複製</button></div>`;
    $('rep').innerHTML = h;
    $('awCopy').onclick = () => { const t = $('awText').value; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { $('awCopy').textContent = '✅ 已複製'; }, () => { $('awText').select(); document.execCommand('copy'); }); };
  })();
})();
