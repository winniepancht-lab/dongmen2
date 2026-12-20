// 手機推播（Web Push）：整理完公告後執行，把新消息、明天截止的事項推給有訂閱的家長。
// 不用任何套件：加密（RFC 8291 aes128gcm）與 VAPID 簽章都用 Node 內建的 crypto。
// 需要：BOARD_URL（布達管理 Apps Script 網址）、PUSH_KEY（後台「網站設定 → 手機推播」的推播通行碼，存在 GitHub Secrets）
import crypto from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { taipeiDate, daysBetween } from './util.js';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s), 'base64url');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

// ---------- 加密：瀏覽器的 p256dh、auth → 只有那台裝置解得開的內容 ----------
export function encrypt(payload, keys, opts = {}) {
  const uaPublic = fromB64u(keys.p256dh), auth = fromB64u(keys.auth);
  const ecdh = opts.ecdh || crypto.createECDH('prime256v1');
  if (!opts.ecdh) ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPublic);
  const prkKey = hmac(auth, secret);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const salt = opts.salt || crypto.randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = asPublic.length;
  return Buffer.concat([head, asPublic, body]);
}

// ---------- VAPID：證明是這個網站送的 ----------
export function vapidHeader(endpoint, publicKey, privateD, subject, now = Date.now()) {
  const pub = fromB64u(publicKey);
  const key = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: privateD, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) } });
  const aud = new URL(endpoint).origin;
  const unsigned = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64u(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject }));
  const sig = crypto.sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' });
  return 'vapid t=' + unsigned + '.' + b64u(sig) + ', k=' + publicKey;
}

async function send(sub, msg, feed) {
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { TTL: '86400', Urgency: 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
      Authorization: vapidHeader(sub.endpoint, feed.vapidPublic, feed.vapidPrivate, feed.subject) },
    body: encrypt(JSON.stringify(msg), sub.keys),
  });
  return res.status;
}

// ---------- 要推什麼 ----------
const isParent = (it) => !it.ai || it.ai.audience !== 'staff';
const scopeOf = (it) => (it.source === 'school' ? 'school' : 'pa');
const forGrades = (it, grades) => !grades.length || !(it.ai && it.ai.grades && it.ai.grades.length) || it.ai.grades.some((g) => grades.includes(g));

export function plan(items, state, today, subs) {
  const sent = new Set(state.sent || []), tomorrow = taipeiDate(new Date(new Date(today + 'T12:00:00+08:00').getTime() + 86400000));
  const fresh = items.filter((it) => isParent(it) && !sent.has(it.id) && daysBetween(it.posted, today) <= 3);
  const due = items.filter((it) => isParent(it) && it.ai && it.ai.deadline === tomorrow && !sent.has('dl:' + it.id));
  const out = subs.map((s) => {
    const news = fresh.filter((it) => s.scope.includes(scopeOf(it)) && (scopeOf(it) === 'pa' || forGrades(it, s.grades)));
    const dl = s.deadline ? due.filter((it) => forGrades(it, s.grades) && (s.scope.includes(scopeOf(it)) || scopeOf(it) === 'pa')) : [];
    const msgs = [];
    if (news.length === 1) msgs.push({ title: (scopeOf(news[0]) === 'pa' ? '🤝 家長會：' : '🏫 學校：') + news[0].title, body: (news[0].ai && news[0].ai.summary) || '點開看完整內容', url: './?q=' + encodeURIComponent(news[0].title), tag: 'new' });
    else if (news.length > 1) msgs.push({ title: '東門資訊站：' + news.length + ' 則新消息', body: news.slice(0, 4).map((it) => '・' + it.title).join('\n') + (news.length > 4 ? '\n…' : ''), url: './', tag: 'new' });
    if (dl.length) msgs.push({ title: '⏰ 明天截止' + (dl.length > 1 ? '（' + dl.length + ' 件）' : ''), body: dl.slice(0, 4).map((it) => '・' + it.title).join('\n'), url: './', tag: 'due' });
    return { sub: s, msgs };
  }).filter((x) => x.msgs.length);
  const nextSent = [...sent, ...fresh.map((it) => it.id), ...due.map((it) => 'dl:' + it.id)];
  return { out, state: { sent: nextSent.slice(-3000), lastRun: new Date().toISOString() } };
}

async function main() {
  const url = process.env.BOARD_URL, key = process.env.PUSH_KEY;
  if (!url || !key) { console.log('手機推播：skipped（沒有設定 PUSH_KEY）'); return; }
  const feed = await (await fetch(url + '?api=push&k=' + encodeURIComponent(key))).json();
  if (!feed || feed.error || !feed.vapidPrivate) { console.log('手機推播：error（推播通行碼不對，或後台還沒啟用推播）'); return; }
  const { items } = JSON.parse(await readFile('site/data/items.json', 'utf8'));
  const state = JSON.parse(await readFile('data/push-state.json', 'utf8').catch(() => 'null'));
  const today = taipeiDate();
  if (!state) { // 第一次：只記下現有公告，不推舊消息
    await writeFile('data/push-state.json', JSON.stringify(plan(items, {}, today, []).state));
    console.log('手機推播：ok 0（第一次執行，只記錄現有公告）'); return;
  }
  const { out, state: next } = plan(items, state, today, feed.subs || []);
  const gone = [], ok = [];
  let n = 0;
  for (const { sub, msgs } of out) {
    for (const m of msgs) {
      try {
        const st = await send(sub, m, feed);
        if (st === 404 || st === 410) { gone.push(sub.endpoint); break; }
        if (st >= 200 && st < 300) { n++; if (!ok.includes(sub.endpoint)) ok.push(sub.endpoint); }
      } catch (e) { /* 單一裝置失敗不影響其他人 */ }
    }
  }
  if (gone.length || ok.length) {
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: 'apiPushReport', args: [key, gone, ok] }) }).catch(() => {});
  }
  await writeFile('data/push-state.json', JSON.stringify(next));
  console.log('手機推播：ok ' + n + '（訂閱 ' + (feed.subs || []).length + ' 個裝置' + (gone.length ? '，移除失效 ' + gone.length + ' 個' : '') + '）');
}

if (import.meta.url === 'file://' + process.argv[1]) main().catch((e) => { console.log('手機推播：error（' + e.message + '）'); });
