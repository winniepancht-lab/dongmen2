// 首頁與每週摘要頁共用的工具
(function () {
  const SRC = { school: '學校官網', pa: '家長會網站', fb: '家長會粉專', manual: '幹部轉傳' };
  const WD = ['日', '一', '二', '三', '四', '五', '六'];

  function taipeiToday() {
    const q = new URLSearchParams(location.search).get('today'); // 測試用：?today=2026-12-09
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  const toDate = (s) => new Date(s + 'T00:00:00+08:00');
  const days = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
  const md = (s) => { const d = toDate(s); return (d.getMonth() + 1) + '/' + d.getDate() + '（' + WD[d.getDay()] + '）'; };
  const gradeText = (g) => (!g || !g.length ? '全校' : g.length === 1 ? '一二三四五六'[g[0] - 1] + '年級' : g.map((x) => '一二三四五六'[x - 1]).join('、') + '年級');

  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem('dm:' + key));
      localStorage.setItem('dm:' + key, JSON.stringify(val));
    } catch (e) { return null; }
  }

  async function load() {
    const res = await fetch('data/items.json?t=' + Date.now());
    if (!res.ok) throw new Error('資料讀取失敗');
    return res.json();
  }

  function mine(it, grades) {
    const g = (it.ai && it.ai.grades) || [];
    return !grades.length || !g.length || g.some((x) => grades.includes(x));
  }

  function calendarUrl(it) {
    const d = it.ai.deadline.replace(/-/g, '');
    const next = new Date(toDate(it.ai.deadline).getTime() + 86400000);
    const n = next.getFullYear() + String(next.getMonth() + 1).padStart(2, '0') + String(next.getDate()).padStart(2, '0');
    const p = new URLSearchParams({ action: 'TEMPLATE', text: '【截止】' + it.title, dates: d + '/' + n, details: (it.ai.summary || '') + '\n' + (it.url || '') });
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }

  function shareText(it) {
    const lines = ['【東門資訊站】' + it.title];
    if (it.ai && it.ai.summary) lines.push(it.ai.summary);
    if (it.ai && it.ai.deadline) lines.push('截止：' + md(it.ai.deadline));
    if (it.url) lines.push('原文：' + it.url);
    return lines.join('\n');
  }
  const lineShareUrl = (text) => 'https://line.me/R/share?text=' + encodeURIComponent(text);

  window.DM = { SRC, taipeiToday, days, md, gradeText, store, load, mine, calendarUrl, shareText, lineShareUrl };
})();
