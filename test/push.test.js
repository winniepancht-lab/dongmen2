// 推播：加密後用瀏覽器那一端的金鑰解得開；VAPID 簽章驗得過；推播內容依訂閱的範圍、年級挑選
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { encrypt, vapidHeader, plan } from '../scripts/push.js';

const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
function decrypt(buf, ua, auth) {
  const salt = buf.subarray(0, 16), idlen = buf[20], asPublic = buf.subarray(21, 21 + idlen), ct = buf.subarray(21 + idlen);
  const secret = ua.computeSecret(asPublic);
  const ikm = hmac(hmac(auth, secret), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const d = crypto.createDecipheriv('aes-128-gcm', hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16), hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12));
  d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(pt[pt.length - 1], 2);
  return pt.subarray(0, pt.length - 1).toString();
}

test('推播內容加密後，瀏覽器端解得開', () => {
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const msg = JSON.stringify({ title: '🤝 家長會：寒假育樂營報名', body: '中文、emoji 👋 都要正確' });
  const out = encrypt(msg, { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') });
  assert.equal(decrypt(out, ua, auth), msg);
});

test('VAPID 簽章用公開金鑰驗得過', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = privateKey.export({ format: 'jwk' });
  const pubRaw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');
  const h = vapidHeader('https://fcm.googleapis.com/fcm/send/abc', pubRaw, jwk.d, 'mailto:x@y.z');
  const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, pubRaw);
  const [a, b, sig] = t.split('.');
  assert.ok(crypto.verify('sha256', Buffer.from(a + '.' + b), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
});

test('依範圍、年級挑新消息；明天截止另外提醒；送過的不再送', () => {
  const it = (id, source, posted, grades, deadline) => ({ id, source, posted, title: id, ai: { grades, deadline, audience: 'parent', summary: '' } });
  const items = [it('b1', 'board', '2026-12-19', []), it('s1', 'school', '2026-12-19', [3]), it('s2', 'school', '2026-12-19', [5]), it('old', 'school', '2026-11-01', []), it('d1', 'school', '2026-12-10', [3], '2026-12-21')];
  const subs = [{ endpoint: 'a', scope: ['pa', 'school'], grades: [3], deadline: true }, { endpoint: 'b', scope: ['pa'], grades: [], deadline: false }];
  const r = plan(items, { sent: ['old'] }, '2026-12-20', subs);
  const a = r.out.find((x) => x.sub.endpoint === 'a'), b = r.out.find((x) => x.sub.endpoint === 'b');
  assert.match(a.msgs[0].title, /2 則新消息/);            // b1 + s1（s2 是五年級）
  assert.match(a.msgs[1].title, /明天截止/);
  assert.equal(b.msgs.length, 1); assert.match(b.msgs[0].title, /家長會/);
  assert.equal(plan(items, r.state, '2026-12-20', subs).out.length, 0);
});
