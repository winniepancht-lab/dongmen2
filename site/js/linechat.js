// LINE 對話紀錄解析：試菜批次補登、議題分析、照片時間對應（純函式，不碰畫面；Node 也能測試）
(function (root) {
const LC = {}, p2 = n => String(n).padStart(2, "0");
const iso = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;

// ---------- 1. 對話紀錄 → 訊息 ----------
// 支援：手機／電腦「傳送聊天紀錄」匯出的 txt（日期列＋「時間<TAB>名字<TAB>內容」，多行訊息用引號包住）、
// 直接複製貼上的訊息（[2026/11/9 12:05] 名字：內容、2026.11.09 12:05 名字 內容）、以及沒有時間的純文字。
const WEEK = "(?:[（(]\\s*(?:週|星期|周)?[一二三四五六日天]\\s*[）)]|\\s*(?:星期|週|周)[一二三四五六日天]|\\s*[（(]?(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\\.?[）)]?)?";
const RE_DATE = [
  new RegExp(`^(\\d{4})[\\/.\\-年]\\s*(\\d{1,2})[\\/.\\-月]\\s*(\\d{1,2})日?${WEEK}\\s*$`),                 // 2026/11/09（一）
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/i,                          // Mon, 11/09/2026
  /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*\((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\)\s*$/i                          // 11/09/2026(Mon)
];
const T = "(上午|下午|早上|中午|晚上|凌晨|AM|PM|am|pm)?\\s*(\\d{1,2}):(\\d{2})(?:\\s*(AM|PM|am|pm))?";
const RE_MSG = new RegExp(`^${T}\\t([^\\t]*)\\t?(.*)$`);                                                 // 匯出檔：時間<TAB>名字<TAB>內容
const RE_MSG_SP = new RegExp(`^${T}\\s{1,3}(\\S{1,20})\\s+(.+)$`);                                        // 匯出檔（空白分隔的版本）
const CP = "^\\[?(\\d{4})[\\/.\\-](\\d{1,2})[\\/.\\-](\\d{1,2})\\s*(?:[（(][^）)]*[）)])?\\s+" + T + "\\]?\\s*";
const RE_COPY = new RegExp(CP + "([^\\s:：\\t]{1,20})\\s*[:：\\t]\\s*(.*)$"), RE_COPY2 = new RegExp(CP + "(\\S{1,20})\\s+(.*)$");   // [2026/11/9 12:05] 名字：內容／2026.11.09 12:05 名字 內容
const RE_COPY_T = new RegExp(`^\\[${T}\\]\\s*([^\\s:：]{1,20})\\s*[:：]\\s*(.*)$`);                         // [12:05] 名字：內容
const hh = (ap, h, m, ap2) => { h = +h; const a = ap || ap2 || ""; if (/下午|晚上|PM|pm/.test(a) && h < 12) h += 12; if (/中午/.test(a) && h < 11) h += 12; if (/凌晨|上午|早上|AM|am/.test(a) && h == 12) h = 0; return `${p2(h)}:${m}`; };
const PHOTO = /^\s*(?:\[(?:照片|圖片|相片|Photo|Image|Picture)\]|照片|圖片|\[相簿\].*|\[Album\].*|.*傳送了(?:\d+張)?(?:照片|圖片).*|.*sent (?:a |\d+ )?photos?\.?)\s*$/i;
const NOISE = /^\s*(?:\[(?:貼圖|Sticker|影片|Video|語音訊息|Voice message|檔案|File|位置訊息|Location|聯絡資訊|Contact)\].*|.*已收回訊息|.*unsent a message|.*加入(?:群組|聊天)|.*退出(?:群組|聊天)|.*joined the group|.*left the group|\[LINE\].*|儲存日期[:：].*|Saved on[:：].*|.*的聊天記錄|Chat history.*)\s*$/i;
LC.isNoise = t => NOISE.test(t);

LC.parse = (txt, fallbackDate) => {
  const out = []; let date = fallbackDate || "", cur = null, inQ = false;
  const lines = String(txt || "").replace(/\r/g, "").replace(/^﻿/, "").split("\n");
  const push = () => { if (!cur) return; let t = cur.lines.join("\n").trim();
    if (/^"[\s\S]*"$/.test(t)) t = t.slice(1, -1).replace(/""/g, '"').trim();
    const photo = PHOTO.test(t), m = t.match(/(\d+)\s*張(?:照片|圖片)/);
    if (t && !NOISE.test(t)) out.push({ d: cur.d, t: cur.t, who: cur.who.trim(), text: photo ? "" : t, photo: photo ? (m ? +m[1] : 1) : 0, i: out.length });
    cur = null; inQ = false; };
  for (const raw of lines) { const l = raw.replace(/\s+$/, "");
    if (inQ) { cur.lines.push(l); if (/"$/.test(l) && !/""$/.test(l.replace(/^"/, ""))) inQ = false; continue; }
    let m;
    if (!cur && !l.trim()) continue;
    if (NOISE.test(l) && !/^"/.test(l)) { push(); continue; }
    if (RE_DATE.some((re, k) => (m = l.trim().match(re)) && (date = k == 0 ? iso(m[1], m[2], m[3]) : iso(m[3], m[1], m[2])))) { push(); continue; }
    if ((m = l.match(RE_COPY)) || (m = l.match(RE_COPY2))) { push(); date = iso(m[1], m[2], m[3]); cur = { d: date, t: hh(m[4], m[5], m[6], m[7]), who: m[8], lines: [m[9]] }; }
    else if ((m = l.match(RE_MSG)) || (m = l.match(RE_COPY_T)) || (date && (m = l.match(RE_MSG_SP)) && !/[:：]$/.test(m[5]))) { push(); cur = { d: date, t: hh(m[1], m[2], m[3], m[4]), who: m[5], lines: [m[6]] }; }
    else if (cur) { cur.lines.push(l); continue; }
    else { cur = { d: date, t: "", who: "", lines: [l] }; continue; }
    const first = cur.lines[0]; if (/^"/.test(first) && !(/"$/.test(first) && first.length > 1)) inQ = true;
  }
  push(); return out;
};
LC.hasTime = msgs => msgs.some(m => m.t);
LC.dates = msgs => [...new Set(msgs.map(m => m.d).filter(Boolean))].sort();

// ---------- 2. 試菜紀錄 ----------
// 班級：國小 101～611，或附幼班名（「猴子班」「附幼蜜蜂班」都認得）。附幼有新班名就加進 KG
const KG = ["蜜蜂", "天鵝", "獅子", "猴子", "綿羊"];
const CL = new RegExp(`(?<!\\d)([1-6](?:0\\d|1[01]))(?!\\d)|(${KG.join("|")})班`);
const clsOf = s => { const m = String(s || "").match(CL); return m ? (m[1] || m[2]) : ""; };
// 名冊／班表的班級（「206/412」「猴子班」「附幼猴子班」）是否符合 key（"206" 或 "猴子"）
const clsHit = (cls, key) => !!key && String(cls || "").split("/").some(k => (k = k.trim(), /^\d/.test(key) ? k.startsWith(key) : k.includes(key)));
const isKG = c => KG.some(k => String(c || "").includes(k));
Object.assign(LC, { KG, CL, clsOf, clsHit, isKG });
const clean = l => l.replace(/^[\s*•·\-–—＊]+/, "").trim();
const isHead = l => /試[菜吃]/.test(l) && (CL.test(l) || /\d{1,2}[\/／]\d{1,2}/.test(l)) && l.length < 40;
// 一則訊息裡可能有好幾位家代（依「試菜＋班級」標題切開）
LC.blocks = text => { const bs = []; let cur = null;
  for (const raw of String(text).split("\n")) { const l = raw.trim(); if (!l) continue;
    if (isHead(l)) { cur = { h: l, l: [] }; bs.push(cur); } else { if (!cur) { cur = { h: "", l: [] }; bs.push(cur); } cur.l.push(clean(l)); } }
  return bs.filter(b => b.l.length).map(b => ({ c: clsOf(b.h), h: b.h, l: b.l })); };
const DISHY = /[：:]/;
LC.isTrial = text => { const ls = String(text).split("\n").map(s => s.trim()).filter(Boolean);
  if (/試[菜吃]/.test(text) && ls.length >= 2) return true;
  return ls.length >= 3 && ls.filter(l => DISHY.test(l) && l.length < 80).length >= 2 && !/[？?]$/.test(ls[0]); };
// opts：{ roster:[{n,c}], schedule:[{d,n,c}], fallbackDate }
LC.trials = (msgs, opts) => { const o = opts || {}, roster = o.roster || [], sched = o.schedule || [], items = [];
  const names = [...new Set(roster.map(r => r.n))].sort((a, b) => b.length - a.length);
  const byWho = who => names.find(n => who && (who.includes(n) || (n.length >= 2 && who.includes(n.slice(-2)) && who.length <= 6 && n.slice(-2) == who.slice(-2))));
  const exact = who => names.find(n => who && who.includes(n));
  const timed = LC.hasTime(msgs);
  const list = timed ? msgs.filter(m => m.text && LC.isTrial(m.text)) : [{ d: o.fallbackDate, t: "", who: "", text: msgs.map(m => m.text).join("\n"), i: 0 }];
  list.forEach(m => { const d = m.d || o.fallbackDate || "";
    LC.blocks(m.text).forEach(b => { let name = "", how = "";
      if (b.c) { const s = sched.filter(x => x.d == d && clsHit(x.c, b.c)); if (s.length == 1) { name = s[0].n; how = "班級"; } }
      if (!name && b.h) { const n = names.find(n => b.h.includes(n)); if (n) { name = n; how = "標題姓名"; } }
      if (!name && m.who) { const n = exact(m.who) || byWho(m.who); if (n) { name = n; how = "LINE 名稱"; } }
      items.push({ d, c: b.c, name, how, who: m.who, t: m.t, mi: m.i, text: b.l.join("\n") }); }); });
  // 還沒對應到的 → 用當天排班中「還沒被用掉」的家代當預設
  const used = new Set(items.filter(x => x.name).map(x => x.d + "|" + x.name));
  items.forEach(x => { if (x.name || !x.d) return; const s = sched.filter(y => y.d == x.d && !used.has(x.d + "|" + y.n) && (!x.c || clsHit(y.c, x.c)));
    if (s.length) { x.name = s[0].n; x.how = "當天排班（預設）"; used.add(x.d + "|" + x.name); } });
  // 每筆附近的照片訊息（同一人、同一天）→ 提示 LINE 上有幾張照片、時間點
  items.forEach(x => { x.pics = msgs.filter(m => m.photo && m.d == x.d && (m.who && m.who == x.who || !x.who)).map(m => ({ t: m.t, n: m.photo })); });
  return items; };

// ---------- 3. 議題分析 ----------
const NEG = /太鹹|偏鹹|好鹹|太淡|偏淡|沒味道|太油|偏油|油膩|太辣|偏辣|好辣|腥|臭|怪味|油耗|異味|異物|頭髮|蟲|蒼蠅|塑膠|鐵絲|不熟|沒熟|沒有熟|未熟|沒煮熟|粉紅|帶血|半生|生的|過硬|太硬|偏硬|很硬|太軟|爛爛|糊掉|冷掉|冰冷|涼掉|是涼的|不夠吃|吃不飽|份量少|太少|剩食|剩菜|浪費|過敏|腸胃|拉肚子|腹瀉|肚子痛|不舒服|嘔吐|吐了|衛生|發霉|酸掉|壞掉|過期|刺很多|魚刺|有刺|骨頭|碎骨|難吃|不好吃|不敢吃|吃不完|太乾|偏乾|很乾|沒有水果|食安|檢驗|抽驗|中毒|燙傷|溫度不夠/;
const ASK = /反映|建議|希望|請問|疑問|擔心|改善|改進|可否|能不能|能否|是否|為什麼|為何|怎麼會/;
const FOOD = /菜|飯|湯|肉|魚|雞|豬|牛|蛋|豆|麵|粥|水果|午餐|營養|廠商|團膳|口味|味道|份量|餐|食材|調味|烹調|廚/;
const REPLY_WHO = /營養師|學務|校方|學校|主任|午餐秘書|衛生組|校長/;
const REPLY_KW = /(?:營養師|學校|校方|學務處|學務主任|午餐秘書|衛生組|廠商|委員會|總務處)[^。\n]{0,8}(?:回覆|回應|說明|表示|答覆|已|會|將|處理|改善|轉知)|^(?:回覆|說明|營養師回覆|學校回覆)[:：]|已(?:經)?(?:轉知|反映給?|請廠商|要求廠商|改善|處理|回收)|將(?:改善|調整|檢討)/;
const STOP = new Set("的了是在有和與也都就要會很還請我你他她們這那個一不嗎呢吧啊喔哦耶嗯".split(""));
const FILLER = /反映|建議|希望|請問|覺得|不敢吃|一下|謝謝|感謝|可以|孩子|小孩|小朋友|今天|明天|昨天|真的|很多|有點|比較|營養師|回覆|說明|廠商|學校|已經|之後|問題/g;
const grams = s => { const t = String(s).replace(FILLER, " ").replace(/[^一-鿿A-Za-z0-9]/g, " "), g = new Set();
  t.split(/\s+/).forEach(w => { const cs = [...w].filter(c => !STOP.has(c)); for (let i = 0; i < cs.length - 1; i++) g.add(cs[i] + cs[i + 1]); cs.forEach(c => { if (/[\u4e00-\u9fff]/.test(c) && !COMMON.has(c)) g.add(c); }); }); return g; };
const COMMON = new Set("今天孩子小朋友家長大家覺得有點比較非常一下可以因為所以但是如果還是已經沒有就是什麼怎麼時候今明昨天每次都說想問人上下中來去到過著得地被讓給把從對於跟和或及而".split(""));
LC.sim = (a, b) => { const A = a instanceof Set ? a : grams(a), B = b instanceof Set ? b : grams(b); if (!A.size || !B.size) return 0; let n = 0; A.forEach(x => { if (B.has(x)) n++; }); return n / Math.min(A.size, B.size) * .6 + n / (A.size + B.size - n) * .4; };
const AGREE = /^(?:對|是的|沒錯|同意|贊成|附議|\+1|我也|我家也|我們家也|真的|確實|同感|嗯)/;
const days = (a, b) => Math.abs((new Date(a + "T12:00:00Z") - new Date(b + "T12:00:00Z")) / 864e5);
// 要遮蔽的名字：完整姓名、LINE 名稱裡的中文片段，以及三個字以上姓名的「名」（例如 林瓊瑩 → 瓊瑩）
const nameParts = names => { const o = new Set();
  [...(names || [])].forEach(n => { n = String(n || "").trim(); if (n.length >= 2) o.add(n);
    (n.match(/[\u4e00-\u9fff]{2,4}/g) || []).forEach(w => { if (w.length >= 2) o.add(w); if (w.length >= 3) o.add(w.slice(-2)); });
    (n.match(/[A-Za-z]{3,}/g) || []).forEach(w => o.add(w)); });
  return [...o].filter(w => !/^(?:家長|老師|營養|學校|媽媽|爸爸|代表|家代|班級|年級|午餐|試菜|委員|會長|幹部)$/.test(w)).sort((a, b) => b.length - a.length); };
LC.strip = (text, names) => { let t = String(text).replace(/\((?:[a-zA-Z][a-zA-Z ]{1,24}|emoji|sticker)\)/g, "");   // LINE 表情代碼，如 (smile)
  nameParts(names).forEach(n => { t = t.split(n).join("○○"); });
  t = t.replace(/(^|\n)\s*[\u4e00-\u9fff]{2,3}(?=\s*(?:早安|午安|晚安|你好|妳好|您好|好[，,！!～~ ]))/g, "$1○○");   // 「瓊瑩早安」這種問候前的稱呼
  return t.replace(/@\S+/g, "").replace(/09\d{2}[-\s]?\d{3}[-\s]?\d{3}/g, "（電話已移除）").replace(/[ \t]+\n/g, "\n").trim(); };
LC.isReply = t => REPLY_KW.test(t);
// ---- 摘要濃縮：去掉口語、情緒、客套與人名，留下具體事實（一段話）----
const SURN = "王李張劉陳楊黃趙吳周徐孫馬朱胡郭何高林羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘蔡蔣余于杜葉程蘇魏呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋付方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵萬錢嚴覃武戴莫孔向湯簡賴游詹施洪柯翁卓涂紀溫鄞連歐傅藍彭";
const ROLE = "營養師|老師|主任|組長|校長|護理師|阿姨|廚師|老闆|經理|專員|秘書|委員|會長|媽媽|媽咪|爸爸|爸比|阿嬤|阿公|家長|媽|爸";
const ROLE_RE = new RegExp(`([A-Za-z]{2,12}|[${SURN}][\u4e00-\u9fff]{0,2}?)\s*(${ROLE})`, "g");
const KEEP_PRE = /(?:學務|教務|總務|輔導|班導|導|級任|科任|午餐|衛生|護理|健康中心|學校|校方|廠商|團膳|的|位|個|家|和|跟|與|給|向|請|問|各|全|新|代|班|校|副|代理)$/;
const roleOf = r => /媽|爸|阿嬤|阿公|家長/.test(r) ? "家長" : r;
LC.unname = (text, names) => { let t = LC.strip(String(text).replace(/(?:感謝|謝謝|多謝)[^，,。！!\n]{0,12}?(?:反映|提醒|告知|分享|提供|回報)[，,。！!～~]*/g, ""), names).replace(/○○\s*(媽媽|媽咪|媽|爸爸|爸比|爸|家長)/g, "家長").replace(/(家代|家長|代表)\s*○○|○○\s*(?=家代|代表)/g, "$1").replace(/○○\s*/g, "");
  return t.replace(ROLE_RE, (all, pre, r) => KEEP_PRE.test(pre) || /^(?:張貼|高溫|高麗|方便|金額|白飯|白菜|黃瓜|陳皮|林口|石斑|江浙|余|向來|任何|周邊|周三|周一|周二|周四|周五|方式|方案|程序|段考|史上)/.test(pre + r) ? all : roleOf(r)); };
const ORAL = /哈{2,}|呵{2,}|XD+|QQ|囧|ㄏ+|嗚+|哭哭|笑死|[～~]+|(?:喔|哦|啦|耶|欸|唷|呦|嘛|齁|吼|捏|咧|吧|呀|ㄟ|ㄛ)(?=[，。！？!?,\s]|$)|^(?:那個|就是|其實|然後|話說|老實說|說真的|坦白說|不好意思|抱歉|打擾了?|想說|我覺得|個人覺得|感覺)[，,]?/g;
const POLITE = /^(?:各位(?:家長|夥伴|代表)?|大家|家長們|家代們?)?(?:好|午安|早安|晚安|你好|妳好|您好)?[，,！!]?$|^(?:早安|午安|晚安|你好|妳好|您好|大家好)[^。]{0,6}$|^(?:謝謝|感謝|辛苦了|收到|好的|了解|麻煩了?|拜託|先這樣)[^。]{0,12}$|^感謝[^。]{0,10}(?:反映|提供|分享|關心|告知)/;
const KID = /我家(?:的)?(?:小孩|孩子|寶貝|女兒|兒子|小朋友)|我們家(?:的)?(?:小孩|孩子|小朋友)|孩子們|小朋友們?|小孩子?/g;
const LEAD = /^(?:(?:各位)?(?:家長|夥伴|代表|家代)?們?(?:好|早安|午安|晚安)|大家好|您好|你好|跟大家(?:說|報告)一下|想(?:要)?(?:跟大家)?(?:反映|請問|詢問|分享)(?:一下)?|請問(?:一下)?|反映(?:一下)?|另外|補充(?:一下)?|再來|還有)[，,：:\s]*/;
LC.brief = (texts, names, max) => { const out = [];
  [].concat(texts).forEach(tx => LC.unname(tx, names).split(/[\n。！？!?；;]+/).forEach(x => {
    let t = x.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(ORAL, "").replace(LEAD, "").replace(LEAD, "").replace(AGREE, "").replace(KID, "學生").replace(/今天|今日/g, "當日").replace(/昨天/g, "前一日").replace(/我們班(?:上)?也(?:是|有|一樣)/g, "其他班級也有相同情形").replace(/(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "，").replace(/真的|超級?|好像|有點|蠻|滿|整個|根本|居然|竟然|完全/g, m => m == "完全" ? m : "").replace(/\s+/g, " ").replace(/^[，,、\s]+|[，,、\s]+$/g, "").trim();
    if (t.length < 4 || POLITE.test(t) || /^(?:請問)?(?:可以|能不能|要不要|該不該)(?:跟[^，]{0,6})?反映(?:一下)?嗎?$/.test(t) || LC.isChat(t) && !SPEC.test(t)) return;
    if (out.some(o => o.includes(t) || LC.sim(o, t) > .7)) return; const k = out.findIndex(o => t.includes(o)); if (k >= 0) out[k] = t; else out.push(t); }));
  let r = out.join("；"); if (max && r.length > max) { r = ""; for (const o of out) { if ((r + "；" + o).length > max && r) break; r += (r ? "；" : "") + o; } if (r.length > max) r = r.slice(0, max - 1) + "…"; }
  return r ? r + "。" : ""; };
// 純情緒、閒聊（沒有具體事實）不算議題
const EMO = /^(?:天啊|天哪|好扯|太扯|扯|傻眼|太誇張|誇張|無言|真的假的|太可怕|好可怕|好恐怖|氣死|超生氣|好生氣|不敢相信|心疼|唉|哇|蛤|嗯嗯|收到|謝謝|感謝|辛苦了|好的|了解|讚|\+1|同意|附議)/;
const SPEC = /\d|今天|昨天|早上|中午|[一二三四五六七八九十]年級|\d{3}班|班上|魚|肉|雞|豬|牛|蛋|飯|湯|菜|麵|水果|便當|餐|廠商|營養師|學校|廚房|檢驗|留樣|溫度|異物|蟲|頭髮|腸胃|拉肚子|嘔吐|過敏/;
LC.isChat = t => { const s = String(t).replace(/[\s\p{Extended_Pictographic}!！?？.。,，~～…]+/gu, ""); return s.length < 8 || (EMO.test(s) && !SPEC.test(s.replace(EMO, ""))); };
// 分類建議（可多個）
const CATRE = [["食安與衛生", /異物|頭髮|蟲|蒼蠅|塑膠|鐵絲|不熟|沒熟|沒有熟|未熟|沒煮熟|粉紅|帶血|半生|生的|腸胃|拉肚子|腹瀉|肚子痛|嘔吐|吐了|不舒服|衛生|發霉|酸掉|壞掉|過期|中毒|食安|檢驗|抽驗|留樣|腥|臭|異味|油耗|送醫|就醫/],
  ["菜色與份量", /鹹|淡|太油|偏油|油膩|辣|太硬|偏硬|太軟|爛|乾|難吃|口味|味道|份量|不夠|吃不飽|太少|剩食|剩菜|菜色|水果|魚刺|有刺|骨頭/],
  ["溫度與供餐時間", /冷掉|冰冷|涼|溫度|太燙|燙傷|晚到|延遲|太晚|送餐|供餐時間|來不及/],
  ["特殊飲食／過敏", /過敏|素食|蛋奶素|全素|宗教|清真|乳糖|麩質|堅果|特殊飲食/],
  ["制度與流程", /招標|契約|合約|稽核|評鑑|記點|罰款|懲處|委員會|流程|SOP|制度|申請|退費|費用|繳費|規格/]];
LC.cats = t => { const r = CATRE.filter(([, re]) => re.test(t)).map(([c]) => c); return r.length ? r : ["其他"]; };
LC.isIssue = t => { const s = String(t).trim(); return s.length >= 8 && !LC.isChat(s) && (NEG.test(s) || (ASK.test(s) && FOOD.test(s)) || (REPLY_KW.test(s) && FOOD.test(s))); };
const title = t => { let s = String(t).split("\n").map(x => x.trim()).find(x => x.length >= 4) || String(t).trim();
  s = s.replace(AGREE, "").replace(/^(?:今天|今日|昨天)的?/, "").replace(/^(?:各位|大家好|您好|你好|想(?:要)?(?:跟大家)?(?:反映|請問|詢問)(?:一下)?|請問(?:一下)?|反映(?:一下)?|另外|補充)[，,：:\s]*/g, "").replace(/[，。！？!?、,].*$/, "");
  return s.slice(0, 24) || "（請填標題）"; };
// opts：{ issues:[{ID,日期,標題,摘要,回覆,狀態}], names:[要遮蔽的姓名], skipTrial:true }
LC.issues = (msgs, opts) => { const o = opts || {}, hide = new Set([...(o.names || []), ...msgs.map(m => m.who).filter(Boolean)]);
  const cand = msgs.filter(m => m.text && !(o.skipTrial !== false && LC.isTrial(m.text) && !LC.isReply(m.text)) && (LC.isIssue(m.text) || REPLY_WHO.test(m.who || "") && FOOD.test(m.text) && !LC.isChat(m.text)));
  const cl = [];
  cand.forEach(m => { const g = grams(m.text), rep = LC.isReply(m.text) || REPLY_WHO.test(m.who || ""); let best = null, bs = 0;
    if (o.byDay) { best = cl.find(c => c.d == m.d) || (rep ? [...cl].reverse().find(c => !m.d || days(m.d, c.last) <= 7) : null) || null; bs = best ? 1 : 0; }   // 同一天的訊息視為同一事件（例如 12/9 食安事件）
    else cl.forEach(c => { if (m.d && c.d && days(m.d, c.last) > (rep ? 14 : 7)) return; let s = LC.sim(g, c.g);
      const near = c.last == m.d && c.lastI >= m.i - 4;   // 同一天、相隔幾則訊息內＝多半在接話
      if (near) s += .08; if (rep && !c.reply.length && c.last == m.d) s += .08;
      if (rep) { let k = 0; g.forEach(x => { if (x.length == 2 && c.g.has(x)) k++; }); if (k) s += Math.min(k, 3) * .05; }   // 回覆和原問題有共同詞（如「雞肉」） if (m.who && c.who.has(m.who) && near) s += .1;
      if (near && AGREE.test(m.text.trim())) s += .3; if (s > bs) { bs = s; best = c; } });
    if (best && bs >= (rep ? .12 : best.last == m.d ? .25 : .32)) { best.msgs.push(m); (rep ? best.reply : best.ask).push(m); g.forEach(x => best.g.add(x)); best.last = m.d || best.last; best.lastI = m.i; if (m.who) best.who.add(m.who); }
    else cl.push({ d: m.d, last: m.d, lastI: m.i, g, msgs: [m], ask: rep ? [] : [m], reply: rep ? [m] : [], who: new Set(m.who ? [m.who] : []) }); });
  const iss = (o.issues || []).map(i => ({ i, g: grams(i["標題"] + " " + i["標題"] + " " + i["摘要"] + " " + i["回覆"]) }));
  return cl.map(c => {
    const summary = LC.brief(c.ask.map(m => m.text), hide, 160), reply = LC.brief(c.reply.map(m => m.text), hide, 160), base = c.ask.find(m => !AGREE.test(m.text.trim())) || c.ask[0] || c.reply[0];
    const match = iss.map(x => ({ id: x.i.ID, title: x.i["標題"], s: LC.sim(c.g, x.g) - (c.d && x.i["日期"] && days(c.d, x.i["日期"]) > 30 ? .15 : 0) })).filter(x => x.s >= .12).sort((a, b) => b.s - a.s).slice(0, 5);
    const top = match[0] && match[0].s >= .18 ? match[0] : null;
    return { d: c.d, title: title2(summary), summary, reply, tags: LC.cats(c.msgs.map(m => m.text).join("\n")), status: reply ? "已回覆" : "追蹤中", match, act: top ? top.id : "new", raw: c.msgs.map(m => ({ d: m.d, t: m.t, who: m.who, text: m.text, reply: LC.isReply(m.text) || REPLY_WHO.test(m.who || "") })) }; });
};
// 更新既有議題：把新的內容接在後面（已有的句子不重複）
LC.merge = (old, add) => { old = String(old || "").trim(); add = String(add || "").trim(); if (!add) return old; if (!old) return add;
  const fresh = add.split("\n").filter(l => l.trim() && !old.includes(l.trim())); return fresh.length ? old + "\n" + fresh.join("\n") : old; };

// ---------- 4. 照片的拍攝／存檔時間 ----------
// 依序看：EXIF 拍攝時間 → 檔名裡的日期（LINE_P20261109_120512、IMG_20261109_…、2026-11-09 …）→ 檔案修改時間
LC.exifTime = buf => { try { const v = new DataView(buf); if (v.getUint16(0) != 0xFFD8) return "";
  let o = 2; while (o < v.byteLength - 4) { const mk = v.getUint16(o), len = v.getUint16(o + 2); if (mk == 0xFFE1 && v.getUint32(o + 4) == 0x45786966) return tiff(v, o + 10); if ((mk & 0xFF00) != 0xFF00) break; o += 2 + len; }
  } catch (e) {} return ""; };
function tiff(v, s) { const le = v.getUint16(s) == 0x4949, u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le), str = (o, n) => { let r = ""; for (let i = 0; i < n; i++) { const c = v.getUint8(o + i); if (!c) break; r += String.fromCharCode(c); } return r; };
  const ifd = (o, want) => { const n = u16(o), r = {}; for (let i = 0; i < n; i++) { const e = o + 2 + i * 12, tag = u16(e); if (want.includes(tag)) r[tag] = tag == 0x8769 ? u32(e + 8) : str(s + u32(e + 8), 19); } return r; };
  const a = ifd(s + u32(s + 4), [0x8769, 0x0132]); let t = "";
  if (a[0x8769]) { const b = ifd(s + a[0x8769], [0x9003, 0x9004]); t = b[0x9003] || b[0x9004] || ""; } t = t || a[0x0132] || "";
  const m = t.match(/(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/); return m && m[1] > "2000" ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : ""; }
LC.nameTime = n => { let m = String(n).match(/(20\d\d)[-_.]?([01]\d)[-_.]?([0-3]\d)[ _\-T.]?(?:([0-2]\d)[-_.:h]?([0-5]\d))?/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return `${m[1]}-${m[2]}-${m[3]}${m[4] ? ` ${m[4]}:${m[5]}` : ""}`; return ""; };
LC.fileTime = async f => { let t = "", src = "";
  try { if (/jpe?g$/i.test(f.name) || f.type == "image/jpeg") { t = LC.exifTime(await f.slice(0, 131072).arrayBuffer()); if (t) src = "拍攝時間"; } } catch (e) {}
  if (!t) { t = LC.nameTime(f.name); if (t) src = "檔名"; }
  if (!t && f.lastModified) { const d = new Date(f.lastModified); t = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; src = "檔案時間"; }
  return { ts: t, d: t.slice(0, 10), src }; };
// 把照片分配給目標（targets：[{key,d,t?,pics?:[{t}]}]）：同一天 → 時間最接近的那筆；同一天只有一筆就給它
LC.assign = (photos, targets) => photos.map(p => { const same = targets.filter(x => x.d && x.d == p.d); if (!same.length) return "";
  if (same.length == 1 || !p.ts || p.ts.length < 16) return same[0].key; const tm = p.ts.slice(11, 16), mins = s => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  let best = same[0], bd = 1e9; same.forEach(x => { const ts = [...(x.pics || []).map(y => y.t), x.t].filter(Boolean); ts.forEach(s => { const dd = Math.abs(mins(s) - mins(tm)); if (dd < bd) { bd = dd; best = x; } }); });
  return best.key; });

// ---------- 5. 家代群討論 → 家代提問議題（2.1：不限午餐） ----------
// 規則沿用上面的試菜網議題萃取：只挑具體的問題、建議與回覆；去掉口語、客套、人名；相近的訊息併成一則。
// opts：{ issues:[{ID,日期,標題,摘要,回覆}], names:[要遮蔽的姓名], officer:/會長|副會/, cat:(text)=>({main,sub}), byDay }
const ASK2 = /請問|想問|想請教|請教|反映|建議|希望|疑問|擔心|改善|可否|能不能|能否|是否|為什麼|為何|怎麼會|怎麼辦|有沒有|會不會|要不要|可不可以|[？?]/;
const TOPIC = /學校|校方|老師|導師|班上|班級|年級|課|作業|考試|評量|活動|校慶|運動會|園遊會|表演|典禮|畢業|講座|志工|午餐|營養|廚房|餐|便當|蒸飯|接送|放學|上學|交通|校門|側門|導護|停車|安全|霸凌|受傷|廁所|冷氣|飲水機|設施|施工|操場|捐款|募款|收據|家長會|家代|會議|會費|經費|社團|課後|課照|才藝|安親|幼兒園|附幼|流感|腸病毒|疫苗|生病|請假|制服|運動服|書包|繳費|費用|報名|表單|回條|校外教學|戶外|營隊|游泳|英語|電腦|平板|\d{3}班|\d+\s*[\/／]\s*\d+/;
const REPLY2 = /經詢問|詢問(?:過|了)?學校|學校(?:回覆|表示|說明|回應)|學務處(?:回覆|表示|說明)|教務處|總務處|校方(?:回覆|表示|說明)|已(?:轉達|轉知|反映|請|協調|聯繫|確認)|說明如下|回覆如下|答覆|會再(?:確認|詢問|追蹤)|將(?:改善|調整|檢討|處理)|謝謝(?:提問|反映|詢問)/;
LC.discuss = (msgs, opts) => {
  const o = opts || {}, off = o.officer || /會長|副會/, hide = new Set([...(o.names || []), ...msgs.map(m => m.who).filter(Boolean)]);
  const isOff = m => off.test(m.who || "");
  // 幹部的布達（【轉知…】、長篇公告）不是回覆
  const isAnn = t => /^\s*(?:@All\s*)?[【\[［]|^\s*@All\b|#全校家代|請(?:各班)?家代協助轉發/i.test(t) && !/經詢問|回覆如下|說明如下/.test(t) || t.length > 260 && !REPLY2.test(t.slice(0, 80));
  const asky = t => { const s = String(t).trim(); return s.length >= 10 && !LC.isChat(s) && (NEG.test(s) && FOOD.test(s) || ASK2.test(s) && TOPIC.test(s)); };
  const cand = msgs.filter(m => m.text && !(LC.isTrial(m.text) && !REPLY2.test(m.text)) && (isOff(m) ? !isAnn(m.text) && (REPLY2.test(m.text) || REPLY_KW.test(m.text)) : !isAnn(m.text) && asky(m.text)));
  const cl = [];
  cand.forEach(m => { const g = grams(m.text), rep = isOff(m) || REPLY2.test(m.text); let best = null, bs = 0;
    if (o.byDay) { best = cl.find(c => c.d == m.d) || null; bs = best ? 1 : 0; }
    // 比對對象：問題用「第一則提問」和「最後一則」（避免越併越大、什麼都吸進來）；回覆用整串
    else cl.forEach(c => { if (m.d && c.d && days(m.d, c.last) > (rep ? 7 : 5)) return; let s = rep ? LC.sim(g, c.ga) : Math.max(LC.sim(g, c.g0), LC.sim(g, c.gl));
      const near = c.last == m.d && c.lastI >= m.i - 6;
      if (rep) { let k = 0; g.forEach(x => { if (x.length == 2 && c.g.has(x)) k++; }); if (k) s += Math.min(k, 4) * .05; if (!c.reply.length && c.last == m.d && c.lastI >= m.i - 15) s += .08;
        if (o.cat && !c.reply.length && days(m.d, c.last) <= 2) { const k1 = c.cat || (c.cat = o.cat(c.ask.map(x => x.text).join(' ')).main); if (k1 && k1 != '其他' && o.cat(m.text).main == k1) s += .12; } }
      else if (near && AGREE.test(m.text.trim())) s += .35;
      else if (near && /^.{0,14}(?:也有|也是|也一樣|一樣|同樣|相同)/.test(m.text.trim())) s += .25;   // 「我們班也有家長反映…」
      if (s > bs) { bs = s; best = c; } });
    if (rep && (!best || bs < .2)) return;   // 對不到問題的幹部訊息（多半是公告、閒聊）不算
    if (best && bs >= (rep ? .2 : .38)) { best.msgs.push(m); (rep ? best.reply : best.ask).push(m); g.forEach(x => best.g.add(x)); if (!rep) { best.gl = g; g.forEach(x => best.ga.add(x)); } best.last = m.d || best.last; best.lastI = m.i; if (m.who && !rep) best.who.add(m.who); }
    else if (!rep) cl.push({ d: m.d, last: m.d, lastI: m.i, g: new Set(g), ga: new Set(g), g0: g, gl: g, msgs: [m], ask: [m], reply: [], who: new Set(m.who ? [m.who] : []) }); });
  const iss = (o.issues || []).map(i => ({ i, g: grams(i["標題"] + " " + i["標題"] + " " + (i["摘要"] || "") + " " + (i["回覆"] || "")) }));
  return cl.filter(c => c.ask.length).map(c => {
    const summary = tidyQ(LC.brief(c.ask.map(m => m.text), hide, 200)), reply = tidyA(LC.brief(c.reply.map(m => m.text), hide, 400));
    const all = c.ask.map(m => m.text).join("\n");
    const match = iss.map(x => ({ id: x.i.ID, title: x.i["標題"], s: LC.sim(c.g, x.g) - (c.d && x.i["日期"] && days(c.d, x.i["日期"]) > 30 ? .15 : 0) })).filter(x => x.s >= .15).sort((a, b) => b.s - a.s).slice(0, 5);
    const cat = o.cat ? o.cat(all) : { main: "其他", sub: "" };
    return { d: c.d, title: title2(summary), summary, reply,
      main: cat.main, sub: cat.sub, asks: c.who.size || 1, status: reply ? "已回覆" : "處理中", match, act: match[0] && match[0].s >= .3 ? match[0].id : "new",
      raw: c.msgs.map(m => ({ d: m.d, t: m.t, off: isOff(m), text: unperson(LC.strip(m.text, hide)) })), key: "line:" + c.d + ":" + (c.ask[0].t || "") + ":" + String(c.ask[0].text).length };
  }).filter(x => x.summary.replace(/[。；\s]/g, "").length >= 10);
};
// 「施○○先生」「王小姐」這類署名、稱呼 → 角色
const unperson = t => String(t).replace(new RegExp(`[${SURN}][\u4e00-\u9fff]{0,2}(先生|小姐|女士|太太)`, "g"), "家長").replace(/[\u4e00-\u9fff]{1,3}(?=會長好|副會長?好)/g, "");
// 提問：去掉開場白、轉述語、客套，留下事實與問題
const Q_LEAD = /^(?:(?:各位)?(?:會長|副會長?|家長會)?(?:的)?(?:前輩們?|夥伴們?)?(?:大家)?(?:好|午安|早安|晚安)|題外話|另外?|再追加一個問題|(?:剛)?(?:接到)?班上(?:有)?家長(?:在)?(?:詢問|反應|反映|說)|有家長(?:說|在詢問|詢問|反應|反映)?|(?:想|再)?(?:請問|想問)(?:一下)?|反[應映]一下|這邊確認|不好意思|您們辛苦了|辛苦了)[，,：:\s]*/;
const Q_DROP = /^(?:謝謝您?們?|感謝|再?麻煩您?們?(?:協助)?(?:了)?|拜託|包括我自己也是這樣|不知道大家(?:是否|有沒有)[^；]{0,16}|以便讓關心的家長們安心)[，,。]?$/;
const tidyQ = t => { const parts = String(t).replace(/。$/, "").split("；").map(x => { let y = x.trim(), z; do { z = y; y = y.replace(Q_LEAD, ""); } while (y !== z); return unperson(y.replace(/反應/g, "反映")); }).filter(x => x.length >= 4 && !Q_DROP.test(x));
  return parts.length ? parts.join("；") + "。" : ""; };
// 回覆：去掉「稍晚回覆」「先跟學校確認」「謝謝大家」這類過程與客套
const A_DROP = /稍晚回覆|明早.{0,12}轉知|先(?:跟|與|向).{0,10}確認|再更新給大家|還請再?協助轉知|謝謝大家|感謝(?:詢問|回饋|大家)|再次感謝|歡迎隨時|還請家長們安心$|^謝謝|^以上.{0,10}(?:資訊|說明)/;
const tidyA = t => { const parts = String(t).replace(/。$/, "").split("；").map(x => unperson(x.trim().replace(/^(?:根據|經過?)(?=.{0,8}(?:回覆|說明|確認))/, ""))).filter(x => x.length >= 6 && !A_DROP.test(x));
  return parts.length ? parts.join("；") + "。" : ""; };
// 標題：第一個有內容的句子，去掉轉述開頭，28 字內
const title2 = sum => { const f = String(sum).replace(/。$/, "").replace(/^(?:當日|前一日)的?/, "").split(/[；，,]/).map(x => x.trim()).find(x => x.length >= 6) || String(sum);
  const t = f.replace(/^(?:是否|請問|想請問|可否|能否)/, "").replace(/[嗎呢]$/, ""); return (t.length > 28 ? t.slice(0, 27) + "…" : t) || "（請填標題）"; };

root.LC = LC; if (typeof module != "undefined") module.exports = LC;
})(typeof window != "undefined" ? window : globalThis);
