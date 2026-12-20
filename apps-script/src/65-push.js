// ======================= 手機推播（Web Push）=======================
// 家長在網站按「開啟通知」→ 瀏覽器產生訂閱 → 存在「推播訂閱」工作表。
// 真正發送由 GitHub Actions 做（Apps Script 不能做推播需要的加密）：
//   Actions 用 PUSH_KEY 讀 ?api=push 取得訂閱清單與金鑰 → 有新公告就送出 → 失效的訂閱回報刪除。
// 金鑰（VAPID）由後台在瀏覽器產生後存在這裡；PUSH_KEY 要複製到 GitHub 的 Secrets。
var PUSH_SHEET = '推播訂閱';
var PUSH_COLS = ['端點', '金鑰', '範圍', '年級', '截止提醒', '建立時間', '最後成功', '裝置'];

function pushCfg_() { var p = PropertiesService.getScriptProperties(); return { pub: p.getProperty('VAPID_PUBLIC') || '', priv: p.getProperty('VAPID_PRIVATE') || '', key: p.getProperty('PUSH_KEY') || '' }; }
function apiPushSetup(pin, pub, priv, who) {
  checkPin_(pin);
  if (!/^[\w-]{80,}$/.test(String(pub || '')) || !/^[\w-]{40,}$/.test(String(priv || ''))) throw new Error('金鑰格式不對');
  var p = PropertiesService.getScriptProperties();
  p.setProperty('VAPID_PUBLIC', pub); p.setProperty('VAPID_PRIVATE', priv);
  if (!p.getProperty('PUSH_KEY')) p.setProperty('PUSH_KEY', newToken_());
  log_(who, '設定手機推播金鑰', '', '');
  return apiPushStatus(pin);
}
function apiPushStatus(pin) {
  checkPin_(pin);
  var c = pushCfg_(), rows = trows_(tbl_(PUSH_SHEET, PUSH_COLS));
  return { ready: !!(c.pub && c.priv), pushKey: c.key, subs: rows.length,
    byScope: rows.reduce(function (o, r) { String(r['範圍'] || 'pa,school').split(',').forEach(function (k) { o[k] = (o[k] || 0) + 1; }); return o; }, {}) };
}
// 家長訂閱（不用登入）：sub 是瀏覽器的 PushSubscription（endpoint、keys）
function apiPushSubscribe(sub, pref) {
  sub = sub || {}; pref = pref || {};
  var ep = String(sub.endpoint || '');
  if (!/^https:\/\/[\w.-]+\//.test(ep) || ep.length > 800 || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) throw new Error('訂閱資料不對');
  var scope = (pref.scope || ['pa', 'school']).filter(function (x) { return x === 'pa' || x === 'school'; }).join(',') || 'pa';
  var grades = (pref.grades || []).map(Number).filter(function (g) { return g >= 1 && g <= 6; }).join(',');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var t = tbl_(PUSH_SHEET, PUSH_COLS), r = trows_(t).filter(function (x) { return x['端點'] === ep; })[0];
    var v = { '端點': ep, '金鑰': JSON.stringify({ p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 60) }), '範圍': scope, '年級': grades, '截止提醒': pref.deadline === false ? '否' : '是', '裝置': String(pref.device || '').slice(0, 40) };
    if (r) tset_(t, r._r, v); else { v['建立時間'] = new Date(); tadd_(t, v); }
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function apiPushUnsubscribe(endpoint) {
  var t = tbl_(PUSH_SHEET, PUSH_COLS), r = trows_(t).filter(function (x) { return x['端點'] === String(endpoint || ''); })[0];
  if (r) t.sh.deleteRow(r._r);
  return { ok: true };
}
// GitHub Actions 用：拿訂閱清單與金鑰；送完回報失效與成功
function pushFeed_(k) {
  var c = pushCfg_();
  if (!c.key || String(k || '') !== c.key) return { error: 'forbidden' };
  return { vapidPublic: c.pub, vapidPrivate: c.priv, subject: 'mailto:noreply@dongmen.invalid',
    subs: trows_(tbl_(PUSH_SHEET, PUSH_COLS)).map(function (r) { return { endpoint: r['端點'], keys: jsonOf_(r['金鑰'], {}), scope: String(r['範圍'] || 'pa').split(','), grades: String(r['年級'] || '').split(',').filter(Boolean).map(Number), deadline: r['截止提醒'] !== '否' }; }) };
}
function apiPushReport(k, gone, okList) {
  var c = pushCfg_();
  if (!c.key || String(k || '') !== c.key) throw new Error('forbidden');
  var t = tbl_(PUSH_SHEET, PUSH_COLS), rows = trows_(t), now = new Date();
  rows.filter(function (r) { return (okList || []).indexOf(r['端點']) >= 0; }).forEach(function (r) { tset_(t, r._r, { '最後成功': now }); });
  rows.filter(function (r) { return (gone || []).indexOf(r['端點']) >= 0; }).sort(function (a, b) { return b._r - a._r; }).forEach(function (r) { t.sh.deleteRow(r._r); });
  return { removed: (gone || []).length };
}
