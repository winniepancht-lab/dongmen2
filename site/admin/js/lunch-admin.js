(() => {
const C = window.CONFIG, { $, E, md, wd } = H, p2 = n => String(n).padStart(2, "0");
let KEY = "", S = null, tab = localStorage.getItem("dmpa_tab") || "pend", edit = null, batch = [], dn = [];
const rf = { q: "", s: "", n: 60, from: "", to: "" }, mm = { from: "", to: "", msg: "", stop: false, mon: "" }, openRec = new Set(), sts = { q: "", sort: "cls", dir: 1, grade: "", f: "all", per: "all" }, dly = { pre: "week", miss: false }, lk = { q: "", f: "all", grade: "", sort: "cls", d: "" }, selRec = new Set();

//PARSE-START
const SKIP = new Set(["試菜人員", "家長：", "家長:", "家長", "行政代表", "家長代表", "試吃意見", "輪值時間", "人員"]);
const { clsOf, clsHit, isKG } = LC;   // 班級規則（含附幼班名）統一放在 linechat.js
function toIso(v) { if (typeof v == "number" && v > 40000 && v < 60000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const m = String(v == null ? "" : v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? `${m[1]}-${("0" + m[2]).slice(-2)}-${("0" + m[3]).slice(-2)}` : ""; }
function parseRS(sheets, rosterAoa) {
  const roster = []; rosterAoa.forEach(r => { const c = String(r[2] || "").trim(), n = String(r[3] || "").trim(); if ((/^[1-6]\d{2}[A-Za-z]?$/.test(c) || isKG(c)) && n) roster.push({ name: n, cls: c }); });
  const names = new Set(roster.map(x => x.name)), schedule = [], seen = new Set(), miss = new Set();
  sheets.forEach(sh => { let cur = ""; sh.forEach(r => { const d = toIso(r[0]); if (d) cur = d; if (!cur) return;
    for (let i = 2; i < r.length; i++) { const n = String(r[i] == null ? "" : r[i]).trim(); if (!n || SKIP.has(n) || /[：:]$/.test(n)) continue;
      if (names.has(n)) { const k = cur + n; if (!seen.has(k)) { seen.add(k); schedule.push({ date: cur, name: n }); } } else miss.add(n); } }); });
  return { roster, schedule, missing: [...miss] }; }
// 已完成名單：每行含日期＋姓名（或班級），回傳 [{d,name,c,raw}]
function parseDone(text, roster, schedule, today) {
  const names = [...new Set(roster.map(r => r["姓名"]))].sort((a, b) => b.length - a.length), out = [], q2 = n => String(n).padStart(2, "0");
  const dateIn = s => { let m = s.match(/(\d{4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/); if (m) return `${m[1]}-${q2(m[2])}-${q2(m[3])}`;
    m = s.match(/(?<!\d)(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})\s*日?/); if (!m) return ""; const y = +today.slice(0, 4); let d = `${y}-${q2(m[1])}-${q2(m[2])}`;
    if (d > new Date(new Date(today + "T12:00:00Z").getTime() + 7 * 864e5).toISOString().slice(0, 10)) d = `${y - 1}-${q2(m[1])}-${q2(m[2])}`; return d; };
  text.split("\n").forEach(line => { line = line.trim(); if (!line) return; const d = dateIn(line); if (!d) { out.push({ d: "", name: "", c: "", raw: line }); return; }
    let rest = line; const found = []; names.forEach(n => { if (rest.includes(n)) { found.push(n); rest = rest.split(n).join(" "); } });
    if (found.length) found.forEach(n => out.push({ d, name: n, c: "", raw: line }));
    else { const ck = clsOf(line), m = ck ? schedule.filter(s => s.d == d && clsHit(s.c, ck)) : []; if (m.length) m.forEach(x => out.push({ d, name: x.n, c: "", raw: line })); else out.push({ d, name: "", c: ck, raw: line }); } });
  return out; }
//PARSE-END

// ---------- 基礎 ----------
const api = async (op, p = {}, ms = 120000) => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
  try { const r = await (await fetch(C.GAS_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ key: KEY, op }, p)), signal: ac.signal })).json();
    if (r.status !== "success") throw new Error(r.message || "失敗"); if (r.photoFailed) photoWarn.push(r.photoError || r.photoFailed + " 張照片沒有存進去"); return r; }
  catch (e) { throw new Error(e.name == "AbortError" ? "伺服器回應逾時" : e.message); } finally { clearTimeout(tm); } };
// 可收合區塊（記住開合狀態）
const folds = new Set(JSON.parse(localStorage.getItem("dmpa_fold") || '["links","add1"]'));
const fold = (k, title, body) => `<details class="fold" data-fold="${k}" ${folds.has(k) ? "open" : ""}><summary><h2>${title}</h2></summary><div class="fb">${body}</div></details>`;
const weekdays = (from, to) => { const o = []; for (let d = from; d && to && d <= to && o.length < 400; d = H.addDays(d, 1)) { const w = new Date(d + "T12:00:00Z").getUTCDay(); if (w > 0 && w < 6) o.push(d); } return o; };
let tt; const toast = (t, er) => { const e = $("ltoast"); e.textContent = t; e.className = er ? "er" : ""; e.style.display = "block"; e.style.whiteSpace = "pre-line"; clearTimeout(tt); tt = setTimeout(() => e.style.display = "none", er ? 9000 : 3800); };
// 照片存不進去、或在這台裝置讀不到時，不要只顯示「✅ 完成」：改成提醒（文字已存好）
const photoWarn = []; let picBad = 0;
const warnPics = () => { const m = [picBad ? H.badPics(picBad) : "", photoWarn.length ? "⚠️ 有照片沒有存進雲端硬碟：" + photoWarn.join("；") : ""].filter(Boolean).join("\n"); photoWarn.length = 0; picBad = 0; return m; };
const run = async (fn, ok, btn) => { if (btn) btn.disabled = true; photoWarn.length = 0; try { const r = await fn(); const w = warnPics(); if (w) toast((ok && r ? (typeof ok == "function" ? ok(r) : ok) + "\n" : "") + w, 1); else if (ok) toast(typeof ok == "function" ? ok(r) : ok); return r === undefined ? true : r; }
  catch (e) { toast("⚠️ " + (e.message == "Failed to fetch" ? "連線失敗，請先確認是否已送出，避免重複" : e.message), 1); return null; } finally { if (btn) btn.disabled = false; } };
const FRONT = (window.CONFIG || {}).VERSION || "2.3.3", verWarn = () => S.version == FRONT ? "" : `<div class="warn">⚠️ 後端 Apps Script 是 ${E(S.version)} 版，網頁是 ${FRONT} 版，部分功能會異常。請貼上最新的 Code.gs 並部署為「新版本」。</div>`;
const reload = async () => { S = await api("state"); if (!S.records) throw new Error("Apps Script 還不是 2.0 版：請貼上新的 Code.gs 並部署為「新版本」"); render(); autoMenu(); };
const gradeOf = c => (String(c || "").match(/[1-6]/) || [""])[0], GN = { 1: "一", 2: "二", 3: "三", 4: "四", 5: "五", 6: "六" };
const ck = c => { const m = String(c || "").split("/")[0].match(/(\d)(\d{2})([A-Za-z]?)/); return m ? [+m[1], +m[2], m[3]] : [9, 99, ""]; };
const cmpCls = (a, b) => { const x = ck(a), y = ck(b); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]); };
const DONE = new Set(["待審", "已發布", "僅記錄"]), EMO = { ok: "✅", wait: "⏳", in: "↩", hide: "🔽", rec: "📝", miss: "❌", today: "🕓", later: "🕓" };
// 某家代某輪值日的紀錄：①同名同日 ②同日、沒填姓名但班級相符的補登（如 LINE 匯入沒對到人、v2 舊資料）
// ③同名、補登在輪值日前後 3 天內（實際試菜日和班表不同），且那天不是他另一個輪值日；只算給最近的輪值日 → 都算已完成，不算缺填
const dayGap = (a, b) => Math.abs((new Date(a + "T12:00:00Z") - new Date(b + "T12:00:00Z")) / 864e5);
const recFor = (n, d) => { if (!n) return null; const R = S.records, pick = f => R.find(x => f(x) && x["狀態"] != "隱藏") || R.find(f), nm_ = x => String(x["姓名"] || "").trim();
  let r = pick(x => nm_(x) == n && x["日期"] == d); if (r) return r;
  r = pick(x => x["代班"] == n && dayGap(x["日期"], d) <= 3 && (x["日期"] == d || !S.schedule.some(y => y.n == n && y.d == x["日期"]))); if (r) return r;   // 別人代班
  const cls = String((repOf(n) || {})["班級"] || "").split("/").filter(c => c.length >= 3);
  r = pick(x => !nm_(x) && x["日期"] == d && String(x["班級"] || "").split("/").some(k => k.length >= 3 && cls.some(c => c.startsWith(k) || k.startsWith(c)))); if (r) return r;
  const mine = new Set(S.schedule.filter(x => x.n == n).map(x => x.d));
  const near = x => [...mine].sort((a, b) => dayGap(a, x["日期"]) - dayGap(b, x["日期"]) || a.localeCompare(b))[0];   // 一筆補登只算給最近的那個輪值日
  return pick(x => nm_(x) == n && !x["代班"] && !mine.has(x["日期"]) && dayGap(x["日期"], d) <= 3 && near(x) == d) || null; };
const stOf = (n, d) => { const r = recFor(n, d);
  if (!r) return d < S.today ? "miss" : d == S.today ? "today" : "later"; return { "待審": "wait", "已發布": "ok", "退回": "in", "隱藏": "hide", "僅記錄": "rec" }[r["狀態"]]; };
const subBy = (n, d) => { const r = recFor(n, d); return r && r["代班"] == n ? r["姓名"] : ""; };
const cx = (n, d, extra) => `<span class="cx ${stOf(n, d)}" ${n ? `data-go="${E(n)}"` : ""}>${EMO[stOf(n, d)]} ${E(n)}${subBy(n, d) ? `<small>（${E(subBy(n, d))} 代班）</small>` : ""}${extra || ""}</span>`;
const pend = () => S.records.filter(r => r["狀態"] == "待審");
const pendIss = () => S.issues.filter(i => i["來源"] == "家代提報" && !i["合併至"] && progOf(i) == "待查證").sort((a, b) => String(a["建立時間"]) < String(b["建立時間"]) ? 1 : -1);
const reps = () => S.roster.filter(r => r["啟用"] != "否");
// 家代下拉選單：有給日期時，當天輪值的家代排最前面（並標示填寫狀態）
const repOpts = (sel, d) => { const all = [...reps()].sort((a, b) => cmpCls(a["班級"], b["班級"])), on = new Set(d ? S.schedule.filter(x => x.d == d).map(x => x.n) : []);
  const o = r => `<option value="${E(r["姓名"])}" ${r["姓名"] == sel ? "selected" : ""}>${E(r["班級"])} ${E(r["姓名"])}${on.has(r["姓名"]) ? " " + EMO[stOf(r["姓名"], d)] : ""}</option>`;
  const a = all.filter(r => on.has(r["姓名"])), b = all.filter(r => !on.has(r["姓名"]));
  return `<option value="">（不在名單／不指定）</option>` + (a.length ? `<optgroup label="📅 ${md(d)} 輪值">${a.map(o).join("")}</optgroup><optgroup label="其他家代">${b.map(o).join("")}</optgroup>` : b.map(o).join("")); };
const xlsxLib = () => window.XLSX ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = ok; s.onerror = () => no(new Error("Excel 解析元件載入失敗，請檢查網路")); document.head.appendChild(s); });
const chipOf = s => `<span class="chip ${s == "待審" ? "wait" : s == "已發布" || s == "僅記錄" ? "ok" : "in"}">${{ "待審": "⏳ 待審", "已發布": "✅ 已上線", "退回": "↩ 已退回", "隱藏": "🔽 已下架", "僅記錄": "📝 僅記錄" }[s] || s}</span>`;
const nm = n => E(n || "（未指定）");
const dl = (name, txt) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + txt], { type: "text/csv" })); a.download = name; a.click(); };
const csv = rows => rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
const seg = (id, val, opts) => `<div class="seg" data-seg="${id}">${opts.map(([k, v]) => `<button class="${k == val ? "on" : ""}" data-v="${k}">${v}</button>`).join("")}</div>`;

// ---------- 登入與版面 ----------
// 2.0：登入改由資訊站後台統一處理（同一組管理密碼），登入後呼叫 LUNCH_ADMIN.start(密碼)
let started = false;
window.LUNCH_ADMIN = { start: async k => { KEY = k; await reload(); started = true; }, S: () => S, open: (m, t) => { localStorage.setItem(m == "rep" ? "dmpa_tab_rep" : "dmpa_tab", t); if (m == mode) tab = t; }, stOf: (n, d) => stOf(n, d), show: m => { const nm = m == "rep" ? "rep" : "lunch"; if (nm != mode) { mode = nm; tab = localStorage.getItem(tabKey()) || TABS_OF()[0][0]; } if (started) render(); }, reload: () => reload() };
$("rl").onclick = () => run(reload, "已更新為最新資料", $("rl"));
// 2.1.1：同一套資料分兩個後台項目——「🍱 試菜」與「👥 家代」（名冊、個人連結共用於試菜與家代提問）
const TABS_BY = { lunch: [["pend", "📥 待審核"], ["add", "✍️ 補登"], ["rec", "🔍 試菜紀錄"], ["sch", "🗓️ 輪值班表"], ["day", "📅 每日輪值"], ["stat", "📊 統計"], ["set", "🍱 菜單與資料"]],
  rep: [["ros", "👪 家代名冊"], ["lnk", "📱 個人連結與 QR Code"]] };
let mode = "lunch";
const TABS_OF = () => TABS_BY[mode];
const TAB_HINT = { pend: "家代送來、還沒審核的試菜紀錄（核可後上線）。家代提問請到上方「💬 家代提問」處理。",
  add: "幹部代為登錄試菜：單筆補登、貼 LINE 對話批次補登、只補照片；也可以標記「代班」。",
  iss: "已確認的議題：時間軸、校方回覆、佐證照片、公開與否、合併；也可以貼 LINE 對話整理成候選議題。",
  rec: "查詢所有試菜紀錄，修改文字與照片、上下架、刪除，或改「代班」。",
  sch: "月曆排班（新增、移除、改日期、調換、代班）、Excel 匯入班表。家代名單請到上方「👥 家代」。",
  day: "逐日看每位輪值家代有沒有填、狀態如何，點姓名看他的紀錄。",
  stat: "各家代與各年級的試菜次數、覆蓋率、達成率、缺填，可匯出 CSV。",
  set: "教育部平台菜單同步與顯示設定、備份匯出、從舊試菜網搬資料、系統狀態。",
  ros: "家代名單：新增、改班級或姓名、刪除、停用；也可以用 Excel 名冊整批更新。名冊是試菜輪值與家代提問共用的。",
  lnk: "每位家代一個專屬連結（QR Code），試菜填寫與向家長會提問共用。可依輪值日產生當天的 QR 圖卡、複製邀請訊息、整批重設。" };
const PANES = () => mode == "rep" ? { ros: pRos, lnk: pLnk } : { pend: pPend, add: pAdd, rec: pRec, sch: pSch, stat: pStat, day: pDay, set: pSet };
function render() {
  if (!PANES()[tab]) tab = TABS_OF()[0][0]; if (window.setLunchBadge) window.setLunchBadge(pend().length); const y = scrollY; if (window.drawHome) window.drawHome(); $("tabs").innerHTML = TABS_OF().map(([k, v]) => `<button class="${k == tab ? "on" : ""}" data-t="${k}">${v.replace(/^(\S+) /, "<i>$1</i> ")}${k == "pend" && pend().length + pendIss().length ? `<span class="badge2">${pend().length + pendIss().length}</span>` : ""}${k == "sch" && Object.keys(se.pend).length ? '<span class="badge2">未存</span>' : ""}</button>`).join("");
  $("pane").innerHTML = verWarn() + `<p class="mini tabhint">${TAB_HINT[tab] || ""}</p>` + PANES()[tab](); ({ add: bindAdd, iss: bindIss, sch: bindSch, set: bindSet, ros: bindRs }[tab] || (() => {}))(); putDrafts(); scrollTo(0, y);
}
const tabKey = () => mode == "rep" ? "dmpa_tab_rep" : "dmpa_tab";
const go = t => { tab = t; try { localStorage.setItem(tabKey(), t); } catch (e) {} render(); scrollTo(0, 0); };
$("tabs").onclick = e => { const b = e.target.closest("button"); if (b) go(b.dataset.t); };

// ---------- 紀錄卡 ----------
// 是哪位家代、哪一天：LINE 小幫手對不到名冊時在這裡選（同班、當天輪值的排前面）
const whoRow = r => {
  const cls = String(r["班級"] || ""), duty = dutyNames(r["日期"]), inCls = x => cls && String(x["班級"]).split(/[\/、,，\s]+/).includes(cls);
  const ros = [...S.roster].sort((a, b) => (inCls(b) - inCls(a)) || (duty.includes(b["姓名"]) - duty.includes(a["姓名"])) || String(a["班級"]).localeCompare(String(b["班級"])));
  const opt = x => `<option value="${E(x["姓名"])}" data-c="${E(x["班級"])}" ${x["姓名"] == r["姓名"] ? "selected" : ""}>${E(x["班級"])} ${E(x["姓名"])}${duty.includes(x["姓名"]) ? "（當天輪值）" : ""}</option>`;
  return `<div class="mini who${r["姓名"] ? "" : " need"}">${r["姓名"] ? "" : "⚠️ 還沒對到家代，請選是誰："}<label>家代 <select data-k="who" style="width:auto;display:inline-block"><option value="">（未指定）</option>${ros.map(opt).join("")}${r["姓名"] && !S.roster.some(x => x["姓名"] == r["姓名"]) ? `<option selected>${E(r["姓名"])}</option>` : ""}</select></label>
<label>班級 <input data-k="cls" value="${E(cls)}" style="width:5.5em;display:inline-block"></label><label>日期 <input type="date" data-k="date" value="${E(r["日期"])}" style="width:auto;display:inline-block"></label></div>`; };
const recCard = r => {
  const ph = H.urls(r["照片連結"]), s = r["狀態"];
  const acts = (s == "待審" ? `<button data-a="ok">✅ 核可上線</button><button class="g" data-a="no">↩ 退回</button>` : s == "已發布" ? `<button class="g" data-a="hide">🔽 下架</button>` : `<button data-a="ok">✅ 上線</button>`) + `<button class="g" data-a="save">💾 存修改</button><button class="g r" data-a="del">🗑 刪除</button>`;
  return `<div class="rv" data-id="${r.ID}"><div class="dh"><div class="badge">${md(r["日期"])}<small>週${wd(r["日期"])}</small></div>
<div><b>${nm(r["姓名"])}</b> <span class="mu">${E(r["班級"])}</span><br><span class="mini">${r["填報時間"] ? "填報 " + E(r["填報時間"]) : "無填報時間"}・${E(r["來源"] || "")}${r["審核時間"] ? "・審核 " + E(r["審核時間"]) : ""}</span></div>${chipOf(s)}</div>
${r["審核備註"] ? `<p class="mini">備註：${E(r["審核備註"])}</p>` : ""}
${ph.length ? `<div class="pks">${ph.map(u => `<div class="pk"><a href="${E(H.big(u))}" target="_blank" rel="noopener"><img src="${E(H.thumb(u))}" loading="lazy" referrerpolicy="no-referrer" alt=""></a><label><input type="checkbox" data-rm="${E(u)}"> 移除</label></div>`).join("")}</div>` : ""}
${whoRow(r)}
<textarea data-k="text">${E(r["試菜內容"])}</textarea>
<details class="more"><summary class="mini">更多：追加照片、代班、前台顯示設定</summary>
<div class="mini">追加照片：<input type="file" data-k="add" accept="image/*" multiple></div>
${(() => { const ns = dutyNames(r["日期"]).filter(n => n != r["姓名"]); return ns.length || r["代班"] ? `<div class="mini">🤝 代班：代替 <select data-k="sub" style="width:auto;display:inline-block"><option value="">（不是代班）</option>${[...new Set([...ns, ...(r["代班"] ? [r["代班"]] : [])])].map(n => `<option ${r["代班"] == n ? "selected" : ""}>${E(n)}</option>`).join("")}</select> 當天的輪值</div>` : ""; })()}
<div class="opts mini"><label><input type="checkbox" data-k="um" ${r["使用平台菜單"] != "否" ? "checked" : ""}> 前台顯示平台菜單、營養與食材</label><label><input type="checkbox" data-k="up" ${r["使用平台照片"] != "否" ? "checked" : ""}> 前台顯示平台菜色照片（與家代實拍分開標示）</label></div></details>
<div><input data-k="note" placeholder="要退回時，在這裡寫原因（家代看得到）" style="margin-top:6px"><p class="mini unsaved">✏️ 這張有修改還沒存${s == "待審" ? "：按「核可上線」會連同修改一起上線" : "，請按「存修改」"}</p>${acts}</div></div>`; };
// 還沒存的修改：存好別張卡片、換分頁、重新整理資料後，畫面重畫也不會把打到一半的字弄丟
const drafts = {};
function noteDraft(t) { const c = t.closest(".rv"); if (!c) return; const d = drafts[c.dataset.id] || (drafts[c.dataset.id] = { v: {}, rm: {}, file: null });
  if (t.dataset.rm) d.rm[t.dataset.rm] = t.checked; else if (t.dataset.k == "add") d.file = t; else if (t.dataset.k) d.v[t.dataset.k] = t.type == "checkbox" ? t.checked : t.value; else return;
  c.classList.add("dirty"); }
function putDrafts() { document.querySelectorAll("#pane .rv").forEach(c => { const d = drafts[c.dataset.id]; if (!d) return; c.classList.add("dirty");
  Object.entries(d.v).forEach(([k, v]) => { const e = c.querySelector(`[data-k=${k}]`); if (e) e.type == "checkbox" ? e.checked = v : e.value = v; });
  c.querySelectorAll("[data-rm]").forEach(e => { if (e.dataset.rm in d.rm) e.checked = d.rm[e.dataset.rm]; });
  if (d.file) { const e = c.querySelector("[data-k=add]"); if (e && e != d.file) e.replaceWith(d.file); } }); }
// 讀出卡片上的修改 → 要送出的內容；沒有改就回傳 null
async function cardEdits(card) {
  const id = card.dataset.id, q = k => card.querySelector(`[data-k=${k}]`);
  const text = q("text").value, rm = [...card.querySelectorAll("[data-rm]:checked")].map(x => x.dataset.rm), add = [];
  for (const f of q("add").files) { const p = await H.shrink(f); if (p) add.push(p.b64); else picBad++; }
  const orig = S.records.find(r => r.ID == id), up = q("up").checked, upCh = up != (orig["使用平台照片"] != "否"), um = q("um").checked, umCh = um != (orig["使用平台菜單"] != "否"), sub = q("sub") ? q("sub").value : (orig["代班"] || ""), subCh = sub != (orig["代班"] || ""), who = q("who") ? q("who").value : orig["姓名"], cls = q("cls") ? q("cls").value.trim() : orig["班級"], dt = q("date") ? q("date").value : orig["日期"],
    whoCh = who != (orig["姓名"] || "") || cls != (orig["班級"] || "") || (dt && dt != orig["日期"]),
    changed = text != orig["試菜內容"] || rm.length || add.length || upCh || umCh || subCh || whoCh;
  return { who, changed, send: Object.assign({ id, text, removePhotos: rm, addPhotos: add }, upCh ? { usePics: up } : {}, umCh ? { useMenu: um } : {}, subCh ? { sub } : {}, whoCh ? { name: who, cls, date: dt } : {}) }; }
async function recAct(b) {
  const card = b.closest(".rv"), id = card.dataset.id, a = b.dataset.a, note = card.querySelector("[data-k=note]").value, { who, changed, send } = await cardEdits(card);
  if (a == "ok" && !who && !confirm("這筆還沒指定是哪位家代，確定要上線嗎？（前台只顯示年級）")) return;
  if (a == "del" && !confirm("確定刪除這筆紀錄與照片？無法復原。")) return;
  run(async () => { if (a != "del" && (changed || a == "save")) await api("rec_update", send);
    if (a == "ok") await api("rec_status", { id, status: "已發布" }); if (a == "no") await api("rec_status", { id, status: "退回", note }); if (a == "hide") await api("rec_status", { id, status: "隱藏" });
    if (a == "del") await api("rec_delete", { id }); delete drafts[id]; await reload(); }, { ok: "✅ 已核可上線", no: "已退回", hide: "已下架", save: "已儲存", del: "已刪除" }[a], b); }

// ---------- 待審核＋總覽 ----------
function pPend() {
  const p = pend().sort((a, b) => a["日期"] < b["日期"] ? 1 : -1), today = S.schedule.filter(x => x.d == S.today), wk = H.monday(S.today);
  const missWk = stats().reduce((a, x) => a + x.sdAll.filter(d => d >= wk && d < S.today && !recFor(x.n, d)).length, 0), trk = S.issues.filter(i => i["狀態"] == "追蹤中").length;
  const pi = pendIss();
  return `<div class="st"><div><b>${p.length}</b>📝 待審試菜</div><div data-go-issue style="cursor:pointer"><b>💬</b>家代提問 →</div><div><b>${today.filter(x => stOf(x.n, S.today) != "today").length}/${today.length}</b>📅 今日已填</div><div><b>${missWk}</b>❌ 本週缺填</div></div>
${today.length ? `<section class="f"><h2>今日輪值（${md(S.today)}）</h2><div class="cxs">${today.map(x => cx(x.n, S.today, ` <span class="mini">${E(x.c)}</span>`)).join("")}</div><button class="g" data-act="todayqr">📱 今日試菜代表 QR Code</button><button class="g" data-act="remind">📋 複製未填提醒（近 3 個輪值日）</button></section>` : `<section class="f"><h2>今日輪值</h2><p class="mini">今天沒有排班。</p><button class="g" data-act="remind">📋 複製未填提醒（近 3 個輪值日）</button></section>`}
${pi.length ? `<section class="f"><h2>📣 家代提報的議題（${pi.length}）</h2><p class="mini">確認內容沒有姓名、班級等個資後處理；處理完會移到「💬 家代提問」。提報人只有幹部看得到。</p></section><div class="rvs">${pi.map(piCard).join("")}</div>` : ""}
<section class="f"><h2>📝 待審試菜紀錄（${p.length}）</h2>${p.length ? `<button data-act="all">✅ 全部核可上線（${p.length}）</button><span class="mini">逐筆檢查文字與照片後，也可一次上線</span>` : '<div class="empty">🎉 沒有待審核的紀錄</div>'}</section><div class="rvs">${p.map(recCard).join("")}</div>`; }

function piCard(i) { const o = jso(i["原始提報"], null), ev = jso(i["佐證"], []), mains = S.issues.filter(x => !x["合併至"] && x.ID != i.ID && progOf(x) != "待查證").sort((a, b) => a["日期"] < b["日期"] ? 1 : -1);
  return `<div class="card2 pi" data-pi="${i.ID}"><div class="dh" style="flex-wrap:wrap">${progChip("待查證")}${tagChips(tagsOf(i))}<span class="mu">事件 ${md(i["日期"])}${i["建立時間"] ? `・送出 ${E(String(i["建立時間"]).slice(5, 16))}` : ""}</span></div>
<b>${E(i["標題"])}</b> <span class="mini">（${E(i["班級"])} ${E(i["提報人"])}）</span>
<div class="ht" style="margin:6px 0">${E(o ? o.text : i["摘要"]).replace(/\n/g, "<br>")}</div>
${ev.length ? `<div class="pks">${ev.map(x => `<div class="pk"><a href="${E(H.big(x.u))}" target="_blank" rel="noopener"><img src="${E(H.thumb(x.u))}" loading="lazy" referrerpolicy="no-referrer" alt=""></a></div>`).join("")}</div><p class="mini">⚠️ 照片若有人臉、名牌，請按「調整後公開」把那張設為不公開。</p>` : ""}
<div class="acts"><button data-pa="ok">✅ 核可公開</button><button class="g" data-pa="edit">✏️ 調整後公開</button><button class="g" data-pa="keep">📨 收進議題（先不公開）</button><button class="g" data-pa="drop">🚫 不處理（結案）</button><button class="g r" data-pa="del">刪除</button></div>
${mains.length ? `<div class="row" style="margin-top:6px"><div><select data-pm><option value="">或併入既有議題…</option>${mains.map(m => `<option value="${m.ID}">${md(m["日期"])} ${E(m["標題"])}</option>`).join("")}</select></div><div style="flex:none"><button class="g" data-pa="merge">🔗 併入</button></div></div>` : ""}</div>`; }
async function piAct(b) { const card = b.closest("[data-pi]"), id = card.dataset.pi, i = S.issues.find(x => x.ID == id), a = b.dataset.pa;
  if (a == "edit") { ef = efFrom(i); ef.pub = true; ef.prog = "已轉達"; go("iss"); toast("已預設「公開・已轉達」，調整後按儲存"); return setTimeout(() => $("ef-box") && $("ef-box").scrollIntoView({ behavior: "smooth" }), 50); }
  if (a == "ok") { const n = jso(i["佐證"], []).length; if (!confirm(`核可「${i["標題"]}」並公開到前台？\n\n請確認標題與描述沒有姓名、班級等個資${n ? `，${n} 張照片沒有人臉、名牌` : ""}。\n進度會改為「已轉達校方／廠商」，之後在「議題管理」更新。`)) return;
    return run(async () => { await api("issue_save", { id, public: true, prog: "已轉達" }); await reload(); }, "🌐 已核可公開，移到議題管理", b); }
  if (a == "keep") return run(async () => { await api("issue_save", { id, public: false, prog: "已轉達" }); await reload(); }, "📨 已收進議題管理（未公開）", b);
  if (a == "merge") { const into = card.querySelector("[data-pm]").value; if (!into) return toast("請先選擇要併入的議題", 1);
    return run(async () => { await api("issue_merge", { into, ids: [id] }); await reload(); }, "🔗 已併入", b); }
  if (a == "drop") { const note = prompt("這則不轉達、直接結案（不公開）。\n要給提報家代的說明（只有他看得到，可留空）：", "幹部已確認，這次先不另行轉達，謝謝您的反映。"); if (note == null) return;
    return run(async () => { await api("issue_save", { id, public: false, prog: "結案", note: note.trim() }); await reload(); }, "🚫 已結案（家代會看到處理結果）", b); }
  if (a == "del") { if (!confirm("刪除這則提報與照片？\n家代的「我提報的議題」會直接看不到這則。\n若想讓家代知道處理結果，請改用「不處理（結案）」。")) return; return run(async () => { await api("issue_delete", { id }); await reload(); }, "已刪除", b); } }

// ---------- 照片分配（LINE 批次補登、已登錄紀錄補照片共用）----------
// PH[範圍].list[目標] = [照片]；pool = 還沒分到的照片。照片先留在這台裝置，送出時才壓縮上傳
const PH = { b: { list: {}, pool: [] }, f: { list: {}, pool: [] } };
const phEntry = async f => Object.assign({ f, u: URL.createObjectURL(f), n: f.name }, await LC.fileTime(f));
async function phAddTo(sc, key, files) { const L = PH[sc].list; for (const f of files) (L[key] = L[key] || []).push(await phEntry(f)); }
async function phPool(sc, files, targets) { const es = []; for (const f of files) es.push(await phEntry(f));
  const ks = LC.assign(es, targets); es.forEach((e, i) => ks[i] ? (PH[sc].list[ks[i]] = PH[sc].list[ks[i]] || []).push(e) : PH[sc].pool.push(e));
  return { ok: ks.filter(Boolean).length, left: ks.filter(k => !k).length }; }
const phTime = p => p.d ? md(p.d) + (p.ts.length > 10 ? " " + p.ts.slice(11) : "") : "日期不明";
const phThumbs = (sc, key) => { const a = PH[sc].list[key] || []; return a.length ? `<div class="pks">${a.map((p, j) => `<div class="pk"><img src="${p.u}" alt=""><span>${E(phTime(p))}</span><button type="button" class="g" data-phx="${sc}|${E(key)}|${j}">移出</button></div>`).join("")}</div>` : ""; };
const phPoolHtml = (sc, targets) => { const a = PH[sc].pool; if (!a.length) return "";
  return `<p class="mini er">還有 ${a.length} 張沒有自動對應（照片日期和紀錄對不上，或讀不到日期），請逐張選擇要放到哪一筆：</p><div class="pks">${a.map((p, j) => `<div class="pk"><img src="${p.u}" alt=""><span>${E(phTime(p))}・${E(p.src || "")}</span><select data-phm="${sc}|${j}"><option value="">放到…</option>${targets.map(x => `<option value="${E(x.key)}">${E(x.label)}</option>`).join("")}<option value="__del">不使用</option></select></div>`).join("")}</div>`; };
const phCount = sc => Object.values(PH[sc].list).reduce((a, x) => a + x.length, 0);
async function phUpload(sc, key, id) { const a = PH[sc].list[key] || [];
  let n = 0; for (let i = 0; i < a.length; i += 4) { const b64 = []; for (const p of a.slice(i, i + 4)) { const s = await H.shrink(p.f); if (s) b64.push(s.b64); else picBad++; } if (b64.length) { const r = await api("rec_update", { id, addPhotos: b64 }); n += b64.length - (r.photoFailed || 0); } }
  delete PH[sc].list[key]; return n; }

// ---------- 補登 ----------
// 補登打到一半切去別的分頁，回來時內容還在
let aForm = null; const A_KEEP = ["a-d", "a-r", "a-sub", "a-n", "a-c", "a-m", "a-t", "a-p", "a-pub"];
const aSave = () => { if (!$("a-t")) return; if (!aForm && !$("a-t").value.trim() && !$("a-m").value.trim() && !$("a-p").files.length) return; aForm = {}; A_KEEP.forEach(k => { const e = $(k); if (e && k != "a-p") aForm[k] = e.type == "checkbox" ? e.checked : e.value; }); aForm.tpl = $("a-t").dataset.tpl || ""; };
let aPics = [], aBad = 0, aBusy = null, aMenu = null, bTxt = "", bSeq = 0;
const fp = { from: "", to: "", no: true };
const dutyNames = d => [...new Set(S.schedule.filter(x => x.d == d).map(x => x.n))];
const recOf = (n, d) => n && S.records.find(r => r["姓名"] == n && r["日期"] == d && r["狀態"] != "隱藏");
const dutyDefault = d => dutyNames(d).find(n => !recOf(n, d)) || "";
const pAdd = () => (fp.from || (fp.from = H.addDays(S.today, -30), fp.to = S.today), "") + fold("add1", "✏️ 補登單筆紀錄", `
<div class="row"><div><label>日期</label><input type="date" id="a-d" value="${S.today}"></div><div><label>家代 <span class="mini">（預設帶入當天排班、還沒填的家代）</span></label><select id="a-r">${repOpts(dutyDefault(S.today), S.today)}</select></div></div>
<div id="a-duty" class="duty"></div>
<div class="row"><div><label>🤝 代替誰（代班）<span class="mini">（原本輪值的家代臨時不能來、由上面這位代為試菜時選；原輪值的人就不算缺填）</span></label><select id="a-sub"></select></div></div>
<div class="row" id="a-o" style="display:none"><div><label>姓名</label><input id="a-n"></div><div><label>班級</label><input id="a-c" placeholder="例如 206"></div></div>
<div id="a-menu"></div><label>手動菜色（選填；沒有平台菜單或不帶入時，前台顯示這裡）</label><input id="a-m" placeholder="例如：糙米飯、三杯雞、炒青菜、味噌湯"><label>試菜心得</label><button type="button" class="g" id="a-tpl">✏️ 插入填寫範本</button><span class="mini" id="a-tplh"></span><textarea id="a-t"></textarea>
<label>照片</label><input type="file" id="a-p" accept="image/*" multiple><div class="th" id="a-th"></div>
<label style="font-weight:400"><input type="checkbox" id="a-pub" checked> 直接上線（取消勾選則放入待審）</label><button id="a-go">送出補登</button>`)
+ fold("add3", "💬 LINE 對話批次補登（文字＋照片）", `<p class="mini">複製貼上 LINE 訊息，或上傳 LINE「傳送聊天紀錄」匯出的 .txt（整包對話也可以：會依日期分開，只挑出試菜心得）。系統依<b>班級 → LINE 名稱 → 當天排班</b>自動對應家代。已經登錄過的紀錄會改成「只補照片」或「更新文字」，不會重複新增。</p>
<textarea id="b-t" placeholder="貼上 LINE 對話…">${E(bTxt)}</textarea><div class="mini">或選匯出檔：<input type="file" id="b-f" accept=".txt,text/plain"></div>
<div class="row"><div><label>只取這段日期（選填）</label><input type="date" id="b-from"></div><div><label>到</label><input type="date" id="b-to"></div><div><label>沒有日期的文字算哪天</label><input type="date" id="b-d" value="${S.today}"></div></div>
<button class="g" id="b-parse">解析</button><div id="b-out"></div>`)
+ fold("add4", "📷 批次補照片（文字已登錄，只差照片）", `<p class="mini">一次選很多張照片（LINE 相簿下載、手機相簿都可），系統依照片日期（拍攝時間 → 檔名 → 檔案時間）自動分到當天的紀錄；同一天有多筆時可再調整。確認後一次上傳。</p>
<div class="row r2"><div><label>紀錄日期（從）</label><input type="date" id="f-from" value="${fp.from}"></div><div><label>到</label><input type="date" id="f-to" value="${fp.to}"></div></div>
<label style="font-weight:400"><input type="checkbox" id="f-no" ${fp.no ? "checked" : ""}> 只列出還沒有照片的紀錄</label><div id="f-out"></div>`)
+ fold("add2", "📋 匯入已完成名單（內容暫填「試菜完成」）", `<p class="mini">貼上「日期＋姓名」清單（每行一筆，一行可有多位姓名；也可寫「日期＋班級」，系統依班表找人），或選擇 Excel／CSV 檔案。之後可用上方「批次補照片」「LINE 對話批次補登」補上內容與照片。</p>
<textarea id="d-t" placeholder="11/9 王小明 李美麗&#10;2026/11/10 陳大同&#10;11/12 206"></textarea><div class="mini">或選檔案：<input type="file" id="d-f" accept=".xlsx,.xls,.csv"></div>
<button class="g" id="d-parse">解析</button><div id="d-out"></div>`);
// 讀取 LINE 匯出檔（UTF-8，部分舊版 Windows 匯出是 UTF-16）
const readTxt = async f => { const b = new Uint8Array(await f.arrayBuffer()); if (b[0] == 0xFF && b[1] == 0xFE) return new TextDecoder("utf-16le").decode(b); if (b[0] == 0xFE && b[1] == 0xFF) return new TextDecoder("utf-16be").decode(b); return new TextDecoder("utf-8").decode(b); };
// 某日平台菜單：先看已存的 → 沒有就由這台裝置的瀏覽器向平台查（較快）→ 再不行請伺服器查
async function getMenu(date, force, withIng = true) { let r = null;
  try { r = await api("menu_get", { date, fetch: false }, 20000); } catch (e) {}
  if (r && r.plat && r.plat.length && !force) { r.date = date; return r; }
  const c = await H.moeFetch(date, withIng);
  if (c.dishes.length) { await api("menu_set", { date, platform: { dishes: c.dishes.map(d => ({ n: d.n, t: d.t, u: d.u })), nut: c.nut, ing: withIng ? c.ing : undefined } }); r = await api("menu_get", { date, fetch: false }); r.via = 1; }
  else { let sv; try { sv = await api("menu_get", { date, force: true, ing: withIng }, 40000); } catch (e) { sv = { failed: true, log: ["伺服器：" + e.message] }; }
    if (sv && sv.plat && sv.plat.length && !sv.failed) r = sv; else r = Object.assign(r || { dishes: "", source: "" }, { failed: true, log: (sv && sv.log) || [], clog: c.log, raw: (sv && sv.raw) || "" }); }
  r.plat = r.plat || []; r.pics = r.pics || []; r.date = date; return r; }
// 有試菜紀錄、卻還沒有平台菜單的日子（例如 LINE 進來的），打開後台時在背景自動補；查不到的 30 分鐘內不重試。不重畫畫面，才不會打斷正在輸入的人
let amBusy = false;
async function autoMenu() { if (amBusy) return; amBusy = true;
  try { const have = new Set(S.menu.filter(m => m["平台菜色"] && m["平台菜色"] != "[]").map(m => m["日期"])), from = H.addDays(S.today, -45), key = d => "dmMenu" + d, done = [];
    const need = [...new Set(S.records.filter(r => ["待審", "已發布", "僅記錄"].includes(r["狀態"])).map(r => r["日期"]))].filter(d => d >= from && d <= S.today && !have.has(d) && Date.now() - (+sessionStorage.getItem(key(d)) || 0) > 18e5).sort().reverse().slice(0, 6);
    for (const d of need) { sessionStorage.setItem(key(d), Date.now()); try { if ((await getMenu(d)).plat.length) done.push(d); } catch (e) {} }
    if (done.length) { S.menu = (await api("state")).menu; if (tab == "set" && mode == "lunch") render(); toast(`🍱 已自動帶入 ${done.map(md).join("、")} 的教育部菜單`); } }
  catch (e) {} finally { amBusy = false; } }
async function syncMenus(dates, force) { let ok = 0, fail = 0; for (let i = 0; i < dates.length; i++) { toast(`同步教育局菜單 ${i + 1}/${dates.length}…`); try { const r = await getMenu(dates[i], force); r.plat.length ? ok++ : fail++; } catch (e) { fail++; } } return { ok, fail }; }
function bindAdd() {
  const ta = $("a-t"), useM = () => !!$("a-um") && $("a-um").checked && aMenu && aMenu.plat.length;
  const tplH = () => { $("a-tplh").textContent = useM() ? "（依當日平台菜單）" : $("a-m").value.trim() ? "（依手動菜色）" : "（一般範本）"; };
  const tplNow = () => H.dishTpl(useM() ? aMenu.plat : $("a-m").value);
  const fillMenu = async () => { const d = $("a-d").value, box = $("a-menu"); if (!d) return; box.innerHTML = '<p class="mini">正在查詢教育部平台菜單…</p>';
    try { aMenu = await getMenu(d); } catch (e) { aMenu = null; }
    if (!$("a-d") || $("a-d").value != d) return;
    $("a-menu").innerHTML = aMenu && aMenu.plat.length ? `<div class="mbox"><b>📋 教育部平台菜單</b>${aMenu.via ? '<span class="src">剛由這台裝置取得</span>' : ""}${H.platMenu(aMenu.plat)}${H.nutHtml(aMenu.nut)}${H.ingHtml(aMenu.ing)}${H.vegHtml(aMenu.plat, aMenu.ing)}
${aMenu.pics.length ? `<details class="pv"><summary class="mini">看平台菜色照片（${aMenu.pics.length} 張）</summary>${H.moeGal(aMenu.pics, false)}</details>` : ""}
<div class="opts"><label><input type="checkbox" id="a-um" checked> 帶入平台菜單（前台顯示菜單、營養與食材）</label>${aMenu.pics.length ? '<label><input type="checkbox" id="a-up" checked> 帶入平台菜色照片（與家代實拍分開標示）</label>' : ""}</div></div>`
      : `<p class="mini">（查不到 ${md(d)} 的平台菜單，可在下方手動填寫菜色）<button type="button" class="g" id="a-re">重試</button></p>`;
    tplH(); if ($("a-re")) $("a-re").onclick = fillMenu;
    if ($("a-um")) $("a-um").onchange = () => { tplH(); if (H.isTpl(ta) && ta.value.trim()) H.putTpl(ta, tplNow()); }; };
  // 當天輪值：列出來、可點選；預設選「還沒填」的第一位
  const duty = () => { const d = $("a-d").value, ns = dutyNames(d), sel = $("a-r").value, ex = recOf(sel, d);
    $("a-duty").innerHTML = (ns.length ? `<span class="mini">📅 ${md(d)} 輪值：</span>${ns.map(n => `<button type="button" class="pick cx ${stOf(n, d)} ${n == sel ? "sel" : ""}" data-pick="${E(n)}">${EMO[stOf(n, d)]} ${E((repOf(n) || {})["班級"] || "")} ${E(n)}${subBy(n, d) ? `（${E(subBy(n, d))} 代班）` : ""}</button>`).join("")}` : `<span class="mini">📅 ${d ? md(d) : ""} 沒有排班，可從清單選其他家代</span>`)
      + (ex ? `<p class="mini er">⚠️ ${E(sel)} 這天已有紀錄（${E(ex["狀態"])}），送出會略過；要補照片或改文字請到「試菜紀錄」或下方「批次補照片」。</p>` : ""); };
  $("a-duty").onclick = e => { const b = e.target.closest("[data-pick]"); if (!b) return; $("a-r").value = b.dataset.pick; $("a-r").dispatchEvent(new Event("change")); };
  $("a-d").onchange = () => { $("a-m").value = ""; $("a-r").innerHTML = repOpts(dutyDefault($("a-d").value), $("a-d").value); $("a-r").dispatchEvent(new Event("change")); fillMenu(); }; fillMenu();
  $("a-m").oninput = tplH;
  const subOpts = () => { const d = $("a-d").value, me = $("a-r").value, ns = dutyNames(d).filter(n => n != me && !recFor(n, d)), on = dutyNames(d).includes(me);
    $("a-sub").innerHTML = `<option value="">（不是代班）</option>` + ns.map(n => `<option value="${E(n)}" ${!on && me && ns.length ? (n == ns[0] ? "selected" : "") : ""}>${E((repOf(n) || {})["班級"] || "")} ${E(n)}</option>`).join(""); };
  $("a-r").onchange = () => { $("a-o").style.display = $("a-r").value ? "none" : ""; duty(); subOpts(); }; $("a-r").dispatchEvent(new Event("change"));
  if (aForm) { const f = aForm; $("a-d").value = f["a-d"]; $("a-r").innerHTML = repOpts(f["a-r"], f["a-d"]); $("a-r").value = f["a-r"]; $("a-r").onchange(); A_KEEP.forEach(k => { const e = $(k); if (k in f && e && k != "a-d" && k != "a-r") e.type == "checkbox" ? e.checked = f[k] : e.value = f[k]; }); ta.dataset.tpl = f.tpl; if (f["a-d"] != S.today) fillMenu();
    $("a-th").innerHTML = aPics.map(p => `<img src="${p.u}" alt="">`).join(""); } else { aPics = []; aBad = 0; }
  $("a-tpl").onclick = () => { H.putTpl(ta, tplNow()); aSave(); };
  $("a-p").onchange = e => { const fs = [...e.target.files]; aPics = []; $("a-th").innerHTML = '<span class="mini">照片處理中…</span>';
    aBusy = (async () => { let bad = 0; for (const f of fs) { const p = await H.shrink(f); if (p) aPics.push(p); else bad++; } aBad = bad;
      const th = $("a-th"); if (th) th.innerHTML = aPics.map(p => `<img src="${p.u}" alt="">`).join("") + (bad ? `<p class="mini er">${H.badPics(bad)}</p>` : ""); aBusy = null; })(); };
  $("a-go").onclick = async () => { if (aBusy) { toast("照片處理中，請稍等…"); await aBusy; } const rp = S.roster.find(r => r["姓名"] == $("a-r").value), t = $("a-t").value.trim(); if (!t && !aPics.length) return toast(aBad ? H.badPics(aBad) : "請填寫心得或選照片", 1);
    const mv = $("a-m").value.trim(), dv = $("a-d").value;
    run(async () => { if (H.isTpl(ta) && ta.value.trim() && !aPics.length && !confirm("範本還沒填寫內容，確定要送出嗎？")) return null;
      const r = await api("rec_add", { items: [{ date: dv, name: rp ? rp["姓名"] : $("a-n").value.trim(), cls: rp ? rp["班級"] : $("a-c").value.trim(), text: t, photos: aPics.map(p => p.b64), status: $("a-pub").checked ? "已發布" : "待審", sub: $("a-sub").value, usePics: $("a-up") ? $("a-up").checked : undefined, useMenu: $("a-um") ? $("a-um").checked : undefined }] });
      if (mv && (!aMenu || mv != aMenu.dishes)) await api("menu_set", { date: dv, dishes: mv, source: "幹部" }); picBad += aBad; ta.dataset.tpl = ""; aForm = null; aPics = []; aBad = 0; await reload(); return r; }, r => !r ? "" : r.skipped.length ? "這位家代這天已有紀錄，已略過" : "✅ 已補登", $("a-go")); };
  // 已完成名單
  $("d-f").onchange = e => run(async () => { const f = e.target.files[0]; if (!f) return; await xlsxLib(); const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
    $("d-t").value = wb.SheetNames.flatMap(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true }).map(r => r.map(c => { const i = toIso(c); return typeof c == "number" && i ? i : c; }).filter(c => c !== "" && c != null).join(" "))).filter(Boolean).join("\n"); });
  $("d-parse").onclick = () => { dn = parseDone($("d-t").value, S.roster, S.schedule, S.today); drawDone(); };
  // LINE 批次
  $("b-t").oninput = e => bTxt = e.target.value;
  $("b-f").onchange = e => run(async () => { const f = e.target.files[0]; if (!f) return; bTxt = $("b-t").value = await readTxt(f); $("b-parse").click(); });
  $("b-parse").onclick = () => { const msgs = LC.parse($("b-t").value, $("b-d").value), lo = $("b-from").value, hi = $("b-to").value;
    const use = msgs.filter(m => (!lo || m.d >= lo) && (!hi || m.d <= hi));
    batch = LC.trials(use, { roster: reps().map(r => ({ n: r["姓名"], c: r["班級"] })), schedule: S.schedule, fallbackDate: $("b-d").value }).map(x => Object.assign(x, { k: "b" + (++bSeq) }));
    batch.forEach(bAuto); PH.b = { list: {}, pool: [] }; drawBatch(); };
  if (batch.length) drawBatch();
  // 批次補照片
  $("f-from").onchange = e => { fp.from = e.target.value; drawFill(); }; $("f-to").onchange = e => { fp.to = e.target.value; drawFill(); }; $("f-no").onchange = e => { fp.no = e.target.checked; drawFill(); };
  drawFill(); }
function drawDone() { const o = $("d-out"); if (!dn.length) { o.innerHTML = '<p class="mu">沒有解析到內容</p>'; return; }
  const ok = dn.filter(x => x.d && x.name).length;
  o.innerHTML = `<p class="mini">共 ${dn.length} 筆，可匯入 ${ok} 筆；${dn.length - ok} 筆需要補日期或選擇家代（或刪除）</p>` + dn.map((x, i) => `<div class="card2 ${x.d && x.name ? "" : "bad"}" data-i="${i}"><div class="row"><div><input type="date" data-d="d" value="${x.d}"></div><div><select data-d="name">${repOpts(x.name, x.d)}</select></div><button class="g r" data-dx="${i}">刪除</button></div>${x.d && x.name ? "" : `<p class="mini er">⚠️ ${E(x.raw)}</p>`}</div>`).join("") +
    `<div class="row"><div><label>內容</label><input id="d-text" value="試菜完成"></div><div><label>狀態</label><select id="d-st"><option value="僅記錄">僅記錄（不公開，只計入統計）</option><option value="已發布">已上線（前台顯示內容）</option><option value="待審">待審</option></select></div></div>
<label style="font-weight:400"><input type="checkbox" id="d-sync" checked> 匯入後同步這些日期的教育局菜單</label><button data-act="dgo">✅ 匯入 ${ok} 筆</button>`; }
// LINE 批次：依「這天這位是否已有紀錄」決定預設動作（使用者手動選過就不改）
const PLACE = /^(試菜完成|已試菜|完成|)$/;
// 代班：試菜的人不是這天的輪值，而當天只剩一位輪值沒有紀錄 → 預設是代替他
const subCands = x => { const used = new Set(batch.filter(y => y !== x && y.d == x.d && y.act != "skip").flatMap(y => [y.name, y.sub])); return dutyNames(x.d).filter(n => n != x.name && !recFor(n, x.d) && !used.has(n)); };
function bSub(x) { if (x.subSet) return; const c = subCands(x); x.sub = x.name && x.d && !dutyNames(x.d).includes(x.name) && c.length == 1 ? c[0] : ""; }
function bAuto(x) { const ex = recOf(x.name, x.d); x.ex = ex ? ex.ID : ""; bSub(x);
  if (x.actSet && (ex ? ["text", "photo", "skip"] : ["new", "skip"]).includes(x.act)) return;
  x.act = ex ? (PLACE.test(String(ex["試菜內容"]).trim()) ? "text" : "photo") : "new"; }
const bTargets = () => batch.filter(x => x.act != "skip").map(x => ({ key: x.k, d: x.d, t: x.t, pics: x.pics, label: `${md(x.d)} ${x.name || (x.c ? x.c + "班" : "未指定")}` }));
function drawBatch() { const o = $("b-out"); if (!o) return; if (!batch.length) { o.innerHTML = '<p class="mu">沒有解析到試菜內容（試菜心得通常含「試菜／試吃」或多行「菜名：評語」）</p>'; return; }
  const c = { new: 0, text: 0, photo: 0, skip: 0 }; batch.forEach(x => c[x.act]++);
  const ds = [...new Set(batch.map(x => x.d))], np = phCount("b"), lp = batch.reduce((a, x) => a + x.pics.reduce((s, p) => s + p.n, 0), 0);
  const AC = ex => ex ? [["text", "🔄 更新文字＋補照片"], ["photo", "📷 只補照片"], ["skip", "略過"]] : [["new", "➕ 新增"], ["skip", "略過"]];
  o.innerHTML = `<p class="msg ok">解析到 ${batch.length} 筆（${ds.length} 天）：新增 ${c.new}、更新文字 ${c.text}、只補照片 ${c.photo}、略過 ${c.skip}${lp ? `；LINE 上共有約 ${lp} 張照片` : ""}</p>
<div class="pool"><b>📷 一次選全部照片</b> <input type="file" id="b-pool" accept="image/*" multiple><p class="mini">依照片日期自動分到同一天的紀錄；同一天多筆時，分給時間最接近的訊息。也可以在每一筆個別選照片。</p>${phPoolHtml("b", bTargets())}</div>
${batch.map((x, i) => { const ex = x.ex && S.records.find(r => r.ID == x.ex), pics = x.pics.reduce((s, p) => s + p.n, 0);
  return `<div class="card2 ${x.name || x.act == "skip" ? "" : "bad"} ${x.act == "skip" ? "skip" : ""}" data-i="${i}"><div class="row"><div><input type="date" data-b="d" value="${x.d}"></div><div><select data-b="name">${repOpts(x.name, x.d)}</select></div><div style="max-width:90px"><input data-b="c" value="${E(x.c)}" placeholder="班級"></div><div><select data-b="act">${AC(ex).map(([k, v]) => `<option value="${k}" ${x.act == k ? "selected" : ""}>${v}</option>`).join("")}</select></div><button class="g r" data-bx="${i}">刪除</button></div>
<p class="mini">${x.name ? `對應方式：${E(x.how || "手動")}` : '<span class="er">⚠️ 找不到對應家代（可手動選擇，或留空以未指定姓名上線）</span>'}${x.who ? `・LINE：${E(x.who)}${x.t ? " " + x.t : ""}` : ""}${pics ? `・LINE 上有 📷 ${pics} 張（${x.pics.map(p => p.t).filter(Boolean).join("、")}）` : ""}${ex ? `・<b>已有紀錄</b>（${E(ex["狀態"])}，📷${H.urls(ex["照片連結"]).length}）` : ""}</p>
${x.act == "new" && (x.sub || subCands(x).length) ? `<div class="mini">🤝 代替 <select data-b="sub" style="width:auto;display:inline-block"><option value="">（不是代班）</option>${[...new Set([...subCands(x), ...(x.sub ? [x.sub] : [])])].map(n => `<option ${x.sub == n ? "selected" : ""}>${E(n)}</option>`).join("")}</select> 的輪值${x.sub && !x.subSet ? "（自動判斷，請確認）" : ""}</div>` : ""}
${x.act == "photo" || x.act == "skip" ? `<p class="mini one">${E(x.text.split("\n")[0])}…</p>` : `<textarea data-b="text">${E(x.text)}</textarea>`}
${x.act == "skip" ? "" : `<div class="mini">這筆的照片：<input type="file" data-bp="${x.k}" accept="image/*" multiple></div>${phThumbs("b", x.k)}`}</div>`; }).join("")}
<div class="row"><div><label>新增的紀錄狀態</label><select id="b-st"><option value="已發布">直接上線</option><option value="待審">放入待審</option><option value="僅記錄">僅記錄（不公開）</option></select></div></div>
<label style="font-weight:400"><input type="checkbox" id="b-sync" checked> 送出後同步這些日期的教育局菜單</label>
<button data-act="bgo">✅ 送出（新增 ${c.new}、更新 ${c.text}、補照片 ${c.photo}；照片共 ${np} 張）</button>`; }
async function bGo(btn) { const st = $("b-st").value, sync = $("b-sync").checked, act = batch.filter(x => x.act != "skip");
  if (!act.length) return toast("沒有要送出的資料", 1);
  const noPh = act.filter(x => x.act == "photo" && !(PH.b.list[x.k] || []).length).length;
  if (!confirm(`確定送出 ${act.length} 筆、照片 ${phCount("b")} 張？${noPh ? `\n（有 ${noPh} 筆設為「只補照片」但沒有選照片，會略過）` : ""}`)) return;
  const res = { made: 0, upd: 0, ph: 0, skipped: [] }, days = [...new Set(act.filter(x => x.act == "new").map(x => x.d))];
  await run(async () => { const news = act.filter(x => x.act == "new");
    if (news.length) { toast("新增紀錄中…"); const r = await api("rec_add", { items: news.map(x => ({ date: x.d, name: x.name, cls: (repOf(x.name) || {})["班級"] || x.c, text: x.text, status: st, source: "LINE匯入", sub: x.sub || "" })) });
      res.made = r.count; res.skipped = r.skipped || []; news.forEach((x, i) => { const id = r.ids && r.ids[i]; x.act = id ? "photo" : "skip"; x.ex = id || x.ex; x.actSet = 1; }); }
    for (const x of act.filter(x => x.act == "text")) { await api("rec_update", { id: x.ex, text: x.text }); res.upd++; x.act = "photo"; x.actSet = 1; }
    const up = act.filter(x => x.act == "photo" && x.ex && (PH.b.list[x.k] || []).length);
    for (let i = 0; i < up.length; i++) { toast(`上傳照片：第 ${i + 1}/${up.length} 筆…`); res.ph += await phUpload("b", up[i].k, up[i].ex); }
    if (sync && days.length) await syncMenus(days, false);
    batch = []; bTxt = ""; PH.b = { list: {}, pool: [] }; await reload(); }, () => `✅ 新增 ${res.made} 筆、更新文字 ${res.upd} 筆、上傳照片 ${res.ph} 張${res.skipped.length ? `；略過重複 ${res.skipped.length} 筆` : ""}`, btn);
  if (batch.length) { try { await reload(); } catch (e) {} batch.forEach(bAuto); drawBatch(); } }   // 中途失敗：已完成的部分會標成「只補照片／略過」，再按一次只會做剩下的
// 已登錄紀錄補照片
const fTargets = () => { const has = new Set(Object.keys(PH.f.list).filter(k => PH.f.list[k].length));
  return S.records.filter(r => r["狀態"] != "隱藏" && (has.has(r.ID) || ((!fp.from || r["日期"] >= fp.from) && (!fp.to || r["日期"] <= fp.to) && (!fp.no || !H.urls(r["照片連結"]).length))))
    .sort((a, b) => a["日期"] < b["日期"] ? 1 : a["日期"] > b["日期"] ? -1 : cmpCls(a["班級"], b["班級"])); };
function drawFill() { const o = $("f-out"); if (!o) return; const rs = fTargets(), tg = rs.map(r => ({ key: r.ID, d: r["日期"], label: `${md(r["日期"])} ${r["姓名"] || r["班級"] || "未指定"}` })), n = phCount("f");
  o.innerHTML = `<div class="pool"><b>📷 一次選全部照片</b> <input type="file" id="f-pool" accept="image/*" multiple><p class="mini">列表共 ${rs.length} 筆紀錄。照片會分到同一天的紀錄（同一天多筆時先給第一筆，可用「移出」再改放）。</p>${phPoolHtml("f", tg)}</div>
${rs.slice(0, 80).map(r => `<div class="card2"><div><b>${md(r["日期"])}</b><span class="mu">（${wd(r["日期"])}）</span> ${nm(r["姓名"])} <span class="mu">${E(r["班級"])}</span> ${chipOf(r["狀態"])} <span class="mini">現有 📷${H.urls(r["照片連結"]).length}</span></div><p class="mini one">${E(String(r["試菜內容"]).split("\n")[0]).slice(0, 50)}</p><div class="mini">選照片：<input type="file" data-fp="${r.ID}" accept="image/*" multiple></div>${phThumbs("f", r.ID)}</div>`).join("") || '<div class="empty">這段期間沒有符合的紀錄</div>'}
${rs.length > 80 ? '<p class="mini">只顯示前 80 筆，請縮小日期範圍。</p>' : ""}<button data-act="fgo" ${n ? "" : "disabled"}>⬆️ 上傳 ${n} 張照片</button>`; }
async function fGo(btn) { const ks = Object.keys(PH.f.list).filter(k => PH.f.list[k].length); if (!ks.length) return;
  let n = 0; await run(async () => { for (let i = 0; i < ks.length; i++) { toast(`上傳照片：第 ${i + 1}/${ks.length} 筆…`); n += await phUpload("f", ks[i], ks[i]); } PH.f.pool = []; await reload(); }, () => `✅ 已上傳 ${n} 張照片到 ${ks.length} 筆紀錄`, btn);
  drawFill(); }

// ---------- 議題（v3.6：分類、內部進度、公開開關、時間軸、Q&A、佐證、合併、家代提報、LINE 候選清單）----------
const PROG = [["待查證", "📝 草稿／待查證"], ["已轉達", "📨 已轉達校方／廠商"], ["已回覆", "💬 已取得回覆"], ["持續追蹤", "⏳ 持續追蹤"], ["結案", "🏁 結案"]], PL = Object.fromEntries(PROG);
const progOf = r => PL[r["進度"]] ? r["進度"] : r["狀態"] == "追蹤中" ? "已轉達" : r["狀態"] == "已結案" ? "結案" : r["狀態"] ? "已回覆" : "待查證";
const pubSt = p => p == "結案" ? "已結案" : p == "已回覆" ? "已回覆" : "追蹤中";
const jso = (v, d) => { try { return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const tagsOf = r => String(r["分類"] || "").split(",").filter(Boolean);
const kidsOf = id => S.issues.filter(x => x["合併至"] == id);
const isLive = r => r["公開"] != "否" && !r["合併至"] && progOf(r) != "待查證";
const progChip = p => `<span class="chip ${p == "待查證" ? "in" : p == "結案" ? "done" : p == "已回覆" ? "ok" : "wait"}">${PL[p]}</span>`;
const tagChips = ts => ts.map(c => `<span class="tag">${H.CAT_ICON[c] || "📌"} ${E(c)}</span>`).join("");
let ib = jso(localStorage.getItem("dmpa_ib2"), []), ibTxt = "", ef = null;
const saveIb = () => { try { localStorage.setItem("dmpa_ib2", JSON.stringify(ib)); } catch (e) {} };
const isf = { q: "", p: "", cat: "", pub: "", src: "", merged: false }, selIss = new Set();
const ibo = { trial: true, day: false };
const EF_NEW = () => ({ id: "", date: S.today, title: "", summary: "", reply: "", prog: "已轉達", pub: false, tags: [], pin: false, major: false, tl: [], qa: [], ev: [], add: [], cap: "", ok: false });
const efFrom = r => ({ id: r.ID, date: r["日期"], title: r["標題"], summary: r["摘要"], reply: r["回覆"], prog: progOf(r), pub: r["公開"] != "否", tags: tagsOf(r), pin: r["置頂"] == "是", major: r["重大"] == "是",
  tl: jso(r["時間軸"], []), qa: jso(r["問答"], []), ev: [...String(r["照片連結"] || "").split(",").filter(Boolean).map(u => ({ raw: u, u: H.photo(u), c: "", old: 1 })), ...jso(r["佐證"], []).map(x => ({ raw: x.u, u: H.photo(x.u), c: x.c || "", h: !!x.h, f: x.f || "" }))],
  add: [], cap: "", ok: false, note: r["處理說明"] || "", src: r["來源"] || "", who: r["提報人"] || "", cls: r["班級"] || "", up: r["更新時間"] || "" });
const issList = () => { const q = isf.q.trim();
  return S.issues.filter(i => (isf.merged || !i["合併至"]) && (isf.p || !(i["來源"] == "家代提報" && progOf(i) == "待查證")) && (!isf.p || progOf(i) == isf.p) && (!isf.cat || tagsOf(i).includes(isf.cat)) && (!isf.pub || (isf.pub == "on") == isLive(i)) && (!isf.src || (i["來源"] || "幹部") == isf.src)
    && (!q || [i["標題"], i["摘要"], i["回覆"], i["時間軸"], i["問答"], i["提報人"], i["班級"]].join(" ").includes(q))).sort((a, b) => (a["日期"] < b["日期"] ? 1 : a["日期"] > b["日期"] ? -1 : 0)); };
const pIss = () => { const L = issList(), cnt = p => S.issues.filter(i => !i["合併至"] && progOf(i) == p).length, rep = S.issues.filter(i => !i["合併至"] && progOf(i) == "待查證" && i["來源"] == "家代提報").length;
  const mains = S.issues.filter(i => !i["合併至"]).sort((a, b) => a["日期"] < b["日期"] ? 1 : -1);
  return `<div id="issw"><div class="st"><div data-qp="待查證" style="cursor:pointer"><b>${cnt("待查證")}</b>📝 待查證${rep ? `（家代提報 ${rep}）` : ""}</div><div data-qp="已轉達" style="cursor:pointer"><b>${cnt("已轉達") + cnt("持續追蹤")}</b>📨 已轉達／追蹤</div><div data-qp="已回覆" style="cursor:pointer"><b>${cnt("已回覆")}</b>💬 已回覆</div><div data-qp="結案" style="cursor:pointer"><b>${cnt("結案")}</b>🏁 結案</div><div><b>${S.issues.filter(isLive).length}</b>🌐 前台公開中</div></div>
${fold("iss-line", `📥 LINE 對話議題萃取（候選清單${ib.length ? ` ${ib.length} 則` : ""}）`, `<p class="mini">貼上 LINE 對話或上傳匯出的 .txt。系統只挑出<b>具體的問題、建議與校方／營養師回覆</b>，略過純情緒、閒聊與附和；把同一件事的訊息分在一起，並比對既有議題。結果先放在下方<b>候選清單</b>（存在這台裝置，重新整理也不會不見），勾選確認、合併重複的之後才入庫。新增的議題一律是「草稿／待查證、不公開」。</p>
<textarea id="ib-t" placeholder="貼上 LINE 對話…">${E(ibTxt)}</textarea><div class="mini">或選匯出檔：<input type="file" id="ib-f" accept=".txt,text/plain"></div>
<div class="row"><div><label>只分析這段日期（選填）</label><input type="date" id="ib-from"></div><div><label>到</label><input type="date" id="ib-to"></div></div>
<label style="font-weight:400"><input type="checkbox" id="ib-trial" ${ibo.trial ? "checked" : ""}> 略過試菜心得</label><label style="font-weight:400"><input type="checkbox" id="ib-day" ${ibo.day ? "checked" : ""}> 同一天的討論視為同一事件（適合 12/9 這類單一事件、整天都在討論的情況）</label>
<button class="g" id="ib-parse">分析並加入候選清單</button><div id="ib-out"></div>`)}
<div id="ef-box">${ef ? efHtml() : `<button data-efa="new">➕ 新增議題</button>`}</div>
<section class="f"><h2>議題清單</h2><div class="row"><div><input id="is-q" placeholder="搜尋標題、摘要、回覆、時間軸、提報人…" value="${E(isf.q)}"></div></div>
<div class="row"><div><select data-isf="p"><option value="">全部進度</option>${PROG.map(([k, v]) => `<option value="${k}" ${isf.p == k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
<div><select data-isf="cat"><option value="">全部分類</option>${H.CATS.map(c => `<option ${isf.cat == c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
<div><select data-isf="pub"><option value="">公開／未公開</option><option value="on" ${isf.pub == "on" ? "selected" : ""}>🌐 前台顯示中</option><option value="off" ${isf.pub == "off" ? "selected" : ""}>🙈 前台沒有顯示</option></select></div>
<div><select data-isf="src"><option value="">全部來源</option>${["家代提報", "LINE匯入", "幹部"].map(s => `<option ${isf.src == s ? "selected" : ""}>${s}</option>`).join("")}</select></div></div>
${pendIss().length && !isf.p ? `<p class="mini">📥 另有 ${pendIss().length} 則家代提報還沒確認，在「待審核」處理（或上方選「草稿／待查證」查看）。</p>` : ""}<label style="font-weight:400"><input type="checkbox" data-isf="merged" ${isf.merged ? "checked" : ""}> 也顯示已合併到其他議題的子項</label><p class="mini">顯示 ${L.length} 則。勾選多則可一起合併、公開或改進度。</p>
<div class="bulk"><span>已選 <b>${selIss.size}</b> 則</span><select id="is-into"><option value="">合併到主議題…</option>${mains.map(i => `<option value="${i.ID}">${md(i["日期"])} ${E(i["標題"])}</option>`).join("")}</select><button class="g" data-isb="merge" ${selIss.size ? "" : "disabled"}>🔗 合併</button>
<button class="g" data-isb="pub" ${selIss.size ? "" : "disabled"}>🌐 公開</button><button class="g" data-isb="hide" ${selIss.size ? "" : "disabled"}>🙈 不公開</button><select id="is-prog"><option value="">改進度…</option>${PROG.map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select><button class="g" data-isb="prog" ${selIss.size ? "" : "disabled"}>套用</button>${selIss.size ? '<button class="g" data-isb="none">清除勾選</button>' : ""}</div></section>
${L.map(issCard).join("") || '<div class="empty">沒有符合的議題</div>'}</div>`; };
function issCard(i) { const p = progOf(i), ks = kidsOf(i.ID), par = i["合併至"] && S.issues.find(x => x.ID == i["合併至"]), live = isLive(i), nph = String(i["照片連結"] || "").split(",").filter(Boolean).length + jso(i["佐證"], []).length, ntl = jso(i["時間軸"], []).length;
  return `<div class="card2 ic ${live ? "" : "off"}"><div class="dh" style="flex-wrap:wrap"><input type="checkbox" data-isel="${i.ID}" ${selIss.has(i.ID) ? "checked" : ""} aria-label="勾選">${progChip(p)}${live ? '<span class="chip ok">🌐 公開中</span>' : '<span class="chip in">🙈 未公開</span>'}${i["重大"] == "是" ? '<span class="chip hot">📣 重大</span>' : ""}${i["置頂"] == "是" ? '<span class="chip wait">📌 置頂</span>' : ""}${tagChips(tagsOf(i))}<span class="mu">${md(i["日期"])}</span></div>
<b>${E(i["標題"])}</b>${i["來源"] && i["來源"] != "幹部" ? ` <span class="mini">（${E(i["來源"])}${i["提報人"] ? `：${E(i["班級"])} ${E(i["提報人"])}` : ""}）</span>` : ""}
${par ? `<p class="mini er">已合併到「${E(par["標題"])}」 <button class="g" data-iun="${i.ID}">取消合併</button></p>` : ""}
<p class="mini">${E(i["摘要"]).slice(0, 120)}</p>${i["回覆"] ? `<p class="mini">💬 ${E(i["回覆"]).slice(0, 100)}</p>` : ""}<p class="mini">🕒 時間軸 ${ntl}・📎 佐證 ${nph}${jso(i["問答"], []).length ? `・❓ Q&A ${jso(i["問答"], []).length}` : ""}${i["公開"] != "否" && p == "待查證" ? '<span class="er">・公開已開，但進度仍是「待查證」，前台不會顯示</span>' : ""}</p>
${ks.length ? `<details><summary class="mini">🔗 已併入 ${ks.length} 則提報／討論</summary>${ks.map(k => `<div class="mini">${md(k["日期"])} ${E(k["標題"])}${k["提報人"] ? `（${E(k["班級"])} ${E(k["提報人"])}）` : ""} <button class="g" data-iun="${k.ID}">取消合併</button></div>`).join("")}</details>` : ""}
<div class="acts">${p == "待查證" && !par ? `<button data-iok="${i.ID}">✅ 核可公開</button>` : ""}<button class="g" data-ie="${i.ID}">✏️ ${p == "待查證" && !par ? "調整後公開" : "編輯・時間軸・佐證"}</button><select data-ipg="${i.ID}">${PROG.map(([k, v]) => `<option value="${k}" ${p == k ? "selected" : ""}>${v}</option>`).join("")}</select><button class="g" data-ipub="${i.ID}">${i["公開"] != "否" ? "🙈 改為不公開" : "🌐 公開"}</button><button class="g r" data-id2="${i.ID}">刪除</button></div></div>`; }
// ---- 編輯器 ----
function efHtml() { const e = ef, ks = e.id ? kidsOf(e.id) : [];
  return `<section class="f" id="iss-form"><h2>${e.id ? "✏️ 編輯議題" : "➕ 新增議題"}</h2>${e.src == "家代提報" ? `<p class="mini">來源：家代提報（${E(e.cls)} ${E(e.who)}，只有後台看得到）</p>` : ""}
<div class="row"><div><label>發生／立案日期</label><input type="date" data-ef="date" value="${e.date}"></div><div style="flex:2"><label>標題</label><input data-ef="title" value="${E(e.title)}" placeholder="例如：12/9 雞肉未熟食安事件"></div></div>
<label>議題分類</label><div class="chks">${H.CATS.map(c => `<label><input type="checkbox" data-eft="${c}" ${e.tags.includes(c) ? "checked" : ""}> ${H.CAT_ICON[c]} ${c}</label>`).join("")}</div>
<label>核心問題摘要 <span class="mini">（前台卡片顯示；中性描述事實，不寫姓名、班級）</span></label><textarea data-ef="summary">${E(e.summary)}</textarea>
<label>最新回覆摘要 <span class="mini">（營養師／學校；沒有回覆就留空）</span></label><textarea data-ef="reply">${E(e.reply)}</textarea>
${e.src == "家代提報" || ks.length ? `<label>給提報家代的說明 <span class="mini">（只有提報的家代在自己的頁面看得到，不公開）</span></label><input data-ef="note" value="${E(e.note || "")}" placeholder="例如：已轉達營養師，下週菜單會調整">` : ""}
<div class="row"><div><label>處理進度（內部）</label><select data-ef="prog">${PROG.map(([k, v]) => `<option value="${k}" ${e.prog == k ? "selected" : ""}>${v}</option>`).join("")}</select><p class="mini">前台燈號：${H.chip(pubSt(e.prog))}${e.prog == "待查證" ? "（待查證時前台一律不顯示）" : ""}</p></div>
<div><label>前台</label><label class="sw"><input type="checkbox" data-ef="pub" ${e.pub ? "checked" : ""}> 🌐 公開顯示</label><label class="sw"><input type="checkbox" data-ef="pin" ${e.pin ? "checked" : ""}> 📌 置頂精選</label><label class="sw"><input type="checkbox" data-ef="major" ${e.major ? "checked" : ""}> 📣 重大事件（時間軸分四階段）</label></div></div>
<button class="g" data-efa="tpl">📣 套用重大事件範本（四階段時間軸＋常見 Q&A）</button>
<h3>🕒 時間軸 <span class="mini">（依日期自動排序；內容空白的不會儲存）</span></h3>
${e.tl.map((x, i) => `<div class="tlr" data-i="${i}"><div class="row"><div style="max-width:170px"><input type="date" data-tl="d" value="${x.d || ""}"></div><div><select data-tl="k">${H.TL.map(([k, n]) => `<option value="${k}" ${x.k == k ? "selected" : ""}>${n}</option>`).join("")}</select></div><div style="flex:none"><button class="g r" data-efa="tldel" data-i="${i}">刪除</button></div></div><textarea data-tl="t" placeholder="${E({ 通報: "例如：12/9 午餐後，二年級數班反映雞肉中心未熟，導師通報學務處…", 查核: "例如：當日下午營養師至廠商廚房查核，食材留樣已送驗…", 說明: "例如：校方於 12/10 發函說明…", 改善: "例如：廠商調整中心溫度量測 SOP，每批次記錄…" }[x.k] || "")}">${E(x.t)}</textarea></div>`).join("")}
<button class="g" data-efa="tladd">＋ 新增一筆時間軸</button>
<h3>❓ Q&A 彙整 <span class="mini">（整理家長最關心的問題，中性、去識別化）</span></h3>
${e.qa.map((x, i) => `<div class="tlr" data-i="${i}"><div class="row"><div><input data-qa="q" value="${E(x.q)}" placeholder="問題"></div><div style="flex:none"><button class="g r" data-efa="qadel" data-i="${i}">刪除</button></div></div><textarea data-qa="a" placeholder="回答（沒有回答時，前台顯示「尚待校方回覆」）">${E(x.a)}</textarea></div>`).join("")}
<button class="g" data-efa="qaadd">＋ 新增一題</button>
<h3>📎 佐證資料（稽查照片、溫度紀錄、改善報告、公文摘要…）</h3>${e.ev.some(x => x.f) ? `<p class="mini">家代提報附的照片可以直接使用：確認沒有人臉、名牌後，視需要加圖說；不想公開的勾「不公開這張」即可，不用下載再上傳。</p>` : ""}
${e.ev.length ? `<div class="pks">${e.ev.map((x, i) => `<div class="pk" style="width:130px"><a href="${E(H.big(x.u))}" target="_blank" rel="noopener"><img src="${E(H.thumb(x.u))}" loading="lazy" referrerpolicy="no-referrer" alt=""></a>${x.f ? `<span class="chip wait" style="font-size:.75rem">📱 ${E(x.f)}提供</span>` : ""}<input data-evc="${i}" value="${E(x.c)}" placeholder="圖說（選填）"><label><input type="checkbox" data-evh="${i}" ${x.h ? "checked" : ""}> 🙈 不公開這張</label><label><input type="checkbox" data-evr="${i}" ${x.rm ? "checked" : ""}> 🗑 刪除</label></div>`).join("")}</div>` : ""}
<div class="row"><div><label>上傳新的佐證照片</label><input type="file" id="ef-p" accept="image/*" multiple></div><div><label>這批照片的圖說</label><input data-ef="cap" value="${E(e.cap)}" placeholder="例如：12/10 廚房稽查照片"></div></div>
${e.add.length ? `<div class="th">${e.add.map(p => `<img src="${p.u}" alt="">`).join("")}</div>` : ""}
<div class="privacy">⚠️ <b>上傳前請先遮蔽個資</b>：人臉、名牌、學生或教職員姓名、簽名、電話、學號、車牌、公文上的承辦人資訊。<label><input type="checkbox" data-ef="ok" ${e.ok ? "checked" : ""}> 我已確認要公開的照片（新上傳與家代提供的）沒有可辨識的個資</label></div>
${ks.length ? `<p class="mini">🔗 已併入 ${ks.length} 則：${ks.map(k => E(k["標題"])).join("、")}（內容已加入時間軸）</p>` : ""}
${e.id && (!e.pub || e.prog == "待查證") ? `<button data-efa="savepub">✅ 儲存並核可公開</button>` : ""}<button ${e.id && (!e.pub || e.prog == "待查證") ? 'class="g"' : ""} data-efa="save">💾 儲存</button><button class="g" data-efa="prev">👀 預覽前台卡片</button><button class="g" data-efa="cancel">取消</button><div id="ef-prev"></div></section>`; }
const drawEf = () => { const b = $("ef-box"); if (b) b.innerHTML = ef ? efHtml() : `<button data-efa="new">➕ 新增議題</button>`; };
const efQ = () => ({ id: ef.id, d: ef.date, t: ef.title || "（標題）", q: ef.summary, a: ef.reply, s: pubSt(ef.prog), tags: ef.tags, tl: ef.tl.filter(x => x.t.trim()).sort((a, b) => (a.d || "").localeCompare(b.d || "")), qas: ef.qa.filter(x => x.q.trim()), major: ef.major, pin: ef.pin,
  ev: [...ef.ev.filter(x => !x.rm && !x.h), ...ef.add.map(p => ({ u: p.u, c: ef.cap }))], up: S.today });
async function efSave(btn) { const e = ef; if (!e.title.trim()) return toast("請填標題", 1);
  if ((e.add.length || e.pub && e.ev.some(x => x.f && !x.h && !x.rm)) && !e.ok) return toast("請先確認照片沒有人臉、名牌等個資，並勾選確認（或把家代照片設為不公開）", 1);
  if (e.pub && e.prog == "待查證" && !confirm("進度還是「待查證」，前台不會顯示。仍要儲存嗎？")) return;
  run(async () => { const r = await api("issue_save", { id: e.id || undefined, date: e.date, title: e.title.trim(), summary: e.summary.trim(), reply: e.reply.trim(), prog: e.prog, public: e.pub, tags: e.tags, pin: e.pin, major: e.major, tl: e.tl, qa: e.qa,
      photos: e.add.map(p => p.b64), caption: e.cap.trim(), note: (e.note || "").trim(), removePhotos: e.ev.filter(x => x.rm).map(x => x.raw), captions: e.ev.filter(x => !x.rm).map(x => ({ u: x.raw, c: x.c, h: !!x.h })) });
    ef = null; await reload(); return r; }, "✅ 已儲存", btn); }
function efAct(t) { const a = t.dataset.efa, i = +t.dataset.i;
  if (a == "new") { ef = EF_NEW(); return drawEf(); }
  if (a == "cancel") { ef = null; return drawEf(); }
  if (a == "save") return efSave(t);
  if (a == "savepub") { ef.pub = true; if (ef.prog == "待查證") ef.prog = "已轉達"; return efSave(t); }
  if (a == "prev") { $("ef-prev").innerHTML = `<p class="mini">前台卡片預覽（點開看完整內容）：</p><div class="qa">${H.qaCard(efQ(), true)}</div>`; return; }
  if (a == "tladd") ef.tl.push({ d: S.today, k: ef.major ? "進度" : "進度", t: "" });
  if (a == "tldel") ef.tl.splice(i, 1);
  if (a == "qaadd") ef.qa.push({ q: "", a: "" });
  if (a == "qadel") ef.qa.splice(i, 1);
  if (a == "tpl") { ef.major = ef.pin = true; if (!ef.tags.includes("食安與衛生")) ef.tags.push("食安與衛生");
    ["通報", "查核", "說明", "改善"].forEach(k => { if (!ef.tl.some(x => x.k == k)) ef.tl.push({ d: ef.date, k, t: "" }); });
    if (!ef.qa.length) ef.qa = ["這次事件的影響範圍有多大（年級、人數）？", "廠商是否有記點或懲處？依據是什麼？", "食材留樣與檢驗結果如何？", "之後的稽核與抽驗頻率會怎麼調整？"].map(q => ({ q, a: "" }));
    toast("已套用範本：請填寫四個階段與 Q&A，空白的不會儲存"); }
  drawEf(); }
// ---- LINE 候選清單 ----
function drawIb() { const o = $("ib-out"); if (!o) return; saveIb(); if (!ib.length) { o.innerHTML = '<p class="mu">候選清單是空的</p>'; return; }
  const all = S.issues.filter(i => !i["合併至"]).sort((a, b) => a["日期"] < b["日期"] ? 1 : -1), on = ib.filter(x => x.on);
  o.innerHTML = `<p class="msg ok">候選清單 ${ib.length} 則，已勾選 ${on.length} 則（新增 ${on.filter(x => x.act == "new").length}、更新既有 ${on.filter(x => x.act != "new").length}）</p>
<div class="bulk"><button class="g" data-iba="all">全選</button><button class="g" data-iba="none">全不選</button><button class="g" data-iba="merge" ${on.length > 1 ? "" : "disabled"}>🔗 合併勾選的候選（${on.length}）</button><button class="g r" data-iba="clear">清空候選清單</button></div>`
  + ib.map((x, i) => { const up = x.act != "new" && S.issues.find(s => s.ID == x.act), ids = new Set(x.match.map(m => m.id));
    return `<div class="card2 ${x.on ? "" : "skip"}" data-i="${i}"><div class="row"><div style="flex:none"><label style="margin:0"><input type="checkbox" data-ib="on" ${x.on ? "checked" : ""}> 入庫</label></div>
<div><select data-ib="act"><option value="new" ${x.act == "new" ? "selected" : ""}>➕ 新增為草稿議題</option>${x.match.map(m => `<option value="${m.id}" ${x.act == m.id ? "selected" : ""}>🔄 加入既有：${E(m.title)}（相似 ${Math.round(m.s * 100)}%）</option>`).join("")}<optgroup label="加入其他既有議題">${all.filter(s => !ids.has(s.ID)).map(s => `<option value="${s.ID}" ${x.act == s.ID ? "selected" : ""}>${md(s["日期"])} ${E(s["標題"])}</option>`).join("")}</optgroup></select></div>
<div style="max-width:170px"><input type="date" data-ib="d" value="${x.d}"></div></div>
${up ? `<p class="mini">會加到「<b>${E(up["標題"])}</b>」的時間軸（提報→家長提報、回覆→校方說明），回覆也會接在「最新回覆摘要」後面。</p>` : `<label>標題</label><input data-ib="title" value="${E(x.title)}">`}
<div class="chks">${H.CATS.map(c => `<label><input type="checkbox" data-ibt="${c}" ${x.tags.includes(c) ? "checked" : ""}> ${H.CAT_ICON[c]} ${c}</label>`).join("")}</div>
<label>問題描述</label><textarea data-ib="summary">${E(x.summary)}</textarea><label>校方／營養師回覆</label><textarea data-ib="reply" placeholder="（沒有回覆就留空）">${E(x.reply)}</textarea>
<div class="row"><div><label>入庫後進度</label><select data-ib="prog">${up ? '<option value="keep">維持原進度</option>' : ""}${PROG.map(([k, v]) => `<option value="${k}" ${x.prog == k ? "selected" : ""}>${v}</option>`).join("")}</select></div></div>
<details><summary class="mini">原始訊息 ${x.raw.length} 則（含姓名，只供核對，不會存檔）</summary><pre>${x.raw.map(m => `${m.d ? md(m.d) : ""} ${m.t} ${E(m.who)}${m.reply ? "【回覆】" : ""}：${E(m.text)}`).join("\n")}</pre></details></div>`; }).join("")
  + `<button data-iba="go" ${on.length ? "" : "disabled"}>✅ 將勾選的 ${on.length} 則入庫（新增的為草稿、不公開）</button>`; }
function ibAct(t) { const a = t.dataset.iba;
  if (a == "all" || a == "none") ib.forEach(x => x.on = a == "all");
  if (a == "clear") { if (!confirm("清空候選清單？")) return; ib = []; }
  if (a == "merge") { const on = ib.filter(x => x.on), m = on[0]; on.slice(1).forEach(x => { m.summary = LC.merge(m.summary, x.summary); m.reply = LC.merge(m.reply, x.reply); m.raw = m.raw.concat(x.raw); m.tags = [...new Set([...m.tags, ...x.tags])]; if (x.d < m.d) m.d = x.d; });
    ib = ib.filter(x => !x.on || x === m); toast(`已合併成 1 則`); }
  if (a == "go") return ibGo(t);
  drawIb(); }
function ibGo(btn) { const news = [], acc = {};
  ib.filter(x => x.on).forEach(x => { if (x.act == "new") { if (x.title.trim()) news.push({ date: x.d, title: x.title.trim(), summary: x.summary.trim(), reply: x.reply.trim(), prog: x.prog == "keep" ? "待查證" : x.prog, public: false, tags: x.tags }); return; }
    const o = S.issues.find(i => i.ID == x.act); if (!o) return; const a = acc[o.ID] || (acc[o.ID] = { id: o.ID, tl: jso(o["時間軸"], []), reply: o["回覆"] || "", tags: tagsOf(o) });
    if (x.summary.trim()) a.tl.push({ d: x.d, k: "提報", t: x.summary.trim() }); if (x.reply.trim()) { a.tl.push({ d: x.d, k: "說明", t: x.reply.trim() }); a.reply = LC.merge(a.reply, x.reply.trim()); }
    if (x.prog && x.prog != "keep") a.prog = x.prog; a.tags = [...new Set([...a.tags, ...x.tags])]; });
  const items = [...news, ...Object.values(acc)]; if (!items.length) return toast("沒有可入庫的議題（新增的要有標題）", 1);
  if (!confirm(`新增 ${news.length} 則草稿、更新 ${Object.keys(acc).length} 則既有議題？`)) return;
  run(async () => { const r = await api("issue_batch", { items }); ib = ib.filter(x => !x.on); saveIb(); ibTxt = ""; await reload(); return r; }, r => `✅ 已新增 ${r.added} 則草稿、更新 ${r.updated} 則議題`, btn); }
// ---- 綁定（議題分頁自己的事件）----
function bindIss() { const w = $("issw");
  $("ib-t").oninput = e => ibTxt = e.target.value;
  $("ib-trial").onchange = e => ibo.trial = e.target.checked; $("ib-day").onchange = e => ibo.day = e.target.checked;
  $("ib-f").onchange = e => run(async () => { const f = e.target.files[0]; if (!f) return; ibTxt = $("ib-t").value = await readTxt(f); $("ib-parse").click(); });
  $("ib-parse").onclick = () => { const lo = $("ib-from").value, hi = $("ib-to").value, msgs = LC.parse($("ib-t").value, S.today).filter(m => (!lo || m.d >= lo) && (!hi || m.d <= hi));
    const add = LC.issues(msgs, { issues: S.issues.filter(i => !i["合併至"]), names: S.roster.map(r => r["姓名"]), skipTrial: ibo.trial, byDay: ibo.day }).map(x => Object.assign(x, { d: x.d || S.today, on: true, prog: x.act == "new" ? (x.reply ? "已回覆" : "待查證") : "keep" }));
    ib = ib.concat(add); toast(add.length ? `找到 ${add.length} 則，已加入候選清單` : "沒有找到具體的問題或回覆", !add.length); drawIb(); };
  drawIb();
  w.addEventListener("click", e => { const t = e.target;
    if (t.closest("[data-efa]")) return efAct(t.closest("[data-efa]"));
    if (t.dataset.iba) return ibAct(t);
    const qp = t.closest("[data-qp]"); if (qp) { isf.p = isf.p == qp.dataset.qp ? "" : qp.dataset.qp; return render(); }
    if (t.dataset.ie) { const r = S.issues.find(i => i.ID == t.dataset.ie); ef = efFrom(r);
      if (progOf(r) == "待查證" && !r["合併至"]) { ef.pub = true; if (ef.prog == "待查證") ef.prog = "已轉達"; toast("已預設「公開・已轉達」，調整後按「儲存」"); }
      drawEf(); return $("ef-box").scrollIntoView({ behavior: "smooth" }); }
    if (t.dataset.id2) { const i = S.issues.find(x => x.ID == t.dataset.id2), k = kidsOf(i.ID).length; if (!confirm(`確定刪除「${i["標題"]}」與它的佐證照片？${k ? `\n已併入的 ${k} 則會改為「結案、不公開」（提報的家代會看到已結案）。` : ""}`)) return;
      return run(async () => { for (const c of kidsOf(i.ID)) { await api("issue_unmerge", { id: c.ID }); await api("issue_save", { id: c.ID, public: false, prog: "結案", note: "幹部已整併處理，這則提報已結案，謝謝您的反映。" }); } await api("issue_delete", { id: i.ID }); await reload(); }, "已刪除", t); }
    if (t.dataset.ipub) { const i = S.issues.find(x => x.ID == t.dataset.ipub), on = i["公開"] == "否";
      if (on && progOf(i) == "待查證" && !confirm("進度還是「待查證」，公開後前台也不會顯示，要一起改成「已轉達」嗎？")) return;
      return run(async () => { await api("issue_save", Object.assign({ id: i.ID, public: on }, on && progOf(i) == "待查證" ? { prog: "已轉達" } : {})); await reload(); }, on ? "🌐 已公開" : "🙈 已改為不公開", t); }
    if (t.dataset.iok) { const i = S.issues.find(x => x.ID == t.dataset.iok), nph = jso(i["佐證"], []).filter(x => !x.h).length + String(i["照片連結"] || "").split(",").filter(Boolean).length;
      if (!confirm(`核可「${i["標題"]}」並公開到前台？\n\n請確認：\n・標題與描述沒有姓名、班級等個資${nph ? `\n・${nph} 張照片沒有人臉、名牌（要隱藏個別照片請改按「調整後公開」）` : ""}${progOf(i) == "待查證" ? "\n\n進度會從「待查證」改為「已轉達校方／廠商」。" : ""}`)) return;
      return run(async () => { await api("issue_save", Object.assign({ id: i.ID, public: true }, progOf(i) == "待查證" ? { prog: "已轉達" } : {})); await reload(); }, "🌐 已核可公開", t); }
    if (t.dataset.iun) return run(async () => { await api("issue_unmerge", { id: t.dataset.iun }); await reload(); }, "已取消合併：這則目前是不公開；主議題時間軸裡已加入的內容不會自動刪除", t);
    const b = t.dataset.isb; if (b) { const ids = [...selIss];
      if (b == "none") { selIss.clear(); return render(); }
      if (b == "merge") { const into = $("is-into").value; if (!into) return toast("請選擇主議題", 1); const sub = ids.filter(x => x != into); if (!sub.length) return toast("請勾選要併入的議題（不含主議題本身）", 1);
        if (!confirm(`把 ${sub.length} 則併入「${S.issues.find(x => x.ID == into)["標題"]}」？\n它們的內容會加進主議題的時間軸，本身改為不公開。`)) return;
        return run(async () => { const r = await api("issue_merge", { into, ids: sub }); selIss.clear(); await reload(); return r; }, r => `✅ 已合併 ${r.count} 則`, t); }
      const o = b == "prog" ? { prog: $("is-prog").value } : { public: b == "pub" }; if (b == "prog" && !o.prog) return toast("請選擇進度", 1);
      return run(async () => { for (const id of ids) await api("issue_save", Object.assign({ id }, o)); selIss.clear(); await reload(); }, `✅ 已更新 ${ids.length} 則`, t); } });
  w.addEventListener("input", e => { const t = e.target, c = t.closest(".card2"), i = c && c.dataset.i != null ? +c.dataset.i : null, r = t.closest(".tlr"), ri = r ? +r.dataset.i : null;
    if (t.id == "is-q") { isf.q = t.value; later(() => keep("is-q")); }
    if (t.dataset.ef && ef && t.type != "checkbox" && t.tagName != "SELECT") ef[t.dataset.ef] = t.value;
    if (t.dataset.tl && ef) ef.tl[ri][t.dataset.tl] = t.value; if (t.dataset.qa && ef) ef.qa[ri][t.dataset.qa] = t.value;
    if (t.dataset.evc != null && ef) ef.ev[+t.dataset.evc].c = t.value;
    if (t.dataset.ib && ib[i] && t.type != "checkbox" && t.tagName != "SELECT") { ib[i][t.dataset.ib] = t.value; saveIb(); } });
  w.addEventListener("change", e => { const t = e.target, c = t.closest(".card2"), i = c && c.dataset.i != null ? +c.dataset.i : null;
    if (t.dataset.isf) { isf[t.dataset.isf] = t.type == "checkbox" ? t.checked : t.value; return render(); }
    if (t.dataset.isel) { t.checked ? selIss.add(t.dataset.isel) : selIss.delete(t.dataset.isel); return render(); }
    if (t.dataset.ipg) { const p = t.value; return run(async () => { await api("issue_save", { id: t.dataset.ipg, prog: p }); await reload(); }, `進度改為「${PL[p]}」`); }
    if (ef && t.dataset.ef && (t.type == "checkbox" || t.tagName == "SELECT")) { ef[t.dataset.ef] = t.type == "checkbox" ? t.checked : t.value; if (t.dataset.ef != "ok") drawEf(); }
    if (ef && t.dataset.eft) { ef.tags = t.checked ? [...ef.tags, t.dataset.eft] : ef.tags.filter(x => x != t.dataset.eft); }
    if (ef && t.dataset.tl == "k") drawEf();
    if (ef && t.dataset.evr != null) ef.ev[+t.dataset.evr].rm = t.checked;
    if (ef && t.dataset.evh != null) ef.ev[+t.dataset.evh].h = t.checked;
    if (t.id == "ef-p" && ef) { (async () => { for (const f of t.files) { const p = await H.shrink(f); if (p) ef.add.push(p); } drawEf(); })(); }
    if (i != null && ib[i]) { if (t.dataset.ib == "on") ib[i].on = t.checked; else if (t.dataset.ibt) ib[i].tags = t.checked ? [...ib[i].tags, t.dataset.ibt] : ib[i].tags.filter(x => x != t.dataset.ibt); else if (t.dataset.ib) { ib[i][t.dataset.ib] = t.value; if (t.dataset.ib == "act") ib[i].prog = t.value == "new" ? "待查證" : "keep"; }
      saveIb(); if (t.dataset.ib == "on" || t.dataset.ib == "act") drawIb(); } }); }

// ---------- 紀錄查詢 ----------
let recShown = [];
const pRec = () => { const q = rf.q.trim(); const rs = recShown = S.records.filter(r => (!rf.s || r["狀態"] == rf.s) && (!rf.from || r["日期"] >= rf.from) && (!rf.to || r["日期"] <= rf.to) && (!q || (r["姓名"] + r["班級"] + r["試菜內容"]).includes(q))).sort((a, b) => a["日期"] < b["日期"] ? 1 : -1);
  return `<section class="f"><h2>紀錄查詢</h2><div class="row r2"><div><input id="r-q" placeholder="搜尋姓名／班級／內容" value="${E(rf.q)}"></div><div><select id="r-s"><option value="">全部狀態</option>${["待審", "已發布", "僅記錄", "退回", "隱藏"].map(s => `<option ${rf.s == s ? "selected" : ""}>${s}</option>`).join("")}</select></div></div>
<div class="row r2"><div><label>日期（從）</label><input type="date" id="r-from" value="${rf.from}"></div><div><label>日期（到）</label><input type="date" id="r-to" value="${rf.to}"></div></div>
${seg("rq", "", [["today", "今天"], ["week", "本週"], ["month", "本月"], ["clear", "不限日期"]])}
<div class="mini" style="margin-top:6px">共 ${rs.length} 筆${rs.length > rf.n ? `（顯示前 ${rf.n} 筆）` : ""}。點一筆展開，可修改文字、照片或上下架；勾選左邊方框可多筆一起處理。</div>
<div class="bulk ${selRec.size ? "" : "none"}"><span>已選 <b>${selRec.size}</b> 筆</span><button data-bulk="已發布" ${selRec.size ? "" : "disabled"}>✅ 上線</button><button class="g" data-bulk="僅記錄" ${selRec.size ? "" : "disabled"}>📝 僅記錄</button><button class="g" data-bulk="隱藏" ${selRec.size ? "" : "disabled"}>🔽 下架</button><button class="g r" data-bulk="del" ${selRec.size ? "" : "disabled"}>🗑 刪除</button><button class="g" data-act="selall">全選目前列表</button>${selRec.size ? '<button class="g" data-act="selnone">清除勾選</button>' : ""}</div></section>
${rs.slice(0, rf.n).map(r => { const n = H.urls(r["照片連結"]).length; return `<div class="rsel"><input type="checkbox" data-sel="${r.ID}" ${selRec.has(r.ID) ? "checked" : ""} aria-label="勾選"><details class="rvd" data-rid="${r.ID}" ${openRec.has(r.ID) || rs.length == 1 ? "open" : ""}><summary><b>${md(r["日期"])}</b><span class="mu">（${wd(r["日期"])}）</span> ${nm(r["姓名"])} <span class="mu">${E(r["班級"])}</span>${r["代班"] ? ` <span class="mini">🤝代 ${E(r["代班"])}</span>` : ""} ${chipOf(r["狀態"])}${n ? ` <span class="mini">📷${n}</span>` : ""}<span class="mini one">${E(String(r["試菜內容"]).split("\n")[0]).slice(0, 40)}</span></summary>${recCard(r)}</details></div>`; }).join("") || '<div class="empty">沒有符合的紀錄</div>'}${rs.length > rf.n ? '<button class="g" data-act="more">顯示更多</button>' : ""}`; };

// ---------- 家代統計 ----------
function stats() { const today = S.today, wk = H.monday(today), mon = today.slice(0, 8);
  const inP = d => sts.per == "all" || (sts.per == "week" && d >= wk && d <= H.addDays(wk, 6)) || (sts.per == "month" && d.startsWith(mon.slice(0, 7))) || (sts.per == "d30" && d >= H.addDays(today, -30) && d <= today) || (sts.per == "d7" && d >= H.addDays(today, -7) && d <= today)
    || (sts.per == "sem" && d >= semStart(today)) || (sts.per == "custom" && (!sts.from || d >= sts.from) && (!sts.to || d <= sts.to));
  return reps().map(r => { const n = r["姓名"], sdAll = S.schedule.filter(x => x.n == n).map(x => x.d).sort(), rec = S.records.filter(x => x["姓名"] == n), have = new Set(rec.map(x => x["日期"])),
      doneAll = rec.filter(x => DONE.has(x["狀態"])).map(x => x["日期"]).sort(), done = doneAll.filter(inP), sd = sdAll.filter(inP);
    const due = sd.filter(d => d <= today), ok = due.filter(d => { const x = recFor(n, d); return x && DONE.has(x["狀態"]); });   // 達成率＝排班到今天為止、有完成的比例
    const helped = rec.filter(x => x["代班"] && DONE.has(x["狀態"]) && inP(x["日期"])).length, byOther = due.filter(d => { const x = recFor(n, d); return x && x["代班"] == n; }).length;
    return { n, c: r["班級"], g: gradeOf(r["班級"]), helped, byOther, sdAll, sd, done, doneAll, due, ok, rate: due.length ? ok.length / due.length : -1, miss: sd.filter(d => d < today && !have.has(d) && !recFor(n, d)), next: sdAll.find(d => d >= today) || "", last: doneAll[doneAll.length - 1] || "" }; }); }
const SORTS = [["cls", "班級"], ["name", "姓名"], ["done", "已試菜次數"], ["last", "最近試菜日"], ["miss", "缺填次數"], ["sched", "排班次數"], ["next", "下次輪值日"], ["rate", "達成率"]];
function statRows() { const q = sts.q.trim(), today = S.today, soon = H.addDays(today, 7);
  const rows = stats().filter(x => (!sts.grade || x.g == sts.grade) && (!q || (x.n + x.c).includes(q)) && ({ all: 1, zero: !x.doneAll.length, some: x.doneAll.length > 0, miss: x.miss.length > 0, nosch: !x.sdAll.length, soon: x.next && x.next <= soon }[sts.f]));
  const key = { cls: (a, b) => cmpCls(a.c, b.c), name: (a, b) => a.n.localeCompare(b.n, "zh-Hant"), done: (a, b) => a.done.length - b.done.length, last: (a, b) => (a.last || "").localeCompare(b.last || ""), miss: (a, b) => a.miss.length - b.miss.length, sched: (a, b) => a.sd.length - b.sd.length, next: (a, b) => (a.next || "9999").localeCompare(b.next || "9999"), rate: (a, b) => a.rate - b.rate }[sts.sort];
  return rows.sort((a, b) => sts.dir * key(a, b) || cmpCls(a.c, b.c)); }
const TH = [["cls", "班級"], ["name", "姓名"], ["done", "已試菜"], ["sched", "排班"], ["rate", "達成率"], ["miss", "缺填"], ["last", "最近試菜"], ["next", "下次輪值"]];
const mdd = d => d.slice(5, 7) + "/" + d.slice(8, 10);
const pct = r => r < 0 ? "—" : `<b style="color:${r >= .9 ? "#1d6b43" : r >= .7 ? "#8a5a00" : "var(--rd)"}">${Math.round(r * 100)}%</b>`;
// 年級彙總：覆蓋率＝期間內至少試菜一次的家代比例；達成率＝排班到今天為止、有完成的比例
function gradeRows(all) { const g = {}; all.forEach(x => { const k = x.g || "?", o = g[k] || (g[k] = { k, n: 0, tried: 0, due: 0, ok: 0, done: 0, miss: 0 }); o.n++; if (x.done.length) o.tried++; o.due += x.due.length; o.ok += x.ok.length; o.done += x.done.length; o.miss += x.miss.length; });
  return Object.values(g).sort((a, b) => String(a.k).localeCompare(String(b.k))); }
function pStat() { const all = stats(), rows = statRows(), none = all.filter(x => !x.doneAll.length).length, gr = gradeRows(all), T = gr.reduce((a, x) => ({ n: a.n + x.n, tried: a.tried + x.tried, due: a.due + x.due, ok: a.ok + x.ok }), { n: 0, tried: 0, due: 0, ok: 0 });
  const PER = { all: "全部期間", week: "本週", d7: "近7天", month: "本月", d30: "近30天", sem: "本學期", custom: `${sts.from ? md(sts.from) : "…"}～${sts.to ? md(sts.to) : "…"}` }[sts.per];
  return `<section class="f"><h2>家代試菜統計</h2><div class="st"><div><b>${all.length}</b>家代</div><div><b>${T.n ? Math.round(T.tried / T.n * 100) : 0}%</b>覆蓋率（${PER}至少試菜一次 ${T.tried} 位）</div><div><b>${T.due ? Math.round(T.ok / T.due * 100) + "%" : "—"}</b>排班達成率（${T.ok}/${T.due}）</div><div><b>${none}</b>還沒試菜（全部期間）</div><div><b>${all.filter(x => x.miss.length).length}</b>有缺填</div></div>
<label>統計期間</label>${seg("sper", sts.per, [["all", "全部"], ["sem", "本學期"], ["month", "本月"], ["d30", "近30天"], ["week", "本週"], ["d7", "近7天"], ["custom", "自訂"]])}
${sts.per == "custom" ? `<div class="row"><div><label>從</label><input type="date" id="s-from" value="${sts.from || ""}"></div><div><label>到</label><input type="date" id="s-to" value="${sts.to || ""}"></div></div>` : ""}
<details class="more"><summary><b>各年級彙總（${PER}）</b></summary><div class="tb-w"><table class="tb cards"><tr><th>年級</th><th>家代數</th><th>已試菜人數</th><th>覆蓋率</th><th>試菜次數</th><th>排班到期</th><th>已完成</th><th>達成率</th><th>缺填</th></tr>${gr.map(x => `<tr><td data-l="年級">${GN[x.k] ? GN[x.k] + "年級" : "其他"}</td><td data-l="家代數">${x.n}</td><td data-l="已試菜人數">${x.tried}</td><td data-l="覆蓋率">${pct(x.n ? x.tried / x.n : -1)}</td><td data-l="試菜次數">${x.done}</td><td data-l="排班到期">${x.due}</td><td data-l="已完成">${x.ok}</td><td data-l="達成率">${pct(x.due ? x.ok / x.due : -1)}</td><td data-l="缺填">${x.miss}</td></tr>`).join("")}
<tr class="avg"><td data-l="年級"><b>全校</b></td><td data-l="家代數">${T.n}</td><td data-l="已試菜人數">${T.tried}</td><td data-l="覆蓋率">${pct(T.n ? T.tried / T.n : -1)}</td><td data-l="試菜次數">${gr.reduce((a, x) => a + x.done, 0)}</td><td data-l="排班到期">${T.due}</td><td data-l="已完成">${T.ok}</td><td data-l="達成率">${pct(T.due ? T.ok / T.due : -1)}</td><td data-l="缺填">${gr.reduce((a, x) => a + x.miss, 0)}</td></tr></table></div>
<p class="mini">覆蓋率＝這段期間至少試菜一次的家代比例；達成率＝排班日期已到（含今天）的輪值中，有完成紀錄（含補登、僅記錄）的比例。</p></details>
<h3>各家代明細</h3>
<div class="row r2"><div><input id="s-q" placeholder="搜尋姓名／班級" value="${E(sts.q)}"></div><div><select id="s-grade"><option value="">全部年級</option>${[1, 2, 3, 4, 5, 6].map(g => `<option value="${g}" ${sts.grade == g ? "selected" : ""}>${GN[g]}年級</option>`).join("")}</select></div></div>
<label>顯示</label>${seg("sf", sts.f, [["all", "全部"], ["zero", "還沒試菜"], ["some", "已試菜"], ["miss", "有缺填"], ["soon", "7天內輪值"], ["nosch", "未排班"]])}
<label>排序 <span class="mini">（也可以直接點表格的欄位標題；再點一次反向）</span></label>${seg("ssort", sts.sort, SORTS)}<button class="g" data-act="dir">${sts.dir > 0 ? "▲ 由小到大" : "▼ 由大到小"}</button>
<p class="mini">顯示 ${rows.length} / ${all.length} 位（次數依「統計期間」計算；「還沒試菜」看全部期間）。點一列可查看該家代的紀錄。</p>
<div class="tb-w"><table class="tb cards"><tr>${TH.map(([k, v]) => `<th data-sort="${k}" class="${sts.sort == k ? "on" : ""}">${v} ${sts.sort == k ? (sts.dir > 0 ? "▲" : "▼") : "↕"}</th>`).join("")}<th>已試菜日期</th></tr>${rows.map(x => `<tr class="${x.doneAll.length ? "" : "zero"}" data-go="${E(x.n)}"><td data-l="班級">${E(x.c)}</td><td data-l="姓名">${E(x.n)}${x.helped ? ` <small title="幫別人代班">🤝代班${x.helped}</small>` : ""}${x.byOther ? ` <small title="由別人代班（不算缺填）">🔁被代${x.byOther}</small>` : ""}</td><td data-l="已試菜"><b>${x.done.length}</b></td><td data-l="排班">${x.sd.length}</td><td data-l="達成率">${pct(x.rate)}${x.due.length ? ` <span class="mini">${x.ok.length}/${x.due.length}</span>` : ""}</td><td data-l="缺填">${x.miss.length ? `<span style="color:var(--rd)">${x.miss.length}（${x.miss.map(md).join("、")}）</span>` : "0"}</td><td data-l="最近試菜">${x.last ? md(x.last) : "—"}</td><td data-l="下次輪值">${x.next ? md(x.next) : "—"}</td><td data-l="已試菜日期">${x.done.map(md).join("、") || "—"}</td></tr>`).join("")}</table></div>
<button class="g" data-act="csv">⬇️ 統計表 CSV（一人一列）</button><button class="g" data-act="csv2">⬇️ 逐筆清單 CSV（依日期排序）</button><p class="mini">兩個檔案都依目前的篩選結果匯出，內含姓名，請妥善保管。</p></section>`; }
function dateRows() { const names = new Set(statRows().map(x => x.n)), SL = { ok: "已上線", wait: "待審", in: "退回", hide: "已下架", rec: "已完成（僅記錄）", miss: "缺填", today: "今日尚未填", later: "尚未輪到" }, seen = new Set(), rows = [];
  S.schedule.forEach(x => { if (names.has(x.n) && !seen.has(x.d + "|" + x.n)) { seen.add(x.d + "|" + x.n); rows.push({ d: x.d, n: x.n, c: x.c, sch: "是" }); } });
  S.records.forEach(r => { const n = r["姓名"], k = r["日期"] + "|" + n; if (!n || !names.has(n) || seen.has(k)) return; seen.add(k); rows.push({ d: r["日期"], n, c: r["班級"], sch: "否" }); });
  rows.sort((a, b) => a.d.localeCompare(b.d) || cmpCls(a.c, b.c));
  return [["日期", "星期", "班級", "姓名", "狀態", "是否排班", "來源", "填報時間", "審核時間"], ...rows.map(x => { const r = recFor(x.n, x.d) || {};
    return [x.d.replace(/-/g, "/"), wd(x.d), x.c, x.n, SL[stOf(x.n, x.d)], x.sch, r["來源"] || "", r["填報時間"] || "", r["審核時間"] || ""]; })]; }

// ---------- 每日輪值對照 ----------
function pDay() { const today = S.today, wk = H.monday(today); let from, to;
  ({ week: () => [from, to] = [wk, H.addDays(wk, 4)], prev: () => [from, to] = [H.addDays(wk, -7), H.addDays(wk, -3)], next: () => [from, to] = [H.addDays(wk, 7), H.addDays(wk, 11)], d30: () => [from, to] = [H.addDays(today, -30), H.addDays(today, 7)], all: () => [from, to] = ["0000", "9999"] }[dly.pre])();
  const dates = [...new Set([...S.schedule.map(x => x.d), ...S.records.map(x => x["日期"])])].filter(d => d >= from && d <= to).sort().reverse();
  const rows = dates.map(d => { const ns = [...new Set(S.schedule.filter(x => x.d == d).map(x => x.n))], ex = [...new Set(S.records.filter(x => x["日期"] == d && x["姓名"] && !ns.includes(x["姓名"])).map(x => x["姓名"]))], c = { ok: 0, wait: 0, miss: 0 };
    ns.forEach(n => { const s = stOf(n, d); if (s == "miss") c.miss++; else if (s == "wait") c.wait++; else if (s != "today" && s != "later") c.ok++; }); return { d, ns, ex, c }; }).filter(r => !dly.miss || r.c.miss);
  return `<section class="f"><h2>每日輪值對照</h2>${seg("pre", dly.pre, [["week", "本週"], ["prev", "上週"], ["next", "下週"], ["d30", "近30天"], ["all", "全部"]])}
<label style="font-weight:400;margin-top:8px"><input type="checkbox" id="y-miss" ${dly.miss ? "checked" : ""}> 只看有缺填的日子</label><p class="mini">✅已上線／已完成　⏳待審　↩退回　🔽下架　📝僅記錄　❌缺填　🕓尚未輪到　（點姓名看該家代紀錄）</p>
${rows.length ? `<div class="tb-w"><table class="tb"><tr><th>日期</th><th>統計</th><th>輪值家代</th></tr>${rows.map(r => `<tr class="${r.c.miss ? "zero" : ""}"><td style="white-space:nowrap"><b>${md(r.d)}</b>（${wd(r.d)}）</td><td style="white-space:nowrap">應 ${r.ns.length}<br>${r.c.ok ? `✅${r.c.ok} ` : ""}${r.c.wait ? `⏳${r.c.wait} ` : ""}${r.c.miss ? `<span style="color:var(--rd)">❌${r.c.miss}</span>` : ""}</td><td><div class="cxs">${r.ns.map(n => cx(n, r.d, ` <span class="mini">${E((S.schedule.find(x => x.d == r.d && x.n == n) || {}).c || "")}</span>`)).join("")}${r.ex.map(n => cx(n, r.d, "（補登）")).join("")}${!r.ns.length && !r.ex.length ? "—" : ""}</div></td></tr>`).join("")}</table></div>` : '<div class="empty">這段期間沒有資料</div>'}</section>`; }

// ---------- 班表手動調整 ----------
// se.pend[日期] = 這天調整後的完整名單（尚未儲存）；按「儲存班表」才一次寫回
const se = { mon: "", sel: "", pend: {} }, ro = { q: "" };
const origDay = d => [...new Set(S.schedule.filter(x => x.d == d).map(x => x.n))];
const dayNames = d => d in se.pend ? se.pend[d] : origDay(d);
const setDay = (d, names) => { names = [...new Set(names.filter(Boolean))]; if (names.join("|") == origDay(d).join("|")) delete se.pend[d]; else se.pend[d] = names; };
const effSched = () => { const out = S.schedule.filter(x => !(x.d in se.pend)).map(x => ({ d: x.d, n: x.n })); Object.entries(se.pend).forEach(([d, ns]) => ns.forEach(n => out.push({ d, n }))); return out.sort((a, b) => a.d.localeCompare(b.d)); };
const clsN = n => (repOf(n) || {})["班級"] || (S.schedule.find(x => x.n == n) || {}).c || "";
const semStart = d => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 8 ? y + "-08-01" : m == 1 ? (y - 1) + "-08-01" : y + "-02-01"; };
function pSch() { if (!se.mon) se.mon = S.today.slice(0, 7);
  const m1 = se.mon + "-01", last = H.addDays(H.addDays(m1, 32).slice(0, 8) + "01", -1), pc = Object.keys(se.pend).sort(), es = effSched(), inMon = es.filter(x => x.d.startsWith(se.mon));
  const ss = semStart(m1), semCnt = n => es.filter(x => x.n == n && x.d >= ss).length, none = reps().filter(r => !semCnt(r["姓名"])).length;
  let cal = ""; for (let w = H.monday(m1); w <= last; w = H.addDays(w, 7)) for (let k = 0; k < 5; k++) { const d = H.addDays(w, k), ns = dayNames(d);
    cal += `<div class="scd ${d.startsWith(se.mon) ? "" : "om"} ${d == se.sel ? "on" : ""} ${d in se.pend ? "chg" : ""} ${d == S.today ? "td" : ""}" data-sd="${d}"><div class="scd-h"><b>${md(d)}</b> <span>${wd(d)}</span>${ns.length ? `<i>${ns.length}</i>` : ""}</div>${ns.map(n => `<span class="scn ${stOf(n, d)}"><em>${E(clsN(n).split("/")[0])}</em> ${E(n)}</span>`).join("")}</div>`; }
  const sel = se.sel, sn = sel ? dayNames(sel) : [];
  const addOpts = d => `<option value="">選擇家代…</option>` + [...reps()].filter(r => !dayNames(d).includes(r["姓名"])).sort((a, b) => cmpCls(a["班級"], b["班級"])).map(r => { const n = r["姓名"], nx = es.find(x => x.n == n && x.d >= S.today); return `<option value="${E(n)}">${E(r["班級"])} ${E(n)}（本學期 ${semCnt(n)} 次${nx ? "，下次 " + md(nx.d) : ""}）</option>`; }).join("");
  const opt = x => `<option value="${x.d}|${E(x.n)}">${md(x.d)}（${wd(x.d)}）${E(clsN(x.n))} ${E(x.n)}</option>`, mList = es.filter(x => x.d >= H.monday(m1) && x.d <= H.addDays(last, 7));
  return (pc.length ? `<div class="pendbar">📝 有 ${pc.length} 天的變更還沒儲存（${pc.slice(0, 8).map(md).join("、")}${pc.length > 8 ? "…" : ""}）<button data-act="ssave">💾 儲存班表</button><button class="g" data-act="sundo">放棄變更</button></div>` : "")
+ `<section class="f"><h2>🗓️ 輪值班表</h2><div class="st"><div><b>${new Set(inMon.map(x => x.d)).size}</b>本月排班天數</div><div><b>${inMon.length}</b>本月人次</div><div><b>${none}</b>本學期未排班家代</div></div>
<div class="mnav"><button class="g" data-act="smon" data-v="-1" aria-label="上個月">◀<span class="dk"> 上個月</span></button><input type="month" id="se-mon" value="${se.mon}"><button class="g" data-act="smon" data-v="1" aria-label="下個月"><span class="dk">下個月 </span>▶</button><button class="g" data-act="smon" data-v="0">本月</button></div>
<p class="mini">點日期可新增、移除、改日期。改完按上方「儲存班表」一次寫回（家代連結會立刻依新班表開放填寫）。顏色：✅已填　⏳待審　❌缺填　灰色＝尚未輪到。</p>
<div class="scal"><div class="scw">一</div><div class="scw">二</div><div class="scw">三</div><div class="scw">四</div><div class="scw">五</div>${cal}</div></section>
${sel ? `<section class="f" id="se-ed"><h2>✏️ ${md(sel)}（${wd(sel)}）輪值 ${sn.length} 位 ${sel in se.pend ? '<span class="chip wait">未儲存</span>' : ""}</h2>
${sn.map((n, i) => { const r = recOf(n, sel); return `<div class="sce"><span class="cx ${stOf(n, sel)}">${EMO[stOf(n, sel)]} ${E(clsN(n))} ${E(n)}</span>${r ? `<span class="mini">已有紀錄（${E(r["狀態"])}）</span>` : ""}<label class="mini">改到 <input type="date" data-smv="${E(n)}"></label>${i ? `<button class="g" data-sup="${E(n)}">↑</button>` : ""}<button class="g r" data-srm="${E(n)}">移除</button></div>`; }).join("") || '<p class="mini">這天沒有排班</p>'}
<div class="row"><div><select id="se-add">${addOpts(sel)}</select></div><div style="flex:none"><button data-act="sadd">＋ 加入這天</button></div></div>
<div class="row"><div><label>把這天整組複製到</label><input type="date" id="se-cp"></div><div style="flex:none;align-self:flex-end"><button class="g" data-act="scopy">複製</button><button class="g r" data-act="sclear">清空這天</button><button class="g" data-act="sclose">關閉</button></div></div></section>` : ""}
${fold("sch-tools", "🔁 調換・代班・文字匯入・匯出", `<label>兩人調換輪值日（例如互相代班）</label><div class="row"><div><select id="se-sa"><option value="">第一位…</option>${mList.map(opt).join("")}</select></div><div><select id="se-sb"><option value="">第二位…</option>${mList.map(opt).join("")}</select></div><div style="flex:none"><button class="g" data-act="sswap">⇄ 調換</button></div></div>
<label>找人代班（把某人某天換成另一位）</label><div class="row"><div><select id="se-ra"><option value="">原本輪值…</option>${mList.map(opt).join("")}</select></div><div><select id="se-rb"><option value="">換成…</option>${[...reps()].sort((a, b) => cmpCls(a["班級"], b["班級"])).map(r => `<option value="${E(r["姓名"])}">${E(r["班級"])} ${E(r["姓名"])}</option>`).join("")}</select></div><div style="flex:none"><button class="g" data-act="srep">代班</button></div></div>
<label>貼上文字加入班表 <span class="mini">（每行「日期 姓名 姓名…」或「日期 班級」）</span></label><textarea id="se-txt" placeholder="12/7 王小明 李美麗&#10;2026/12/8 206 312"></textarea>
<div class="row"><div><select id="se-mode"><option value="add">追加到當天（保留原本的人）</option><option value="replace">取代當天名單</option></select></div><div style="flex:none"><button class="g" data-act="stxt">加入（儲存前可再檢查）</button></div></div>
<label>清空一段期間</label><div class="row"><div><input type="date" id="se-cf"></div><div><input type="date" id="se-ct"></div><div style="flex:none"><button class="g r" data-act="sclr">清空</button></div></div>
<button class="g" data-act="scsv">⬇️ 匯出班表 CSV</button>`)}
${rsFold()}`; }
// ---------- 家代名冊（2.1.1 起獨立成「👥 家代」）----------
const rsFold = () => fold("rs", "📥 用 Excel 匯入輪值班表與家代名冊", `<p class="mini">選擇「輪值表.xlsx」與「家長代表名冊.xlsx」（只更新名冊時，輪值表可以不選）。檔案只在你的裝置解析，姓名只存進私有試算表。重新匯入會保留每位家代原本的個人連結。</p>
<label>輪值表</label><input type="file" id="xs" accept=".xlsx,.xls"><label>家長代表名冊</label><input type="file" id="xr" accept=".xlsx,.xls">
<label>班表匯入方式</label><select id="xmode"><option value="range">只取代檔案涵蓋的日期區間（其他日期保留）</option><option value="all">整份取代</option><option value="add">只追加（不刪除既有）</option><option value="none">只更新名冊，不動班表</option></select><button id="xgo">解析並匯入</button>`);
function pRos() { const ss = semStart(S.today), es = effSched(), semCnt = n => es.filter(x => x.n == n && x.d >= ss).length;
  return `<section class="f"><h2>👪 家代名冊（${S.roster.length} 位）</h2><div class="row"><div><label>姓名</label><input id="ro-n"></div><div><label>班級 <span class="mini">（兩個孩子用 / 分隔，如 206/412）</span></label><input id="ro-c" placeholder="206"></div><div style="flex:none;align-self:flex-end"><button data-act="roadd">＋ 新增家代</button></div></div>
<div class="row" style="margin-top:8px"><div><input id="ro-q" placeholder="搜尋姓名／班級" value="${E(ro.q)}"></div></div>
<div class="tb-w"><table class="tb cards"><tr><th>班級</th><th>姓名</th><th>本學期排班／已試菜</th><th></th></tr>${S.roster.filter(r => !ro.q.trim() || (r["姓名"] + r["班級"]).includes(ro.q.trim())).sort((a, b) => cmpCls(a["班級"], b["班級"])).map(r => { const n = r["姓名"];
  return `<tr data-ro="${E(n)}"><td data-l="班級"><input data-rc value="${E(r["班級"])}" style="max-width:110px"></td><td data-l="姓名"><input data-rn value="${E(n)}" style="max-width:140px">${r["啟用"] == "否" ? " <span class='chip in'>停用</span>" : ""}</td><td data-l="排班／已試">${semCnt(n)}／${S.records.filter(x => x["姓名"] == n && DONE.has(x["狀態"])).length}</td><td class="acts"><button class="g" data-rsv="${E(n)}">💾 儲存</button><button class="g" data-en="${E(n)}" data-v="${r["啟用"] == "否" ? 1 : 0}">${r["啟用"] == "否" ? "啟用" : "停用"}</button><button class="g r" data-rdel="${E(n)}">刪除</button></td></tr>`; }).join("")}</table></div>
<p class="mini">改班級或姓名後按「儲存」：班表與該家代的試菜紀錄會一起更新。刪除家代會一併移除他的班表，試菜紀錄保留。</p></section>` + rsFold(); }
function bindRs() { const x = $("xgo"); if (!x) return;
  x.onclick = () => run(async () => { const mode = $("xmode").value; if (!$("xr").files[0] || (!$("xs").files[0] && mode != "none")) throw new Error(mode == "none" ? "請選擇家代名冊檔案" : "請選擇輪值表與名冊兩個檔案（只更新名冊請把匯入方式選「只更新名冊」）"); await xlsxLib();
    const aoa = async f => { const wb = XLSX.read(await f.arrayBuffer(), { type: "array" }); return wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true })); };
    const res = parseRS($("xs").files[0] ? await aoa($("xs").files[0]) : [], (await aoa($("xr").files[0]))[0]); if (!res.schedule.length && mode != "none") throw new Error("沒有解析到任何輪值，請確認檔案格式");
    const ds = res.schedule.map(x => x.date).sort(), how = { all: "整份取代舊班表", range: `取代 ${ds[0] ? md(ds[0]) : ""}～${ds.length ? md(ds[ds.length - 1]) : ""} 的班表`, add: "追加到現有班表", none: "只更新名冊" }[mode];
    if (Object.keys(se.pend).length && !confirm("班表還有未儲存的手動變更，匯入後會被放棄。要繼續嗎？")) return null;
    if (!confirm(`解析到家代 ${new Set(res.roster.map(x => x.name)).size} 位${mode == "none" ? "" : `、${new Set(ds).size} 天共 ${res.schedule.length} 筆輪值（${res.missing.length} 個名字不在名冊，多為行政代表，會略過）`}。\n要${how}嗎？`)) return null;
    const r = await api("rs_import", { roster: res.roster, schedule: mode == "none" ? [] : res.schedule, schMode: mode }); se.pend = {}; await reload(); return r; }, r => r ? `✅ 新增 ${r.added} 位、更新 ${r.updated} 位，班表共 ${r.schedule} 筆` : "", x); }
function bindSch() {
  $("se-mon").onchange = e => { if (e.target.value) { se.mon = e.target.value; render(); } };
  bindRs(); }
// 文字 → [{d,names}]：日期＋姓名，或日期＋班級（依名冊找人）
function schFromText(txt) { const rows = parseDone(txt, S.roster, [], S.today), out = {}, bad = [];
  rows.forEach(x => { let n = x.name; if (!n && x.c) { const m = reps().filter(r => clsHit(r["班級"], x.c)); if (m.length == 1) n = m[0]["姓名"]; }
    if (x.d && n) (out[x.d] = out[x.d] || []).push(n); else bad.push(x.raw); });
  return { out, bad }; }
async function schAct(t) { const a = t.dataset.act, sel = se.sel;
  if (a == "smon") { const v = +t.dataset.v; se.mon = v ? H.addDays(se.mon + "-15", v * 30).slice(0, 7) : S.today.slice(0, 7); return render(); }
  if (a == "sclose") { se.sel = ""; return render(); }
  if (a == "sadd") { const n = $("se-add").value; if (!n) return toast("請選擇家代", 1); setDay(sel, [...dayNames(sel), n]); return render(); }
  if (a == "sclear") { if (!confirm(`清空 ${md(sel)} 的輪值？（儲存前可放棄）`)) return; setDay(sel, []); return render(); }
  if (a == "scopy") { const d = $("se-cp").value; if (!d) return toast("請選擇日期", 1); setDay(d, [...dayNames(d), ...dayNames(sel)]); toast(`已複製到 ${md(d)}（尚未儲存）`); return render(); }
  if (a == "sswap" || a == "srep") { const A = $(a == "sswap" ? "se-sa" : "se-ra").value, B = $(a == "sswap" ? "se-sb" : "se-rb").value; if (!A || !B) return toast("請選擇兩邊", 1);
    const [da, na] = A.split("|"); if (a == "srep") { if (dayNames(da).includes(B)) return toast(`${B} 這天已經在班表`, 1); setDay(da, dayNames(da).map(n => n == na ? B : n)); toast(`${md(da)}：${na} → ${B}（尚未儲存）`); return render(); }
    const [db, nb] = B.split("|"); if (A == B || na == nb) return toast("請選兩位不同的家代", 1);
    if (da == db) return toast("同一天不用調換", 1); if (dayNames(db).includes(na) || dayNames(da).includes(nb)) return toast("調換後會有人同一天重複，請確認", 1);
    setDay(da, dayNames(da).map(n => n == na ? nb : n)); setDay(db, dayNames(db).map(n => n == nb ? na : n)); toast(`已調換：${na} ↔ ${nb}（尚未儲存）`); return render(); }
  if (a == "stxt") { const { out, bad } = schFromText($("se-txt").value), mode = $("se-mode").value, ds = Object.keys(out); if (!ds.length) return toast("沒有解析到日期與家代", 1);
    ds.forEach(d => setDay(d, mode == "replace" ? out[d] : [...dayNames(d), ...out[d]])); toast(`已加入 ${ds.length} 天（尚未儲存）${bad.length ? `；${bad.length} 行看不懂：${bad.slice(0, 2).join("／")}` : ""}`, bad.length > 0); se.mon = ds.sort()[0].slice(0, 7); return render(); }
  if (a == "sclr") { const f = $("se-cf").value, to = $("se-ct").value; if (!f || !to || f > to) return toast("請選擇起訖日期", 1); const ds = [...new Set(effSched().filter(x => x.d >= f && x.d <= to).map(x => x.d))];
    if (!ds.length) return toast("這段期間沒有排班", 1); if (!confirm(`清空 ${md(f)}～${md(to)} 共 ${ds.length} 天的輪值？（儲存前可放棄）`)) return; ds.forEach(d => setDay(d, [])); return render(); }
  if (a == "scsv") return dl("輪值班表.csv", csv([["日期", "星期", "班級", "姓名"], ...effSched().map(x => [x.d.replace(/-/g, "/"), wd(x.d), clsN(x.n), x.n])]));
  if (a == "sundo") { if (confirm("放棄所有未儲存的班表變更？")) { se.pend = {}; render(); } return; }
  if (a == "ssave") { const days = Object.keys(se.pend).sort().map(d => ({ date: d, names: se.pend[d] }));
    return run(async () => { const r = await api("sch_save", { days }); se.pend = {}; await reload(); return r; }, r => `✅ 已儲存 ${r.days} 天的變更，班表共 ${r.schedule} 筆`, t); }
  if (a == "roadd") { const n = $("ro-n").value.trim(), c = $("ro-c").value.trim(); if (!n || !c) return toast("請填姓名與班級", 1);
    return run(async () => { await api("rep_add", { name: n, cls: c }); await reload(); }, `✅ 已新增 ${n}，可到「📱 個人連結與 QR Code」複製他的連結`, t); } }

// ---------- 家代與設定 ----------
const link = r => new URL("rep.html?t=" + r["Token"], location.href).href;
function linkRows() { const q = lk.q.trim(), sc = n => S.schedule.filter(x => x.n == n).length, dn_ = n => S.records.filter(r => r["姓名"] == n && DONE.has(r["狀態"])).length, onDay = lk.d ? new Set(S.schedule.filter(x => x.d == lk.d).map(x => x.n)) : null;
  return S.roster.filter(r => (!onDay || onDay.has(r["姓名"])) && (!lk.grade || r["年級"] == lk.grade) && (!q || (r["姓名"] + r["班級"]).includes(q)) && ({ all: 1, off: r["啟用"] == "否", sched: sc(r["姓名"]) > 0, nosch: !sc(r["姓名"]) }[lk.f]))
    .sort((a, b) => lk.sort == "name" ? a["姓名"].localeCompare(b["姓名"], "zh-Hant") : cmpCls(a["班級"], b["班級"])).map(r => ({ r, sc: sc(r["姓名"]), dn: dn_(r["姓名"]) })); }
// ---- QR Code 圖卡：【yyyy/mm/dd 試菜代表】＋班級姓名
const nextDuty = n => (S.schedule.filter(x => x.n == n && x.d >= S.today).map(x => x.d).sort()[0]) || "";
const qrDate = n => lk.d || nextDuty(n) || "";   // 沒有排班就不寫日期
function qrCard(r, date) { const W = 640, c = document.createElement("canvas"), x = c.getContext("2d"), q = QR.make(link(r)), px = Math.floor(470 / (q.size + 8)), qs = (q.size + 8) * px, H0 = 120 + qs + 190;
  c.width = W; c.height = H0; x.fillStyle = "#fff8ef"; x.fillRect(0, 0, W, H0);
  x.fillStyle = "#fff"; x.strokeStyle = "#f0e3d2"; x.lineWidth = 4; const rr = (a, b, w, h, k) => { x.beginPath(); x.moveTo(a + k, b); x.arcTo(a + w, b, a + w, b + h, k); x.arcTo(a + w, b + h, a, b + h, k); x.arcTo(a, b + h, a, b, k); x.arcTo(a, b, a + w, b, k); x.closePath(); };
  rr(16, 16, W - 32, H0 - 32, 28); x.fill(); x.stroke();
  const F = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif'; x.textAlign = "center";
  x.fillStyle = "#3f7ddb"; x.font = `700 30px ${F}`; x.fillText(date ? "🍱 東門資訊站・家代專屬" : "🏫 東門資訊站・家代專屬", W / 2, 70);
  x.fillStyle = "#8a869a"; x.font = `400 20px ${F}`; x.fillText("掃描填寫試菜紀錄、向家長會提問", W / 2, 102);
  QR.draw(x, q, (W - qs) / 2, 116, px);
  const y0 = 116 + qs + 52; x.fillStyle = "#ef6f5e"; x.font = `700 34px ${F}`; x.fillText(date ? `【${date.replace(/-/g, "/")} 試菜代表】` : "【家長代表】", W / 2, y0);
  x.fillStyle = "#3a3748"; x.font = `700 38px ${F}`; x.fillText(`${r["班級"]} ${r["姓名"]}`, W / 2, y0 + 54);
  x.fillStyle = "#8a869a"; x.font = `400 19px ${F}`; x.fillText("個人專屬連結，請勿轉傳給其他人", W / 2, y0 + 96);
  return c; }
function qrSheet(rs, date) { const cards = rs.map(r => qrCard(r, date)), cols = cards.length > 1 ? 2 : 1, w = cards[0].width, h = cards[0].height, top = 70, c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = cols * w; c.height = top + Math.ceil(cards.length / cols) * h; x.fillStyle = "#fff8ef"; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#3a3748"; x.textAlign = "center"; x.font = '700 32px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif'; x.fillText(`${date.replace(/-/g, "/")}（${wd(date)}）營養午餐試菜代表`, c.width / 2, 48);
  cards.forEach((k, i) => x.drawImage(k, (i % cols) * w, top + Math.floor(i / cols) * h)); return c; }
const fileOf = (c, name) => new Promise(res => c.toBlob(b => res(new File([b], name, { type: "image/png" })), "image/png"));
function qrModal(c, name, text) { let m = $("qrm"); if (!m) { m = document.createElement("div"); m.id = "qrm"; document.body.appendChild(m); m.onclick = e => { if (e.target == m || e.target.dataset.x != null) m.classList.remove("on"); }; }
  const url = c.toDataURL("image/png");
  m.innerHTML = `<div class="box"><img src="${url}" alt="${E(text)}"><div class="acts"><a class="btn" href="${url}" download="${E(name)}">⬇️ 下載圖片</a>${navigator.share ? '<button id="qr-share">📤 分享（LINE 等）</button>' : ""}<button class="g" data-x>關閉</button></div><p class="mini">手機可長按圖片儲存；圖上的 QR Code 掃描後會直接開啟填寫頁。</p></div>`;
  m.classList.add("on"); if ($("qr-share")) $("qr-share").onclick = async () => { try { const f = await fileOf(c, name); await navigator.share({ files: [f], title: text }); } catch (e) { if (e.name != "AbortError") toast("此裝置不支援直接分享，請改用下載", 1); } }; }
function pLnk() { const lr = linkRows(), dayN = lk.d ? new Set(S.schedule.filter(x => x.d == lk.d).map(x => x.n)).size : 0;
  return `<section class="f"><h2>📱 家代個人連結與 QR Code（${S.roster.length} 位）</h2><p class="mini">每位家代用自己的連結（或 QR Code）填寫試菜紀錄、向家長會提問，只看得到自己的輪值日與提問。選「輪值日期」可直接找出當天的試菜代表；QR 圖卡會標示【日期 試菜代表】與班級姓名。</p>
<div class="row"><div><label>輪值日期</label><input type="date" id="l-d" value="${lk.d}"></div><div><label class="sp">&nbsp;</label>${seg("ld", "", [["today", "今天"], ["tmr", "明天"], ["clear", "不限日期"]])}</div></div>
<div class="row r2"><div><input id="l-q" placeholder="搜尋姓名／班級" value="${E(lk.q)}"></div><div><select id="l-grade"><option value="">全部年級</option>${[1, 2, 3, 4, 5, 6].map(g => `<option value="${g}" ${lk.grade == g ? "selected" : ""}>${GN[g]}年級</option>`).join("")}</select></div>
<div><select id="l-f">${[["all", "全部"], ["sched", "有排班"], ["nosch", "尚未排班"], ["off", "已停用"]].map(([k, v]) => `<option value="${k}" ${lk.f == k ? "selected" : ""}>${v}</option>`).join("")}</select></div><div><select id="l-sort"><option value="cls">依班級</option><option value="name" ${lk.sort == "name" ? "selected" : ""}>依姓名</option></select></div></div>
${lk.d ? `<div class="dayqr">📅 <b>${md(lk.d)}（${wd(lk.d)}）</b>輪值 ${dayN} 位${dayN ? ` <button data-act="dayqr">📱 這天全部 QR（合併成一張圖）</button>` : '<span class="mini">　這天沒有排班</span>'}</div>` : ""}
<p class="mini">顯示 ${lr.length} / ${S.roster.length} 位</p><div class="tb-w"><table class="tb cards"><tr><th>班級</th><th>姓名</th><th>排班／已試</th><th>${lk.d ? "" : "下次輪值"}</th><th>連結</th></tr>${lr.map(({ r, sc, dn }) => `<tr data-lr><td data-l="班級">${E(r["班級"])}</td><td data-l="姓名">${E(r["姓名"])}${r["啟用"] == "否" ? " <span class='chip in'>停用</span>" : ""}</td><td data-l="排班／已試">${sc}／${dn}</td><td data-l="下次輪值">${lk.d ? cx(r["姓名"], lk.d) : nextDuty(r["姓名"]) ? md(nextDuty(r["姓名"])) : "—"}</td><td class="acts"><button data-qr="${E(r["姓名"])}">📱 QR</button><button class="g" data-cp="${E(r["姓名"])}">複製連結</button><button class="g" data-cm="${E(r["姓名"])}">複製邀請訊息</button><details class="more"><summary class="mini">更多</summary><button class="g" data-nt="${E(r["姓名"])}">🔄 換新連結</button><button class="g" data-en="${E(r["姓名"])}" data-v="${r["啟用"] == "否" ? 1 : 0}">${r["啟用"] == "否" ? "啟用" : "停用"}</button></details></td></tr>`).join("")}</table></div>
<button class="g" data-act="lcsv">⬇️ 下載目前列表連結 CSV</button>
<div class="danger"><b>🔄 整批重設全部連結</b><p class="mini">所有家代的連結與 QR Code 會一起更換，舊的立即失效（適合每月更換一次）。重設後請重新傳送新的 QR Code。</p><button class="r" data-act="resetall">整批重設全部連結</button></div></section>`; }
function pSet() { const months = [...new Set(S.menu.map(m => m["日期"].slice(0, 7)))].sort().reverse(); if (!mm.from) { mm.from = H.addDays(S.today, -13); mm.to = S.today; } if (!months.includes(mm.mon)) mm.mon = months[0] || "";
  const menus = S.menu.filter(m => m["日期"].startsWith(mm.mon)).sort((a, b) => a["日期"] < b["日期"] ? 1 : -1);
  return fold("menu", `🍱 教育部平台菜單、營養與菜色照片（已存 ${S.menu.length} 天）`, `<p class="mini">向「教育部校園食材登錄平台」取得每日菜單（含類別）、營養份量、熱量、食材產地與菜色照片。家代頁填寫、幹部補登、LINE 群回報時都會自動取得，漏掉的在打開後台時補上；這裡可一次同步一段期間，並逐日決定前台要不要顯示。</p>
<p class="mini"><b>顯示設定</b>：「自動」＝依家代／補登時的勾選；「顯示」＝不論家代選擇都顯示（平台照片會和家代實拍並列、分開標示）；「不顯示」＝前台不出現。</p>
<div class="row"><div><label>從</label><input type="date" id="m-f" value="${mm.from}"></div><div><label>到</label><input type="date" id="m-t" value="${mm.to}"></div></div>
${seg("mq", "", [["d1", "今天"], ["d14", "近14天"], ["d30", "近30天"], ["mon", "本月"], ["pmon", "上個月"], ["sem", "本學期"]])}
<div class="row"><div><label>同步後：平台菜單</label><select id="m-sm"><option value="">維持原設定</option><option value="自動">自動</option><option value="是">顯示</option><option value="否">不顯示</option></select></div><div><label>同步後：平台照片</label><select id="m-sp"><option value="">維持原設定</option><option value="自動">自動</option><option value="是">顯示</option><option value="否">不顯示</option></select></div></div>
<label style="font-weight:400"><input type="checkbox" id="m-ing" checked> 一併取得食材與產地（每天多查幾次，較慢）</label><label style="font-weight:400"><input type="checkbox" id="m-force"> 已有平台菜單的日子也重新查詢（手動菜色會保留）</label>
<button id="m-go">同步這段期間（只查平日）</button><button class="g r" id="m-stop" style="display:none">停止</button><div id="m-o">${mm.msg}</div>
<div class="row" style="margin-top:10px"><div><label>已存菜單</label><select id="m-mon">${months.map(m => `<option value="${m}" ${m == mm.mon ? "selected" : ""}>${m.replace("-", " 年 ")} 月</option>`).join("") || "<option>尚無</option>"}</select></div></div>
<div class="tb-w"><table class="tb cards"><tr><th>日期</th><th>菜色</th><th>熱量</th><th>平台菜單</th><th>平台照片</th><th></th></tr>${menus.map(m => { let n = 0, nut = null, pl = 0; try { n = JSON.parse(m["平台照片"] || "[]").length; nut = JSON.parse(m["營養"] || "null"); pl = JSON.parse(m["平台菜色"] || "[]").length; } catch (e) {}
  const sel = (k, v, dis) => `<select data-${k}="${m["日期"]}" ${dis ? "disabled" : ""}>${[["自動", "自動"], ["是", "顯示"], ["否", "不顯示"]].map(([a, b]) => `<option value="${a}" ${(v || "自動") == a ? "selected" : ""}>${b}</option>`).join("")}</select>`;
  return `<tr><td data-l="日期" style="white-space:nowrap">${md(m["日期"])}（${wd(m["日期"])}）</td><td data-l="菜色">${E(m["菜色"])}${m["來源"] == "幹部" ? ' <span class="chip in">手動</span>' : ""}</td><td data-l="熱量">${nut && nut.cal ? Math.round(nut.cal) + " 大卡" : "—"}</td><td data-l="平台菜單">${pl ? sel("ms", m["顯示菜單"]) : "—"}</td><td data-l="平台照片">${n ? sel("mps", m["顯示照片"]) + ` <span class="mini">${n}張</span>` : "—"}</td><td class="acts"><button class="g" data-me="${m["日期"]}">✏️ 手動菜色</button></td></tr>`; }).join("") || '<tr><td colspan="6" class="mu">尚無菜單</td></tr>'}</table></div>`)
+ fold("bk", "💾 備份與匯出", `<p class="mini">下載目前所有資料留存（含姓名，請妥善保管；不含家代個人連結）。班表的匯入與調整請到「🗓️ 輪值班表」，家代名單請到上方「👥 家代」。</p><button class="g" data-act="bk">⬇️ 全部資料 JSON</button><button class="g" data-act="bkrec">⬇️ 試菜紀錄 CSV</button>`)
+ fold("v2", "📦 從舊試菜網搬資料（一次性）", `<p class="mini"><b>一鍵搬：</b>輸入<b>舊試菜網</b>後台的通關密語，系統會直接向舊試菜網讀取全部資料搬過來，不用下載檔案。<br>會搬：家代名冊（<b>保留原本的個人連結碼</b>，只是網址換成新網站）、班表、試菜紀錄與照片、菜單；議題轉到「💬 家代提問」（照片、圖說、時間軸、Q&A、重大事件、合併、家代提報都保留，之前搬過的會補齊）。重複按不會重複搬。</p>
<label>舊試菜網的通關密語</label><input type="password" id="mg-key" autocomplete="off" placeholder="舊試菜網後台登入用的那組"><button id="mg-remote">一鍵搬過來</button>
<details style="margin-top:10px"><summary class="mini" style="cursor:pointer">改用備份檔搬（舊試菜網後台「⬇️ 全部資料 JSON」下載的檔案）</summary><input type="file" id="mg-file" accept=".json,application/json"><button id="mg">用備份檔搬移</button></details><div id="mg-o"></div>`)
+ fold("sys", "🔧 系統狀態", `<button class="g" id="sy">檢查</button><pre id="sy-o" style="display:none"></pre><p class="mini">網頁版本：${FRONT}　後端版本：${E(S.version)}</p>`); }
function bindSet() {
  const mgDone = r => r ? `✅ 搬好了：家代 ${r.roster} 位、班表 ${r.schedule} 筆、試菜紀錄 ${r.records} 筆、菜單 ${r.menu} 天、議題 ${r.issues} 則（新增或補齊）${r.skipped ? `；${r.skipped} 筆之前搬過` : ""}` : "已取消";
  $("mg-remote").onclick = () => { const k = $("mg-key").value.trim(); if (!k) return toast("請輸入舊試菜網的通關密語", 1);
    run(async () => { const r = await api("import_remote", { oldKey: k, who: window.WHO || "幹部" }, 300000); $("mg-key").value = ""; await reload(); return r.result; }, mgDone, $("mg-remote")); };
  $("mg").onclick = () => { const f = $("mg-file").files[0]; if (!f) return toast("請先選備份檔（試菜系統備份_日期.json）", 1);
    run(async () => { let data; try { data = JSON.parse(await f.text()); } catch (e) { throw new Error("檔案不是 JSON"); }
      if (!confirm(`要從「${f.name}」搬資料過來嗎？\n名冊 ${(data.roster || []).length} 位、試菜紀錄 ${(data.records || []).length} 筆、議題 ${(data.issues || []).length} 則`)) return null;
      const r = await api("import_backup", { data, who: window.WHO || "幹部" }, 300000); await reload(); return r.result; },
      r => r ? `✅ 搬好了：家代 ${r.roster} 位、班表 ${r.schedule} 筆、試菜紀錄 ${r.records} 筆、菜單 ${r.menu} 天、議題 ${r.issues} 則${r.skipped ? `（${r.skipped} 筆之前搬過）` : ""}` : "已取消", $("mg")); };
  const detail = r => `<details><summary class="mini">技術細節（平日也失敗時，請把這段貼給開發者）</summary><pre>${E([...(r.log || []), ...(r.clog || [])].join("\n"))}\n\n${E(r.raw || "")}</pre></details>`;
  const showM = r => r.plat.length && !r.failed ? `<p class="msg ok">✅ ${md(r.date)}：${E(r.dishes)}（${r.via ? "由這台裝置的瀏覽器取得" : "由伺服器取得"}${r.source == "幹部" ? "，保留手動菜色" : ""}；平台照片 ${r.pics.length} 張）</p>${H.platMenu(r.plat)}${H.nutHtml(r.nut)}${H.vegHtml(r.plat, r.ing)}${H.moeGal(r.pics, false)}`
    : `<p class="msg er">⚠️ 沒有取得 ${md(r.date)} 的菜單（假日，或平台沒有這天的資料）。</p>${detail(r)}`;
  $("m-f").onchange = e => mm.from = e.target.value; $("m-t").onchange = e => mm.to = e.target.value;
  $("m-stop").onclick = () => { mm.stop = true; };
  $("m-go").onclick = async () => { const ds = weekdays(mm.from, mm.to); if (!ds.length) return toast("這段期間沒有平日，請確認起訖日期", 1); if (ds.length > 150) return toast("一次最多 150 個平日，請分段同步", 1);
    const force = $("m-force").checked, withIng = $("m-ing").checked, setM = $("m-sm").value, setP = $("m-sp").value, have = new Set(S.menu.filter(m => m["平台菜色"] && m["平台菜色"] != "[]").map(m => m["日期"])), fail = []; let ok = 0, skip = 0, last = null, lastFail = null; mm.stop = false;
    $("m-go").disabled = true; $("m-stop").style.display = "";
    for (let i = 0; i < ds.length && !mm.stop; i++) { const d = ds[i], o = $("m-o"); if (o) o.innerHTML = `<p class="msg">同步中 ${i + 1}/${ds.length}（${md(d)}）… 新取得 ${ok}、原本已有 ${skip}、沒有 ${fail.length}</p>`;
      const setSw = async () => { if (setM || setP) await api("menu_set", Object.assign({ date: d }, setM ? { showMenu: setM } : {}, setP ? { showPics: setP } : {})); };
      if (!force && have.has(d)) { skip++; try { await setSw(); } catch (e) {} continue; }
      try { last = await getMenu(d, force, withIng); if (last.plat.length && !last.failed) { ok++; await setSw(); } else { fail.push(d); lastFail = last; } } catch (e) { fail.push(d); } }
    mm.msg = ds.length == 1 && last ? showM(last) : `<p class="msg ${ok || skip ? "ok" : "er"}">${mm.stop ? "已停止。" : "完成。"}新取得 ${ok} 天、原本已有 ${skip} 天、沒有取得 ${fail.length} 天${fail.length ? `（${fail.slice(0, 20).map(md).join("、")}${fail.length > 20 ? "…" : ""}）` : ""}</p>${lastFail ? detail(lastFail) : ""}`;
    if (ok && mm.from) mm.mon = (ds.find(d => !fail.includes(d)) || mm.from).slice(0, 7);
    try { await reload(); } catch (e) { toast("⚠️ " + e.message, 1); } };
  $("sy").onclick = () => run(async () => { const r = await api("status"); const o = $("sy-o"); o.style.display = ""; o.textContent = JSON.stringify(r, null, 1); }); }

// ---------- 事件（集中處理）----------
const pane = $("pane"), cp = s => navigator.clipboard.writeText(s).then(() => toast("已複製"), () => toast("複製失敗，請手動複製", 1)), repOf = n => S.roster.find(x => x["姓名"] == n);
pane.addEventListener("click", async e => { const t = e.target;
  if (t.closest("[data-a]") && t.closest(".rv")) return recAct(t.closest("[data-a]"));
  if (t.closest("[data-pa]")) return piAct(t.closest("[data-pa]"));
  const sg = t.closest(".seg button"); if (sg) { const k = sg.parentNode.dataset.seg, v = sg.dataset.v; if (k == "pre") dly.pre = v; if (k == "sf") sts.f = v; if (k == "sper") sts.per = v; if (k == "ssort") sts.sort = v;
    const T = S.today, mon = H.monday(T), m1 = T.slice(0, 8) + "01", eom = d => H.addDays(H.addDays(d.slice(0, 8) + "28", 4).slice(0, 8) + "01", -1);
    if (k == "ld") lk.d = { today: T, tmr: H.addDays(T, 1), clear: "" }[v];
    if (k == "rq") [rf.from, rf.to] = { today: [T, T], week: [mon, H.addDays(mon, 6)], month: [m1, eom(T)], clear: ["", ""] }[v];
    if (k == "mq") { const pm = H.addDays(m1, -1), y = +T.slice(0, 4), mo = +T.slice(5, 7); [mm.from, mm.to] = { d1: [T, T], d14: [H.addDays(T, -13), T], d30: [H.addDays(T, -29), T], mon: [m1, T], pmon: [pm.slice(0, 8) + "01", pm], sem: [mo >= 8 ? y + "-09-01" : mo == 1 ? (y - 1) + "-09-01" : y + "-02-01", T] }[v]; mm.msg = ""; }
    return render(); }
  const th = t.closest("th[data-sort]"); if (th) { const k = th.dataset.sort; if (sts.sort == k) sts.dir *= -1; else { sts.sort = k; sts.dir = /done|miss|sched|last|rate/.test(k) ? -1 : 1; } return render(); }
  if (t.dataset.me) { const m = S.menu.find(x => x["日期"] == t.dataset.me), v = prompt(`修改 ${md(t.dataset.me)} 的菜色（用「、」分隔）`, m ? m["菜色"] : ""); if (v != null && v.trim()) run(async () => { await api("menu_set", { date: t.dataset.me, dishes: v.trim(), source: "幹部" }); await reload(); }, "已更新菜色"); return; }
  if (t.dataset.qr) { const r = repOf(t.dataset.qr), d = qrDate(r["姓名"]); return qrModal(qrCard(r, d), `QR_${d ? d + "_" : ""}${r["班級"].replace(/\//g, "-")}_${r["姓名"]}.png`, `${d ? d + " " : ""}試菜代表 ${r["班級"]} ${r["姓名"]}`); }
  if (t.dataset.act == "dayqr" || t.dataset.act == "todayqr") { const d = t.dataset.act == "todayqr" ? S.today : lk.d, ns = [...new Set(S.schedule.filter(x => x.d == d).map(x => x.n))], rs = ns.map(repOf).filter(Boolean).sort((a, b) => cmpCls(a["班級"], b["班級"]));
    if (!rs.length) return toast("這天沒有排班的家代", 1); return qrModal(qrSheet(rs, d), `QR_${d}_試菜代表.png`, `${d} 營養午餐試菜代表`); }
  if (t.dataset.act == "resetall") { const v = prompt(`將重設全部 ${S.roster.length} 位家代的連結與 QR Code，舊的立即失效。\n確定請輸入「重設」：`); if (v == null) return; if (v.trim() != "重設") return toast("輸入不正確，未重設", 1);
    return run(async () => { const r = await api("rep_reset_all", {}); await reload(); return r; }, r => `✅ 已重設 ${r.count} 位的連結，請重新傳送新的 QR Code`, t); }
  if (t.dataset.mp) return run(async () => { await api("menu_set", { date: t.dataset.mp, showPics: t.dataset.v == "1" }); await reload(); }, "已更新");
  const g = t.closest("[data-go]"); if (g && !t.closest("button")) { rf.q = g.dataset.go; rf.s = rf.from = rf.to = ""; return go("rec"); }
  const act = t.dataset.act;
  if (act == "all" && confirm(`確定將 ${pend().length} 筆全部上線？`)) run(async () => { const n = pend().length;
    for (const c of document.querySelectorAll("#pane .rv.dirty")) { const x = await cardEdits(c); if (x.changed) await api("rec_update", x.send); delete drafts[c.dataset.id]; }   // 改過的字先存，再一起上線
    await api("approve", { all: true }); await reload(); return { count: n }; }, r => `✅ 已上線 ${r.count} 筆`, t);
  if (act == "more") { rf.n += 60; render(); }
  if (act == "dir") { sts.dir *= -1; render(); }
  if (act == "csv") dl("家代試菜統計.csv", csv([["班級", "姓名", "已試菜次數", "排班次數", "達成率", "缺填次數", "最近試菜", "下次輪值", "已試菜日期", "缺填日期"], ...statRows().map(x => [x.c, x.n, x.done.length, x.sd.length, x.rate < 0 ? "" : Math.round(x.rate * 100) + "%", x.miss.length, x.last ? mdd(x.last) : "", x.next ? mdd(x.next) : "", x.done.map(mdd).join(","), x.miss.map(mdd).join(",")])]));
  if (act == "csv2") dl("試菜逐筆清單.csv", csv(dateRows()));
  if (act == "lcsv") dl("家代連結.csv", csv([["班級", "姓名", "連結"], ...linkRows().map(({ r }) => [r["班級"], r["姓名"], link(r)])]));
  if (act == "dgo") { const rows = dn.filter(x => x.d && x.name); if (!rows.length) return toast("沒有可匯入的資料", 1); if (!confirm(`匯入 ${rows.length} 筆？`)) return;
    run(async () => { const items = rows.map(x => ({ date: x.d, name: x.name, cls: (repOf(x.name) || {})["班級"] || "", text: $("d-text").value.trim() || "試菜完成", status: $("d-st").value, source: "幹部匯入" }));
      const sync = $("d-sync").checked, r = await api("rec_add", { items }); dn = []; let m = { ok: 0 }; if (sync) m = await syncMenus([...new Set(items.map(x => x.date))], false); await reload(); return { r, m, sync }; },
      ({ r, m, sync }) => `✅ 已匯入 ${r.count} 筆${r.skipped.length ? "，略過重複 " + r.skipped.length + " 筆" : ""}${sync ? "；菜單 " + m.ok + " 天" : ""}`, t); }
  if (t.dataset.bx != null) { const [x] = batch.splice(+t.dataset.bx, 1); if (x) delete PH.b.list[x.k]; drawBatch(); }
  if (act == "bgo") return bGo(t);
  if (act == "fgo") return fGo(t);
  if (act && /^(smon|sclose|sadd|sclear|scopy|sswap|srep|stxt|sclr|scsv|sundo|ssave|roadd)$/.test(act)) return schAct(t);
  if (act == "remind") return remind();
  if (act == "selall") { recShown.forEach(r => selRec.add(r.ID)); return render(); }
  if (act == "selnone") { selRec.clear(); return render(); }
  if (act == "bk") { const strip = r => { const o = Object.assign({}, r); delete o.Token; delete o._r; return o; };
    const j = { exported: new Date().toISOString(), version: S.version, records: S.records.map(strip), issues: S.issues.map(strip), schedule: S.schedule, roster: S.roster.map(strip), menu: S.menu.map(strip) };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 1)], { type: "application/json" })); a.download = `試菜系統備份_${S.today}.json`; a.click(); return; }
  if (act == "bkrec") return dl(`試菜紀錄_${S.today}.csv`, csv([["日期", "星期", "班級", "姓名", "狀態", "來源", "試菜內容", "照片數", "照片連結", "填報時間", "審核時間", "審核備註"], ...[...S.records].sort((a, b) => a["日期"].localeCompare(b["日期"])).map(r => [r["日期"], wd(r["日期"]), r["班級"], r["姓名"], r["狀態"], r["來源"], r["試菜內容"], H.urls(r["照片連結"]).length, r["照片連結"], r["填報時間"], r["審核時間"], r["審核備註"]])]));
  if (act == "bkiss") return dl(`議題_${S.today}.csv`, csv([["日期", "標題", "反映摘要", "回覆", "狀態", "公開", "照片連結", "更新時間"], ...[...S.issues].sort((a, b) => a["日期"].localeCompare(b["日期"])).map(i => [i["日期"], i["標題"], i["摘要"], i["回覆"], i["狀態"], i["公開"], i["照片連結"], i["更新時間"]])]));
  const sd = t.closest("[data-sd]"); if (sd) { se.sel = se.sel == sd.dataset.sd ? "" : sd.dataset.sd; render(); const ed = $("se-ed"); if (ed && se.sel) ed.scrollIntoView({ behavior: "smooth", block: "nearest" }); return; }
  if (t.dataset.srm) { setDay(se.sel, dayNames(se.sel).filter(n => n != t.dataset.srm)); return render(); }
  if (t.dataset.sup) { const a = dayNames(se.sel), k = a.indexOf(t.dataset.sup); if (k > 0) { [a[k - 1], a[k]] = [a[k], a[k - 1]]; setDay(se.sel, a); } return render(); }
  if (t.dataset.bulk) { const ids = [...selRec].filter(id => S.records.some(r => r.ID == id)), v = t.dataset.bulk; if (!ids.length) return;
    if (!confirm(v == "del" ? `確定刪除 ${ids.length} 筆紀錄與照片？無法復原。` : `把 ${ids.length} 筆改為「${v == "已發布" ? "已上線" : v == "隱藏" ? "下架" : v}」？`)) return;
    return run(async () => { const r = await api("rec_bulk", v == "del" ? { ids, del: true } : { ids, status: v }); selRec.clear(); await reload(); return r; }, r => `✅ 已處理 ${r.count} 筆`, t); }
  if (t.dataset.phx) { const [sc, key, j] = t.dataset.phx.split("|"), a = PH[sc].list[key] || [], [p] = a.splice(+j, 1); if (p) PH[sc].pool.push(p); return sc == "b" ? drawBatch() : drawFill(); }
  if (t.dataset.rsv) { const tr = t.closest("tr"), n = t.dataset.rsv, c = tr.querySelector("[data-rc]").value.trim(), nn = tr.querySelector("[data-rn]").value.trim(), r = repOf(n);
    if (!c || !nn) return toast("姓名與班級不能空白", 1); if (c == r["班級"] && nn == n) return toast("沒有變更");
    if (Object.keys(se.pend).length) return toast("請先儲存或放棄班表的未儲存變更", 1);
    if (nn != n && !confirm(`把「${n}」改名為「${nn}」？班表與試菜紀錄會一起更新。`)) return;
    return run(async () => { await api("rep_set", { name: n, cls: c, rename: nn }); await reload(); }, "✅ 已更新", t); }
  if (t.dataset.rdel) { const n = t.dataset.rdel; if (Object.keys(se.pend).length) return toast("請先儲存或放棄班表的未儲存變更", 1);
    if (!confirm(`刪除家代「${n}」？他的班表會一併移除，試菜紀錄保留；個人連結立即失效。`)) return;
    return run(async () => { await api("rep_delete", { name: n }); await reload(); }, "已刪除", t); }
  if (t.dataset.dx != null) { dn.splice(+t.dataset.dx, 1); drawDone(); }
  if (t.dataset.cp) cp(link(repOf(t.dataset.cp)));
  if (t.dataset.cm) cp(`${t.dataset.cm} 家長代表您好，這是您在「東門資訊站」的專屬連結（請勿轉傳）：\n${link(repOf(t.dataset.cm))}\n・輪值試菜當天：用手機開啟，填寫試菜心得並上傳餐點照片，送出後由幹部審核。\n・有學校或家長會的問題：同一個連結也能提問，並查看處理進度與回覆。\n謝謝！`);
  if (t.dataset.nt && confirm(`幫 ${t.dataset.nt} 換一個新的連結？舊的連結和 QR Code 會立刻失效，要重新傳給本人。`)) run(async () => { await api("rep_set", { name: t.dataset.nt, newToken: true }); await reload(); }, "✅ 已換新連結，記得重新傳給本人");
  if (t.dataset.en) run(async () => { await api("rep_set", { name: t.dataset.en, enabled: t.dataset.v == "1" }); await reload(); }, "已更新"); });
let dbt; const later = fn => { clearTimeout(dbt); dbt = setTimeout(fn, 350); }, keep = id => { render(); const i = $(id); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
pane.addEventListener("input", e => { const t = e.target; noteDraft(t); if (A_KEEP.includes(t.id)) aSave(); const i = t.closest(".card2")?.dataset.i;
  if (t.id == "r-q") { rf.q = t.value; later(() => keep("r-q")); } if (t.id == "s-q") { sts.q = t.value; later(() => keep("s-q")); } if (t.id == "l-q") { lk.q = t.value; later(() => keep("l-q")); }
  if (t.id == "ro-q") { ro.q = t.value; later(() => keep("ro-q")); }
  if (t.dataset.b && i != null && batch[i]) batch[i][t.dataset.b] = t.value; if (t.dataset.d && i != null) { dn[i][t.dataset.d] = t.value; }
  });
pane.addEventListener("change", e => { const t = e.target; noteDraft(t); if (A_KEEP.includes(t.id) && t.id != "a-d") aSave(); const i = t.closest(".card2")?.dataset.i;
  if (t.dataset.d && i != null) { dn[i][t.dataset.d] = t.value; drawDone(); }
  if (t.dataset.b && i != null && batch[i]) { const x = batch[i], k = t.dataset.b; x[k] = t.value;
    if (k == "act") x.actSet = 1; if (k == "sub") x.subSet = 1; if (k == "name") { x.how = t.value ? "手動" : ""; if (t.value) x.c = String((repOf(t.value) || {})["班級"] || x.c).split("/")[0]; }
    if (k == "d" || k == "name") bAuto(x); if (k != "text" && k != "c") drawBatch(); }
  if (t.dataset.sel) { t.checked ? selRec.add(t.dataset.sel) : selRec.delete(t.dataset.sel); render(); }
  if (t.dataset.smv && t.value) { const n = t.dataset.smv, d = t.value; if (d == se.sel) return; if (dayNames(d).includes(n)) return toast(`${n} 在 ${md(d)} 已經有排班`, 1);
    setDay(se.sel, dayNames(se.sel).filter(x => x != n)); setDay(d, [...dayNames(d), n]); toast(`${n}：${md(se.sel)} → ${md(d)}（尚未儲存）`); render(); }
  if (t.dataset.bp && t.files.length) { phAddTo("b", t.dataset.bp, [...t.files]).then(drawBatch); }
  if (t.dataset.fp && t.files.length) { phAddTo("f", t.dataset.fp, [...t.files]).then(drawFill); }
  if (t.id == "b-pool" && t.files.length) { toast("讀取照片日期中…"); phPool("b", [...t.files], bTargets()).then(r => { toast(`已自動分配 ${r.ok} 張${r.left ? `，${r.left} 張待手動選擇` : ""}`, r.left > 0); drawBatch(); }); }
  if (t.id == "f-pool" && t.files.length) { toast("讀取照片日期中…"); const tg = fTargets().map(r => ({ key: r.ID, d: r["日期"] }));
    phPool("f", [...t.files], tg).then(r => { toast(`已自動分配 ${r.ok} 張${r.left ? `，${r.left} 張待手動選擇` : ""}`, r.left > 0); drawFill(); }); }
  if (t.dataset.phm && t.value) { const [sc, j] = t.dataset.phm.split("|"), [p] = PH[sc].pool.splice(+j, 1); if (p && t.value != "__del") (PH[sc].list[t.value] = PH[sc].list[t.value] || []).push(p); sc == "b" ? drawBatch() : drawFill(); }
  ({ "r-from": () => { rf.from = t.value; render(); }, "r-to": () => { rf.to = t.value; render(); }, "m-mon": () => { mm.mon = t.value; render(); }, "r-s": () => { rf.s = t.value; render(); }, "s-sort": () => { sts.sort = t.value; render(); }, "s-grade": () => { sts.grade = t.value; render(); }, "s-f": () => { sts.f = t.value; render(); }, "s-per": () => { sts.per = t.value; render(); }, "s-from": () => { sts.from = t.value; render(); }, "s-to": () => { sts.to = t.value; render(); },
    "l-grade": () => { lk.grade = t.value; render(); }, "l-d": () => { lk.d = t.value; render(); }, "l-f": () => { lk.f = t.value; render(); }, "l-sort": () => { lk.sort = t.value; render(); }, "y-miss": () => { dly.miss = t.checked; render(); } }[t.id] || (() => {}))(); });
pane.addEventListener("toggle", e => { const t = e.target;
  if (t.dataset && t.dataset.fold) { t.open ? folds.add(t.dataset.fold) : folds.delete(t.dataset.fold); try { localStorage.setItem("dmpa_fold", JSON.stringify([...folds])); } catch (x) {} }
  if (t.dataset && t.dataset.rid) t.open ? openRec.add(t.dataset.rid) : openRec.delete(t.dataset.rid); }, true);
// 未填提醒：近 3 個有排班的日子（含今天），還沒填寫的家代
function remind() { const ds = [...new Set(S.schedule.map(x => x.d))].filter(d => d <= S.today).sort().reverse().slice(0, 3).reverse();
  const lines = ds.map(d => { const ns = dutyNames(d).filter(n => ["miss", "today"].includes(stOf(n, d))); return ns.length ? `${md(d)}（${wd(d)}）${ns.map(n => `${n}（${(repOf(n) || {})["班級"] || ""}）`).join("、")}` : ""; }).filter(Boolean);
  if (!lines.length) return toast("近 3 個輪值日都已填寫 🎉");
  cp(`【營養午餐試菜提醒】\n${lines.join("\n")}\n以上家長代表辛苦了！還沒填寫試菜心得的話，麻煩用個人專屬連結補填（輪值後 ${2} 天內可補填），謝謝 🙏`); }
addEventListener("beforeunload", e => { if (Object.keys(drafts).some(id => S.records.some(r => r.ID == id)) || aForm || Object.keys(se.pend).length || batch.length || ib.length) { e.preventDefault(); e.returnValue = ""; } });
addEventListener("scroll", () => { $("top").style.display = scrollY > 700 ? "block" : "none"; }, { passive: true });
addEventListener("keydown", e => { if (e.key == "Escape" && $("qrm")) $("qrm").classList.remove("on"); });
$("top").onclick = () => scrollTo({ top: 0, behavior: "smooth" });
// 選了家代就帶入他的班級（可再改）
pane.addEventListener("change", e => { const t = e.target; if (t.dataset.k != "who") return; const o = t.selectedOptions[0], c = t.closest(".rv")?.querySelector('[data-k="cls"]'); if (o && c && o.dataset.c) { c.value = o.dataset.c; noteDraft(c); } t.closest(".who")?.classList.toggle("need", !t.value); });
pane.addEventListener("change", e => { const t = e.target; const d = t.dataset.ms || t.dataset.mps; if (!d) return;
  run(async () => { await api("menu_set", Object.assign({ date: d }, t.dataset.ms ? { showMenu: t.value } : { showPics: t.value })); await reload(); }, `已更新 ${md(d)} 的顯示設定`); });
})();
