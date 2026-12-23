// 手機推播：訂閱／取消／測試。訂閱資料存在後台的「推播訂閱」工作表，發送由 GitHub Actions 負責。
(function () {
  const $ = (id) => document.getElementById(id);
  const msg = (t) => { $('pushMsg').textContent = t; };
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const pref = () => ({
    scope: [$('pScopePa').checked && 'pa', $('pScopeSchool').checked && 'school'].filter(Boolean),
    grades: (window.DM.store('grades') || []).map(Number),
    deadline: $('pDeadline').checked,
    device: isIOS ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : '電腦',
  });
  const b64ToBytes = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); const raw = atob(s + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
  let reg = null, sub = null;

  async function init() {
    if (!ok) {
      msg(isIOS && !standalone ? 'iPhone 要先把這個網頁「加入主畫面」，再從主畫面打開才能開啟通知（看下方說明）。' : '這個瀏覽器不支援推播通知，可以改用行事曆訂閱。');
      $('pushOn').disabled = true; if (isIOS) $('pushCard').querySelector('details').open = true; return;
    }
    reg = await navigator.serviceWorker.register('sw.js');
    sub = await reg.pushManager.getSubscription();
    const saved = window.DM.store('pushPref');
    if (saved) { $('pScopePa').checked = saved.scope.includes('pa'); $('pScopeSchool').checked = saved.scope.includes('school'); $('pDeadline').checked = saved.deadline !== false; }
    draw();
  }
  function draw() {
    $('pushOn').textContent = sub ? '更新通知設定' : '開啟通知';
    $('pushOff').hidden = !sub; $('pushTest').hidden = !sub;
    if (sub) msg('這支手機已經開啟通知。改了上面的選項，按「更新通知設定」。');
    else if (Notification.permission === 'denied') msg('你之前封鎖了這個網站的通知，要到瀏覽器（或手機設定）把通知權限打開。');
  }
  async function on() {
    const p = pref();
    if (!p.scope.length && !p.deadline) { msg('請至少勾一項'); return; }
    $('pushOn').disabled = true; msg('設定中…');
    try {
      const site = await window.DM.loadSite();
      if (!site.vapidPublic) throw new Error('家長會還沒啟用推播，請稍後再試');
      if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') throw new Error('沒有允許通知。要開啟的話，請在瀏覽器設定允許這個網站的通知。');
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(site.vapidPublic) });
      await window.GAS.call('apiPushSubscribe', sub.toJSON(), p);
      window.DM.store('pushPref', p);
      msg('完成！有新消息時手機會收到通知。'); draw();
    } catch (e) { msg('⚠️ ' + e.message); }
    $('pushOn').disabled = false;
  }
  async function off() {
    if (!sub) return;
    try { await window.GAS.call('apiPushUnsubscribe', sub.endpoint); await sub.unsubscribe(); } catch (e) {}
    sub = null; msg('已關閉通知。'); draw();
  }
  async function test() {
    await reg.showNotification('東門資訊站', { body: '測試通知：之後有新消息會像這樣出現 👋', icon: 'img/icon-192.png', badge: 'img/badge-72.png', data: { url: './' } });
  }
  window.PUSH = { changed() { if (sub) msg('年級改了，記得按「更新通知設定」。'); } };
  if (!window.GAS) { const s = document.createElement('script'); s.src = 'js/gas.js?v=2.3.2'; document.head.append(s); }
  $('pushOn').onclick = on; $('pushOff').onclick = off; $('pushTest').onclick = test;
  init().catch(() => { $('pushOn').disabled = true; msg('這個畫面不能開啟通知。如果是從 LINE 點進來的，請按右上角選單，改用手機的瀏覽器（Safari 或 Chrome）打開。'); });
})();
