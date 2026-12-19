// 首頁、每週摘要、訂閱頁共用的工具
(function () {
  const SRC = { school: '學校官網', pa: '家長會網站', fb: '家長會粉專', board: '家長會布達', manual: '家長會布達' };
  const WD = ['日', '一', '二', '三', '四', '五', '六'];
  const GRADES = ['一年級', '二年級', '三年級', '四年級', '五年級', '六年級'];

  // 類別：顏色與圖示（圖示是固定的 SVG，不含外部資料）
  const P = (d) => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const CAT = {
    繳費: { bg: '#FFF0D2', fg: '#8A5200', icon: P('<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5"/>') },
    回條: { bg: '#E6EFFF', fg: '#1F4E8C', icon: P('<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 13l2 2 3-4"/>') },
    報名: { bg: '#E2F5EA', fg: '#17663F', icon: P('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>') },
    活動: { bg: '#FCE6EF', fg: '#9A2659', icon: P('<path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.8z"/>') },
    異動: { bg: '#FDE2DE', fg: '#A3261B', icon: P('<path d="M12 4 21 20H3z"/><path d="M12 10v4M12 17v.5"/>') },
    會議: { bg: '#ECE7FB', fg: '#553C9A', icon: P('<path d="M4 6h16v10H9l-5 4z"/>') },
    榮譽: { bg: '#FFF3C4', fg: '#7A5600', icon: P('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>') },
    行政: { bg: '#EDEFF2', fg: '#46505C', icon: P('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 10h8M8 14h5"/>') },
    資訊: { bg: '#E3F3F6', fg: '#1E5F6E', icon: P('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.5"/>') },
  };
  const CAT_ORDER = ['繳費', '回條', '報名', '異動', '活動', '會議', '榮譽', '行政', '資訊'];

  // 發布單位：學校看處室，其他看來源
  function org(it) {
    if (it.source === 'school') return (it.unit || '學校').split(/\s+/)[0];
    if (it.source === 'pa' || it.source === 'fb') return '家長會';
    if (it.source === 'board' || it.source === 'manual') return '家長會';
    return '其他';
  }

  function taipeiToday() {
    const q = new URLSearchParams(location.search).get('today'); // 測試用：?today=2026-12-09
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  const toDate = (s) => new Date(s + 'T00:00:00+08:00');
  const days = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
  const wd = (s) => WD[toDate(s).getDay()];
  const md = (s) => { const d = toDate(s); return (d.getMonth() + 1) + '/' + d.getDate() + '（' + wd(s) + '）'; };
  const gradeText = (g) => (!g || !g.length ? '全校' : g.map((x) => '一二三四五六'[x - 1]).join('、') + '年級');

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

  // 有截止日：建立當天的全天行程；沒有的話開啟空白日期，讓家長自己選
  function calendarUrl(it) {
    const p = new URLSearchParams({ action: 'TEMPLATE', text: (it.ai && it.ai.deadline ? '【截止】' : '') + it.title, details: ((it.ai && it.ai.summary) || '') + '\n' + (it.url || location.href.split('?')[0]) });
    if (it.ai && it.ai.deadline) {
      const d = it.ai.deadline.replace(/-/g, '');
      const next = new Date(toDate(it.ai.deadline).getTime() + 86400000);
      const n = next.getFullYear() + String(next.getMonth() + 1).padStart(2, '0') + String(next.getDate()).padStart(2, '0');
      p.set('dates', d + '/' + n);
    }
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }

  function shareText(it) {
    const lines = ['【東門資訊站】' + it.title];
    if (it.ai && it.ai.summary) lines.push(it.ai.summary);
    if (it.ai && it.ai.deadline) lines.push('截止：' + md(it.ai.deadline));
    lines.push((it.url ? '原文：' + it.url : '東門資訊站：' + location.href.split('?')[0]));
    return lines.join('\n');
  }
  const lineShareUrl = (text) => 'https://line.me/R/share?text=' + encodeURIComponent(text);

  // Google 雲端硬碟的圖片影片（檔案設為「知道連結的人可以檢視」）
  const okId = (id) => /^[\w-]{10,}$/.test(String(id || ''));
  const thumbUrl = (id, w) => 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (w || 600);
  const viewUrl = (id) => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';
  const previewUrl = (id) => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview';
  // 範圍：家長會（布達、家長會網站、粉專）或學校官網
  const scopeOf = (it) => (it.source === 'school' ? 'school' : 'pa');

  window.DM = { okId, thumbUrl, viewUrl, previewUrl, scopeOf, SRC, GRADES, CAT, CAT_ORDER, org, taipeiToday, days, wd, md, gradeText, store, load, mine, calendarUrl, shareText, lineShareUrl };
})();
