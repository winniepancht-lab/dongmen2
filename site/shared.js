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

  // 資料：先讀 GitHub 整理好的 data/items.json（學校、家長會網站），再「即時」向管理後台讀家長會布達。
  // 布達存檔後，家長重新整理就看得到，不用等 GitHub 排程。
  const GAS = () => (window.CONFIG || {}).GAS_URL;
  async function load() {
    const res = await fetch('data/items.json?t=' + Date.now());
    if (!res.ok) throw new Error('資料讀取失敗');
    return res.json();
  }
  async function live(d) {
    if (!GAS()) return d;
    try {
      const [raw, lib] = await Promise.all([fetch(GAS() + '?api=items&t=' + Date.now()).then((r) => r.json()), import('./lib/board.js')]);
      if (!raw || !Array.isArray(raw.items)) return d;
      const board = lib.normalize(raw);
      const others = (d.items || []).filter((x) => x.source !== 'board');
      const items = others.concat(board).sort((a, b) => String(b.postedAt || b.posted).localeCompare(String(a.postedAt || a.posted)));
      return Object.assign({}, d, { items, live: new Date().toISOString() });
    } catch (e) { return d; }
  }
  // 家代提問、網站設定：一樣先讀即時資料，讀不到才用 GitHub 整理好的檔案
  async function liveJson(api, file) {
    if (GAS()) { try { const r = await fetch(GAS() + '?api=' + api + '&t=' + Date.now()); const j = await r.json(); if (j && !j.error && !j.status) return j; } catch (e) {} }
    const r = await fetch('data/' + file + '?t=' + Date.now()); if (!r.ok) throw new Error('讀取失敗'); return r.json();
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

  // 分享到 LINE：mode = 'short'（濃縮摘要）或 'full'（全文，只有家長會布達有完整內文）
  const homeUrl = () => location.href.replace(/[^/]*([?#].*)?$/, '');
  const hasFull = (it) => !!(it.full && it.text && it.text.replace(/\s/g, '').length > ((it.ai && it.ai.summary) || '').replace(/\s/g, '').length + 20);
  function shareText(it, mode) {
    const tail = it.url ? '原文：' + it.url : '東門資訊站：' + homeUrl() + '?q=' + encodeURIComponent(it.title);
    if (mode === 'full' && hasFull(it)) {
      let body = it.text.trim().split('\n').filter((ln, i) => !(i < 4 && ln.trim() && it.title.includes(ln.replace(/^\[[^\]]*\]\s*/, '').trim()))).join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (body.length > 2500) body = body.slice(0, 2500) + '…（全文太長，請看網站）';
      const files = (it.media || []).length + (it.attachments || []).length;
      return ['【東門資訊站】' + it.title, '', body, files ? '\n（附件 ' + files + ' 個，請到網站查看）' : '', tail].filter((x, i) => x !== '' || i === 1).join('\n');
    }
    const lines = ['【東門資訊站】' + it.title];
    if (it.ai && it.ai.summary) lines.push(it.ai.summary);
    if (it.ai && it.ai.deadline) lines.push('截止：' + md(it.ai.deadline));
    lines.push(tail);
    return lines.join('\n');
  }

  // 相關網站：後台「網站連結」設定，讀不到時用預設
  const DEFAULT_LINKS = [
    { name: '學校官網', url: 'https://www.tmps.tp.edu.tw/nss/p/index', note: '東門國小校園資訊網' },
    { name: '家長會官網', url: 'https://uschoolnet.ai/pa/3', note: '家長會公告、募款、檔案' },
    { name: '教育部校園食材登錄平台', url: 'https://fatraceschool.k12ea.gov.tw/frontend/search.html?school=353606', note: '東門國小每日官方菜單與食材來源' },
  ];
  let sitePromise = null;
  function loadSite() {
    if (!sitePromise) sitePromise = liveJson('site', 'site.json').catch(() => ({}))
      .then((d) => ({ links: d.links && d.links.length ? d.links : DEFAULT_LINKS, credit: d.credit || '115 學年度 東門國小家長會 製作', contact: d.contact || '', vapidPublic: d.vapidPublic || '', version: d.version || '' }));
    return sitePromise;
  }
  const LINK_ICON = { 學校官網: '🏫', 家長會官網: '🤝', 學校粉絲頁: '📘', 家長會粉絲頁: '📘', 試菜網: '🍱', 教育部校園食材登錄平台: '🥗' };
  function renderLinks(box) {
    if (!box) return;
    loadSite().then(({ links }) => {
      box.replaceChildren();
      const h = document.createElement('h2'); h.className = 'links-h'; h.textContent = '相關網站'; box.append(h);
      const grid = document.createElement('div'); grid.className = 'links-grid';
      links.filter((l) => /^https?:\/\//.test(l.url) && !/115dmpa?slunch/.test(l.url)).forEach((l) => {
        const a = document.createElement('a'); a.className = 'site-link'; a.href = l.url; a.target = '_blank'; a.rel = 'noopener';
        const ic = document.createElement('span'); ic.className = 'site-link-ic'; ic.setAttribute('aria-hidden', 'true'); ic.textContent = LINK_ICON[l.name] || (/facebook|fb\.com/.test(l.url) ? '📘' : '🔗');
        const t = document.createElement('span'); t.className = 'site-link-t';
        const b = document.createElement('b'); b.textContent = l.name; t.append(b);
        if (l.note) { const n = document.createElement('small'); n.textContent = l.note; t.append(n); }
        a.append(ic, t); grid.append(a);
      });
      box.append(grid);
    });
  }
  // 各頁共用的上方導覽
  // 各頁共用的上方導覽：每一格寫清楚「是什麼」，手機上排成一列五格
  const NAV = [
    ['./', 'home', '📢', '公告整理', '學校＋家長會'],
    ['issues.html', 'issues', '🙋', '家代提問', '問題與回覆'],
    ['lunch.html', 'lunch', '🍱', '午餐試菜', '試菜紀錄'],
    ['digest.html', 'weekly', '📅', '每週摘要', '公告・試菜・提問'],
    ['subscribe.html', 'subscribe', '🔔', '訂閱', '行事曆・通知'],
  ];
  function renderNav(box, cur) {
    if (!box) return;
    box.classList.add('site-nav2');
    NAV.forEach(([href, k, ic, label, sub]) => {
      const a = document.createElement('a'); a.href = href; a.className = 'nav-a';
      const i = document.createElement('span'); i.className = 'nav-ic'; i.textContent = ic; i.setAttribute('aria-hidden', 'true');
      const t = document.createElement('span'); t.className = 'nav-t'; t.textContent = label;
      const s2 = document.createElement('span'); s2.className = 'nav-s'; s2.textContent = sub;
      a.append(i, t, s2);
      if (k === cur || (cur === 'digest' || cur === 'week' || cur === 'askweek') && k === 'weekly') a.setAttribute('aria-current', 'page');
      box.append(a);
    });
  }
  // 每週摘要頁、試菜週報頁上方的切換
  function weekSwitch(box, cur) {
    if (!box) return;
    box.className = 'week-switch'; box.setAttribute('role', 'tablist');
    [['digest.html', 'digest', '📢 公告摘要', '轉貼到班群'], ['week.html', 'week', '🍱 試菜週報', '菜色與照片'], ['ask-week.html', 'askweek', '🙋 提問週報', '提問與回覆']].forEach(([href, k, label, sub]) => {
      const a = document.createElement('a'); a.href = href; a.setAttribute('role', 'tab');
      if (k === cur) a.setAttribute('aria-selected', 'true');
      const b = document.createElement('b'); b.textContent = label; const sm = document.createElement('small'); sm.textContent = sub;
      a.append(b, sm); box.append(a);
    });
  }
  // 文字裡的網址變成短連結（只顯示網站名稱），長網址不會把版面撐破
  function linkify(node, text) {
    String(text || '').split(/(https?:\/\/[^\s，。、）)」]+)/).forEach((part) => {
      if (/^https?:\/\//.test(part)) {
        const a = document.createElement('a'); a.href = part; a.target = '_blank'; a.rel = 'noopener'; a.className = 'auto-link';
        let host = ''; try { host = new URL(part).hostname.replace(/^www\./, ''); } catch (e) {}
        a.textContent = (/tmps\.tp\.edu\.tw/.test(host) ? '學校官網' : host || '連結') + ' ↗';
        node.append(a);
      } else if (part) node.append(part);
    });
    return node;
  }

  // 頁尾的最後更新時間（首頁讀到資料後填入；頁尾先畫好或後畫好都可以）
  let updatedText = '';
  function setUpdated(d) {
    const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).forEach((x) => { p[x.type] = x.value; });
    updatedText = '｜最後更新：' + p.year + '/' + p.month + '/' + p.day + ' ' + p.hour + ':' + p.minute;
    const s = document.getElementById('footUpdated'); if (s) s.textContent = updatedText;
  }

  // 頁尾：製作資訊、聯絡方式（後台「網站設定」可以改）
  function renderFooter(box) {
    if (!box) return;
    loadSite().then((d) => {
      box.replaceChildren();
      const p1 = document.createElement('p'); p1.className = 'credit'; p1.textContent = d.credit; box.append(p1);
      if (d.contact) {
        const p2 = document.createElement('p'); p2.className = 'contact';
        String(d.contact).split(/(https?:\/\/[^\s，、]+|[\w.+-]+@[\w-]+\.[\w.-]+)/).forEach((part) => {
          if (/^https?:\/\//.test(part)) { const a = document.createElement('a'); a.href = part; a.target = '_blank'; a.rel = 'noopener'; a.textContent = part.replace(/^https?:\/\//, '').replace(/\/$/, ''); p2.append(a); }
          else if (/@/.test(part) && /^[\w.+-]+@/.test(part)) { const a = document.createElement('a'); a.href = 'mailto:' + part; a.textContent = part; p2.append(a); }
          else p2.append(part);
        });
        box.append(p2);
      }
      const p3 = document.createElement('p'); p3.className = 'muted';
      p3.append('資料整理自東門國小官網、家長會網站與家長會布達');
      const upd = document.createElement('span'); upd.id = 'footUpdated'; upd.textContent = updatedText; p3.append(upd);
      p3.append(document.createElement('br'), '本站方便家長快速查閱，實際內容與時程請以學校及家長會原公告為準。　');
      p3.append('v' + ((window.CONFIG || {}).VERSION || ''));
      box.append(p3);
    });
  }
  // 一次畫好各頁共用的導覽、相關網站、頁尾
  function chrome(cur) {
    const $ = (id) => document.getElementById(id);
    renderNav($('siteNav'), cur); renderLinks($('siteLinks')); renderFooter($('siteFoot'));
    if ($('weekSwitch')) weekSwitch($('weekSwitch'), cur);
  }

  // ---------- 預覽視窗：圖片、影片、PDF／PPT 直接在頁面裡看 ----------
  // 影片：先用縮圖判斷直式或橫式，播放框跟著影片比例，不會變成一小條；關閉時停止播放。
  // 手機上 Google 雲端的內嵌播放器常常卡，所以下方一定附「用 Google 雲端開啟」（會開雲端 App 播放，比較順）。
  let viewer = null;
  function ensureViewer() {
    if (viewer) return viewer;
    viewer = document.createElement('dialog'); viewer.className = 'viewer'; viewer.setAttribute('aria-labelledby', 'viewerTitle');
    viewer.innerHTML = '<div class="viewer-head"><h2 id="viewerTitle"></h2><a class="viewer-open" id="viewerOpen" target="_blank" rel="noopener">用 Google 雲端開啟 ↗</a><button type="button" class="icon-btn" id="viewerClose" aria-label="關閉">✕</button></div><div class="viewer-body" id="viewerBody"></div><p class="viewer-tip" id="viewerTip" hidden></p>';
    document.body.append(viewer);
    viewer.querySelector('#viewerClose').onclick = () => viewer.close();
    viewer.addEventListener('close', () => { if (viewer.open) return; viewer.querySelector('#viewerBody').replaceChildren(); document.body.classList.remove('lock'); });
    viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
    return viewer;
  }
  function openViewer(m, title) {
    const v = ensureViewer(), body = v.querySelector('#viewerBody'), tip = v.querySelector('#viewerTip');
    body.replaceChildren(); tip.hidden = true;
    v.querySelector('#viewerTitle').textContent = title || (m.type === 'video' ? '影片' : m.type === 'file' ? (m.name || '附件') : '圖片');
    v.querySelector('#viewerOpen').href = viewUrl(m.id);
    if (m.type === 'image') {
      const img = document.createElement('img'); img.className = 'viewer-img'; img.alt = m.cap || title || '附圖'; img.src = thumbUrl(m.id, 1600); img.referrerPolicy = 'no-referrer'; body.append(img);
      if (m.cap) { tip.textContent = m.cap; tip.hidden = false; }
    } else if (m.type === 'video') {
      const box = document.createElement('div'); box.className = 'viewer-video';
      const f = document.createElement('iframe'); f.className = 'viewer-frame video'; f.title = title || '影片'; f.allow = 'autoplay; fullscreen'; f.setAttribute('allowfullscreen', ''); f.loading = 'eager';
      const wait = document.createElement('div'); wait.className = 'viewer-wait'; wait.textContent = '影片載入中…';
      box.append(wait, f); body.append(box);
      const fit = (w, h) => { const r = w && h ? w / h : 16 / 9; box.style.setProperty('--ar', r); box.classList.toggle('portrait', r < 1); };
      const probe = new Image(); probe.referrerPolicy = 'no-referrer';
      probe.onload = () => fit(probe.naturalWidth, probe.naturalHeight); probe.onerror = () => fit(16, 9);
      probe.src = thumbUrl(m.id, 400); fit(16, 9);
      f.onload = () => wait.remove();
      f.src = previewUrl(m.id);
      tip.textContent = '播放不順或一直轉圈：按右上「用 Google 雲端開啟」，手機會用雲端硬碟 App 播放，比較順。剛上傳的影片要等雲端處理幾分鐘才看得到。'; tip.hidden = false;
    } else {
      const f = document.createElement('iframe'); f.className = 'viewer-frame'; f.src = previewUrl(m.id); f.title = title || '預覽'; body.append(f);
    }
    if (v.showModal) { v.showModal(); document.body.classList.add('lock'); } else window.open(viewUrl(m.id), '_blank');
  }

  const lineShareUrl = (text) => 'https://line.me/R/share?text=' + encodeURIComponent(text);

  // Google 雲端硬碟的圖片影片（檔案設為「知道連結的人可以檢視」）
  const okId = (id) => /^[\w-]{10,}$/.test(String(id || ''));
  const thumbUrl = (id, w) => 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (w || 600);
  const viewUrl = (id) => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';
  const previewUrl = (id) => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview';
  // 範圍：家長會（布達、家長會網站、粉專）或學校官網
  const scopeOf = (it) => (it.source === 'school' ? 'school' : 'pa');

  // 列印：主畫面 App（iPhone「加入主畫面」）、LINE／FB 內建瀏覽器不支援列印，改提示用瀏覽器開啟
  function printPage() {
    const ua = navigator.userAgent, inApp = /\bLine\/|FBAN|FBAV|Instagram/i.test(ua), stand = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (!inApp && !stand && typeof window.print === 'function') { try { window.print(); return; } catch (e) { /* 改用下面的提示 */ } }
    let d = document.getElementById('printHelp');
    if (!d) { d = document.createElement('dialog'); d.id = 'printHelp'; d.className = 'print-help'; document.body.append(d); }
    const url = location.href.replace(/[?&]openExternalBrowser=1/, '');
    const ext = /\bLine\//i.test(ua) ? url + (url.includes('?') ? '&' : '?') + 'openExternalBrowser=1' : url;
    d.innerHTML = `<h3>🖨️ 這裡沒辦法直接列印</h3><p>${inApp ? 'LINE／Facebook 裡開的網頁不支援列印。' : '從主畫面打開的東門資訊站不支援列印。'}請用 Safari 或 Chrome 打開這一頁，再按「列印／存成 PDF」。<br><small>iPhone 也可以在 Safari 按「分享」→「列印」，用兩指放大預覽圖就能存成 PDF。</small></p>
<p class="ph-btns"><a class="ph-go" href="${ext}" target="_blank" rel="noopener">用瀏覽器開啟</a><button type="button" class="ph-copy">複製網址</button><button type="button" class="ph-close">關閉</button></p>`;
    d.querySelector('.ph-close').onclick = () => d.close();
    d.querySelector('.ph-copy').onclick = (e) => { (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => { e.target.textContent = '✅ 已複製'; }, () => prompt('請複製這個網址', url)); };
    d.showModal ? d.showModal() : d.setAttribute('open', '');
  }
  window.DM = { setUpdated, printPage, okId, thumbUrl, viewUrl, previewUrl, scopeOf, SRC, GRADES, CAT, CAT_ORDER, org, taipeiToday, days, wd, md, gradeText, store, load, mine, calendarUrl, shareText, hasFull, lineShareUrl, loadSite, renderLinks, renderNav, renderFooter, chrome, homeUrl, live, liveJson, openViewer, linkify };
})();
