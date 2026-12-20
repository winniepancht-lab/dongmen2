// 由 apps-script/src/40-detector.js 複製（node apps-script/build.mjs），請改原始檔
// ======================= 布達辨識（和網站程式共用規則） =======================
// 依會長、副會長過去半年在家代群的發文習慣整理：@All、【轉知○○處】開頭、「請各班家代協助轉發」、
// 「以上○○資訊…請轉發」（內容在前幾則）、問候全體家代的長文等。分數 >=4 視為布達，2～3 待審。
var MEDIA_RE = /^\[(照片|影片|檔案|相簿|記事本)\]$/;
function detectAnnouncement(text) {
  var t = String(text || '').trim();
  var r = [], s = 0;
  if (MEDIA_RE.test(t) || /^\[(貼圖|語音訊息|通話)\]/.test(t)) return { score: 0, reasons: ['media'], pointer: false, forward: false };
  var head = t.replace(/@All/ig, '').replace(/^[\s\*]+/, '').trim();
  var add = function (n, why) { s += n; r.push(why); };
  if (/@All/i.test(t)) add(3, '@All');
  if (/^[\[［【《].{2,30}?[\]］】》]/.test(head)) add(3, '標籤開頭');
  if (/#全校家代/.test(t)) add(3, '#全校家代');
  if (/(協助|麻煩|請|再).{0,12}(轉達|轉發|轉傳|轉知|佈達|布達|分享)/.test(t)) add(2, '請轉發');
  if (/(分享|轉發|轉傳)(至|到|給)(各班)?(班群|班級|班上|家長)/.test(t)) add(2, '轉班群');
  if (/^(各位|親愛的|全校)(的)?(家代|家長|家長代表)/.test(head) || /^家代們/.test(head)) add(t.length >= 80 ? 2 : 1, '問候全體');
  if (/^(轉知|轉發|轉達|協助)?.{0,2}(教務處|學務處|總務處|輔導室|人事室|學校|家長會聯合會|營養師)/.test(head) || /(轉知|轉發|轉達).{0,3}(教務處|學務處|總務處|輔導室|人事室|家長會聯合會|營養師)/.test(t)) add(1, '轉知處室');
  if (/(報名|開跑|截止|預購|講座|說明會|招募|招生|問卷|開放登記|溫馨提醒|徵件|繳費|放學|停課|活動)/.test(t)) add(1, '公告用語');
  var first = head.split('\n')[0].trim();
  if (t.length >= 150 && first.length > 0 && first.length <= 40 && /\n\s*\n/.test(head.slice(0, first.length + 4))) add(1, '有標題行');
  if (t.length >= 120 && /(\d{1,2}\/\d{1,2}|\d+月\d+日|https?:\/\/|[📣📍📅🗓⏰✅①]|1️⃣)/.test(t)) add(2, '長文含日期或連結');
  if (/^@(?!All)\S/.test(t)) add(-4, '回覆@個人');
  if (/^[\u4e00-\u9fff]{2,3}(您好|你好|早安|午安|晚安|謝謝)/.test(head) && !/^(各位|家代|大家|親愛)/.test(head)) add(-4, '稱呼個人');
  if (/(感謝|謝謝)(您的|大家的)?(詢問|提問|回饋|反映|討論)/.test(t.slice(0, 50)) || /^(針對|關於)(以上|上述|家長)?.{0,6}(討論|詢問|提問)/.test(head)) add(-2, '回覆提問');
  if (t.length < 30 && !/https?:\/\//.test(t) && s < 3) add(-2, '短訊');
  // explicit：「以上…」明確指前面的訊息（往前找 60 分鐘）；implicit：短短一句「請轉發」，內容多半是剛剛傳的（往前找 15 分鐘）
  var pointer = (/^(以上|上則|上述|上面|如上|前則)/.test(head) || /(以上|上則|上述).{0,15}(資訊|訊息|公告|連結|圖卡|檔案).{0,15}(轉發|轉傳|轉達|分享)/.test(t)) ? 'explicit'
    : (t.length < 60 && /(轉發|轉傳|轉達|轉知|轉回|回傳|分享)/.test(t)) ? 'implicit' : false;
  return { score: s, reasons: r, pointer: pointer, forward: /^以下/.test(head) };
}

// msgs：[{id, ts, who, text}]，依時間排序。同一位幹部前後的照片影片、「以上…」指向的前幾則文字，組成一則
function groupAnnouncements(msgs, opts) {
  opts = opts || {};
  var isOfficer = opts.isOfficer || function (who) { return new RegExp(CONFIG.OFFICER_PATTERN).test(who); };
  var WIN = (opts.windowMin || 15) * 60000;
  var out = [], used = {};
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i];
    if (!isOfficer(m.who) || MEDIA_RE.test(String(m.text).trim())) continue;
    var d = detectAnnouncement(m.text);
    if (d.score < 2) continue;
    var parts = [m], media = [];
    for (var j = i - 1; j >= 0 && m.ts - msgs[j].ts <= (d.pointer === 'explicit' ? 60 * 60000 : WIN); j--) {
      var p = msgs[j];
      if (p.who !== m.who) { if (d.pointer) continue; else break; }
      if (used[j]) break;
      if (MEDIA_RE.test(String(p.text).trim())) { media.unshift(p); used[j] = 1; continue; }
      if (d.pointer && detectAnnouncement(p.text).score < 4) { parts.unshift(p); used[j] = 1; continue; }
      break;
    }
    for (var k = i + 1; k < msgs.length && msgs[k].ts - m.ts <= WIN; k++) {
      var q = msgs[k];
      if (q.who !== m.who) break;
      if (MEDIA_RE.test(String(q.text).trim())) { media.push(q); used[k] = 1; continue; }
      if (d.forward && detectAnnouncement(q.text).score < 4) { parts.push(q); used[k] = 1; continue; }
      break;
    }
    used[i] = 1;
    out.push({ ts: m.ts, who: m.who, score: d.score, reasons: d.reasons, text: parts.map(function (x) { return x.text; }).join('\n\n'),
      ids: parts.concat(media).sort(function (a, b) { return a.ts - b.ts; }).map(function (x) { return x.id; }) });
  }
  return out;
}

