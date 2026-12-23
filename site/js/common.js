// 共用工具：資料讀取（先顯示快取、背景更新）、日期/週、照片、燈箱、關鍵字統計
(function () {
const C = window.CONFIG || {}, H = window.H = {};
const pad = n => String(n).padStart(2, "0"); H.pad = pad;
H.$ = id => document.getElementById(id);
H.E = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
H.norm = d => { const m = String(d || "").match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : ""; };
const dt = d => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = t => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const WK = ["日", "一", "二", "三", "四", "五", "六"];
H.md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
H.wd = d => WK[dt(d).getDay()];
H.monday = d => { const t = dt(d); t.setDate(t.getDate() - (t.getDay() + 6) % 7); return iso(t); };
H.addDays = (d, n) => { const t = dt(d); t.setDate(t.getDate() + n); return iso(t); };
H.grade = c => { const g = { 1: "一", 2: "二", 3: "三", 4: "四", 5: "五", 6: "六" }[String(c || "").trim().charAt(0)]; return g ? g + "年級代表" : "家長代表"; };
// 照片：Drive 分享連結 → 縮圖網址；列表用小圖、點開用大圖；網站內相對路徑（img/xx.jpg）照用
H.photo = u => { const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]+)/); return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w800` : u; };
H.thumb = u => u.replace(/sz=w\d+/, "sz=w400"); H.big = u => u.replace(/sz=w\d+/, "sz=w1600");
H.urls = s => String(s || "").split(/[\s,，]+/).filter(Boolean).map(H.photo);
H.gal = (list, cls) => `<div class="gal ${cls || ""}">${list.map(p => `<a href="${H.E(H.big(p))}"><img src="${H.E(H.thumb(p))}" alt="照片" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>`).join("")}</div>`;
H.chip = s => s == "追蹤中" ? `<span class="chip wait">⏳ 追蹤中</span>` : s == "已回覆" ? `<span class="chip ok">✅ 已回覆</span>` : s == "已結案" ? `<span class="chip done">🏁 已改善／結案</span>` : `<span class="chip in">💡 ${H.E(s)}</span>`;
// ---- 議題：分類、前台三種狀態、時間軸階段 ----
H.CATS = ["食安與衛生", "菜色與份量", "溫度與供餐時間", "特殊飲食／過敏", "制度與流程", "其他"];
H.CAT_ICON = { "食安與衛生": "🧪", "菜色與份量": "🍱", "溫度與供餐時間": "🌡️", "特殊飲食／過敏": "🥜", "制度與流程": "📑", "其他": "📌" };
H.stKey = s => s == "追蹤中" ? "wait" : s == "已結案" ? "done" : "ok";   // 舊資料「已說明」歸在已回覆
H.TL = [["通報", "事件發生與通報經過"], ["查核", "當日與後續查核（廚房／廠商／食材留樣）"], ["說明", "校方與營養師正式說明"], ["改善", "後續預防與改善措施"], ["進度", "進度更新"], ["提報", "家長提報"]];
H.TLN = Object.fromEntries(H.TL);
const hidden = r => /^(否|n|no|隱藏|x)$/i.test(String(r["公開"] || "").trim());
H.semInfo = d => { const y = +d.slice(0, 4), m = +d.slice(5, 7), t = (m >= 8 || m == 1) ? 1 : 2, ay = (m >= 8 ? y : y - 1) - 1911; return { id: ay + "-" + t, name: `${ay}學年度第${t}學期`, t }; };
H.ord = (m, t) => (t == 1 && +m < 8) ? +m + 12 : +m;
const DEF = { 1: ["09", "10", "11", "12", "01"], 2: ["02", "03", "04", "05", "06"] };

// ---- CSV 解析（不依賴外部套件，少一個網路請求）----
H.csv = t => {
  t = t.replace(/^\uFEFF/, ""); const rows = []; let f = "", r = [], q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c == '"') { if (t[i + 1] == '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c == '"') q = true; else if (c == ",") { r.push(f); f = ""; }
    else if (c == "\n" || c == "\r") { if (c == "\r" && t[i + 1] == "\n") i++; r.push(f); f = ""; rows.push(r); r = []; }
    else f += c; }
  if (f !== "" || r.length) { r.push(f); rows.push(r); }
  if (!rows.length) return []; const h = rows[0].map(x => x.trim());
  return rows.slice(1).filter(r => r.some(x => x !== "")).map(r => Object.fromEntries(h.map((k, i) => [k, r[i] == null ? "" : r[i]])));
};
H.fetchCsv = async (url, fresh) => {
  const r = await fetch(url + (url.includes("?") ? "&" : "?") + "t=" + (fresh ? Date.now() : Math.floor(Date.now() / 3e5)));
  if (!r.ok) throw new Error("http " + r.status); return H.csv(await r.text());
};
// 公開資料由 Apps Script 提供（已去識別化：只有年級）。先回傳快取（立刻可顯示），再由 fresh 取得最新資料
H.load = () => {
  let cache = null; try { cache = JSON.parse(localStorage.getItem("dmpa3")); } catch (e) {}
  const fresh = fetch(C.GAS_URL + "?action=public&t=" + Math.floor(Date.now() / 6e4)).then(r => r.json()).then(d => {
    if (d.status !== "success") throw new Error(d.message || "載入失敗");
    const o = { l: d.l, q: d.q }; try { localStorage.setItem("dmpa3", JSON.stringify(o)); } catch (e) {} return o; });
  return { cache, fresh };
};
// 照片縮小（手機端先壓縮再上傳）
// 照片縮小成 JPEG（最長邊 1000px）。電腦版 Chrome／Edge 讀不了 iPhone 的 HEIC，遇到時改用 heic2any 轉檔
const loadImg = b => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = URL.createObjectURL(b); });
const isHeic = f => /hei[cf]/i.test(f.type || "") || /\.hei[cf]$/i.test(f.name || "");
let heicLib = null;
const heicJpeg = async f => { try {
  if (!window.heic2any) await (heicLib = heicLib || new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js"; s.onload = ok; s.onerror = no; document.head.appendChild(s); }));
  const r = await window.heic2any({ blob: f, toType: "image/jpeg", quality: .85 }); return Array.isArray(r) ? r[0] : r; } catch (e) { heicLib = null; return null; } };
H.shrink = async f => {
  let im = await loadImg(f);
  if (!im && isHeic(f)) { const j = await heicJpeg(f); if (j) im = await loadImg(j); }
  if (!im || !im.width) return null;
  const k = Math.min(1, 1000 / Math.max(im.width, im.height)), c = document.createElement("canvas");
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
  const u = c.toDataURL("image/jpeg", .72); return { u, b64: u.split(",")[1] }; };
H.badPics = n => n ? `⚠️ ${n} 張照片讀不到（檔案損壞或格式不支援），請改選 JPG／PNG 再試一次` : "";

// ---- 資料整理 ----
H.build = (lunch, qa) => {
  const M = {}, sem = d => { const i = H.semInfo(d); return M[i.id] || (M[i.id] = { id: i.id, name: i.name, t: i.t, dm: {}, qa: [] }); };
  lunch.filter(r => !hidden(r)).forEach(r => {
    const d = H.norm(r["日期"]); if (!d) return;
    const s = sem(d), x = s.dm[d] || (s.dm[d] = { d, menu: "", msrc: "", mp: [], plat: [], nut: null, ing: [], mi: [], reps: [], ph: [], n: [] });
    const menu = String(r["午餐菜色"] || "").trim(); if (menu && !x.menu) x.menu = menu;
    if (r["菜單來源"] && !x.msrc) x.msrc = r["菜單來源"];
    const js = (k, d) => { try { return r[k] ? JSON.parse(r[k]) : d; } catch (e) { return d; } };
    if (!x.mp.length) x.mp = js("平台照片", []).map(p => Object.assign({}, p, { u: H.picUrl(p.u) }));
    if (!x.plat.length) x.plat = js("平台菜色", []); if (!x.nut) x.nut = js("營養", null); if (!x.ing.length) x.ing = js("食材", []);
    x.mi.push(...H.urls(r["菜單圖片"])); x.ph.push(...H.urls(r["照片連結"]));
    const l = String(r["家代意見反饋"] || "").split("\n").map(v => v.trim()).filter(Boolean);
    if (l.length) x.reps.push({ c: H.grade(r["班級"]), l });
    const a = String(r["營養師回應"] || "").trim(); if (a) x.n.push(a);
  });
  qa.filter(r => !hidden(r)).forEach(r => {
    const d = H.norm(r["日期"]), t = String(r["標題"] || "").trim(); if (!d || !t) return;
    const a = String(r["營養師回覆"] || "").trim();
    const js = (k, v) => { try { return r[k] ? JSON.parse(r[k]) : v; } catch (e) { return v; } };
    const ev = [...H.urls(r["照片連結"]).map(u => ({ u, c: "" })), ...js("佐證", []).map(x => ({ u: H.photo(String(x.u || "")), c: x.c || "" }))].filter(x => x.u);
    sem(d).qa.push({ id: r["ID"] || "", d, t, q: String(r["反映摘要"] || "").trim(), a, s: String(r["狀態"] || "").trim() || (a ? "已回覆" : "追蹤中"), ph: ev.map(x => x.u), ev,
      tags: String(r["分類"] || "").split(",").filter(Boolean), tl: js("時間軸", []), qas: js("問答", []), pin: r["置頂"] == "是", major: r["重大"] == "是", up: r["更新時間"] || "" });
  });
  return Object.values(M).sort((a, b) => a.id < b.id ? -1 : 1).map(s => {
    const days = Object.values(s.dm).sort((a, b) => a.d < b.d ? -1 : 1), set = new Set(DEF[s.t]);
    days.forEach(x => set.add(x.d.slice(5, 7))); s.qa.forEach(x => set.add(x.d.slice(5, 7)));
    return { id: s.id, name: s.name, t: s.t, days, qa: s.qa.sort((a, b) => a.d < b.d ? -1 : 1), months: [...set].sort((a, b) => H.ord(a, s.t) - H.ord(b, s.t)) };
  });
};

// ---- 關鍵字統計（自動、僅供參考）----
const BAD = [["偏鹹", /(?<![不沒])(?:偏|太|稍微|稍|有點|較|很|過)鹹/], ["偏乾／柴", /(?<![不沒])(?:偏|太|稍|有點|較|很|微)(?:乾|柴)|(?<![不沒])柴|咬不動/], ["偏油／油耗", /油耗|油膩|偏油|太油|很油/],
  ["偏苦", /(?<!不|沒有|不會)苦(?!瓜)/], ["腥味", /(?<!不|沒有|不會|無)腥/], ["偏軟爛", /偏軟|過爛|太爛|太軟|軟爛(?!不)/], ["偏涼", /已涼|偏涼|有點涼|是涼的|涼了|冰冷/]];
const GOOD = /好吃|不錯|適中|剛好|入味|鮮甜|好喝|下飯|Q彈|OK|ok|正常/;
H.kw = days => { const bad = {}; let good = 0, total = 0;
  days.forEach(x => x.reps.forEach(r => r.l.forEach(l => { total++; BAD.forEach(([k, re]) => { if (re.test(l)) bad[k] = (bad[k] || 0) + 1; }); if (GOOD.test(l)) good++; })));
  return { bad: Object.entries(bad).sort((a, b) => b[1] - a[1]), good, total }; };

// ---- 燈箱 ----
let lbL = [], lbI = 0, lb;
function show() { lb.querySelector("img").src = lbL[lbI]; lb.querySelector(".p").style.display = lb.querySelector(".n").style.display = lbL.length > 1 ? "" : "none"; }
H.openLb = (list, i) => {
  if (!lb) { lb = document.createElement("div"); lb.id = "lb"; lb.innerHTML = '<img alt=""><button class="x" aria-label="關閉">✕</button><button class="p" aria-label="上一張">‹</button><button class="n" aria-label="下一張">›</button>';
    lb.onclick = e => { const c = e.target.className; if (c == "x" || e.target == lb) lb.classList.remove("on"); else if (c == "p") { lbI = (lbI + lbL.length - 1) % lbL.length; show(); } else if (c == "n") { lbI = (lbI + 1) % lbL.length; show(); } };
    document.body.appendChild(lb); addEventListener("keydown", e => { if (!lb.classList.contains("on")) return; if (e.key == "Escape") lb.classList.remove("on"); if (e.key == "ArrowLeft") lb.querySelector(".p").click(); if (e.key == "ArrowRight") lb.querySelector(".n").click(); }); }
  lbL = list; lbI = i; show(); lb.classList.add("on");
};
document.addEventListener("click", e => { const a = e.target.closest(".gal a"); if (!a) return; e.preventDefault(); const as = [...a.parentNode.querySelectorAll("a")]; H.openLb(as.map(x => x.href), as.indexOf(a)); });

// ---- 教育部校園食材登錄平台（2026/11 依實際回傳格式撰寫；平台允許跨網域讀取）----
H.MOE = "https://fatraceschool.k12ea.gov.tw"; H.SCHOOL_ID = C.SCHOOL_ID || "353606";
H.MOE_PAGE = H.MOE + "/frontend/search.html?school=" + H.SCHOOL_ID;
const SRC_LINK = `<a href="${H.MOE_PAGE}" target="_blank" rel="noopener">教育部校園食材登錄平台</a>`;
H.picUrl = u => { u = String(u || ""); const m = u.match(/\/mnt\/hdb\/.*_(\d+)\.\w*$/); return m ? H.MOE + "/dish/pic/" + m[1] : u; };
// 平台照片載入後檢查：484×476 是平台「無照片」預設圖，壞圖也一併移除
H.moeOk = img => { if (img.naturalWidth == 484 && img.naturalHeight == 476) H.moeErr(img); };
H.moeErr = img => { const a = img.closest("a"), box = img.closest(".moe"); if (a) a.remove(); if (box && !box.querySelector(".gal a")) box.remove(); };
const TYPE_ICON = { "主食": "🍚", "主菜": "🍗", "副菜": "🥚", "蔬菜": "🥬", "湯品": "🍲", "點心": "🍪", "水果": "🍎", "飲品": "🥛" };
// 平台菜色照片（明確標示來源，非家代拍攝）；note=false 時只出圖
H.moeGal = (pics, note) => (pics = [...meatOf(pics), ...vegOf(pics)]).length ? `<div class="moe">${note === false ? "" : `<div class="sec">🏫 平台菜色照片 <span class="src">取自${SRC_LINK}，非家代現場拍攝</span></div>`}<div class="gal moeg">${pics.map(p => `<a href="${H.E(p.u)}"><img src="${H.E(p.u)}" alt="${H.E(p.n)}（平台照片）" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="H.moeOk(this)" onerror="H.moeErr(this)"><span class="cap">${p.v ? "素食・" : ""}${p.t ? H.E(p.t) + "・" : ""}${H.E(p.n)}</span></a>`).join("")}</div></div>` : "";
// 菜單：有平台菜色就依類別列出
const meatOf = a => (a || []).filter(x => !x.v), vegOf = a => (a || []).filter(x => x.v), dishUl = a => `<ul class="dishes">${a.map(d => `<li><span class="dt">${TYPE_ICON[d.t] || "🍴"} ${H.E(d.t || "菜色")}</span>${H.E(d.n)}</li>`).join("")}</ul>`;
H.platMenu = plat => dishUl(meatOf(plat));   // 主菜單只列葷食
const NUT = [["cal", "熱量", "大卡"], ["g", "全穀雜糧", "份"], ["m", "豆魚蛋肉", "份"], ["v", "蔬菜", "份"], ["o", "油脂", "份"], ["k", "乳品", "份"], ["f", "水果", "份"]];
H.nutHtml = n => n ? `<div class="nut">${NUT.filter(([k]) => n[k] > 0).map(([k, l, u]) => `<span class="${k == "cal" ? "cal" : ""}"><b>${k == "cal" ? Math.round(n[k]) : (+n[k]).toFixed(1).replace(/\.0$/, "")}</b> ${u}<small>${l}</small></span>`).join("")}</div>` : "";
const ingBox = ing => ing.length ? `<details class="ing"><summary>🥬 食材與產地 <span class="src">資料來源：${SRC_LINK}</span></summary><ul>${ing.map(d => `<li><b>${H.E(d.n)}</b>：${d.i.map(([a, o, c]) => H.E(a) + (o ? `<small>（${H.E(o)}）</small>` : "") + (c ? `<span class="cert">${H.E(c)}</span>` : "")).join("、")}</li>`).join("")}</ul></details>` : "";
H.ingHtml = ing => ingBox(meatOf(ing));
// 素食菜單：收合在葷食下面，熱量、食材各自列
H.vegHtml = (plat, nut, ing) => { const p = vegOf(plat), n = nut && nut.veg; return p.length ? `<details class="ing veg"><summary>🥗 素食菜單${n && n.cal ? `<span class="src">${Math.round(n.cal)} 大卡</span>` : ""}</summary>${dishUl(p)}${H.nutHtml(n)}${ingBox(vegOf(ing))}</details>` : ""; };
// 由使用者的瀏覽器直接向平台查詢：菜色（含類別、照片）、營養、食材
// 這一批是不是素食
H.isVeg = b => Object.keys(b).some(k => !/Kitchen|School/i.test(k) && /素/.test(String(b[k])) && !/葷/.test(String(b[k])));
H.moeFetch = async (date, withIng = true) => { const log = [];
  const get = async u => { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 9000);
    try { const r = await fetch(H.MOE + u, { headers: { Accept: "application/json" }, signal: ac.signal }); log.push(r.status + " " + u); return await r.json(); }
    catch (e) { throw new Error(e.name == "AbortError" ? "平台回應逾時" : e.message); } finally { clearTimeout(tm); } };
  try {
    const meal = await get(`/offered/meal?KitchenId=all&MenuType=1&period=${date}&SchoolId=${H.SCHOOL_ID}`), bs = (meal && meal.data) || [];
    if (!bs.length) return { dishes: [], nut: null, ing: [], log };
    const nutOf = b => { const nut = {}; if (b) [["TypeGrains", "g"], ["TypeMeatBeans", "m"], ["TypeVegetable", "v"], ["TypeOil", "o"], ["TypeMilk", "k"], ["TypeFruit", "f"], ["Calorie", "cal"]].forEach(([a, k]) => { const v = parseFloat(b[a]); if (!isNaN(v)) nut[k] = v; }); return Object.keys(nut).length ? nut : null; };
    // 葷食、素食是不同批：熱量各算各的，主菜單以葷食為準（素食放在 nut.veg，菜色標 v: 1；和 50-lunch.js 的規則一樣）
    const meat = bs.filter(b => !H.isVeg(b)), veg = bs.filter(H.isVeg); let nut = nutOf(meat[0]); const vn = nutOf(veg[0]); if (vn) (nut = nut || {}).veg = vn;
    const dishes = [];
    for (const b of [...meat, ...veg]) { const v = H.isVeg(b) ? 1 : 0; const ds = ((await get(`/dish?BatchDataId=${encodeURIComponent(b.BatchDataId)}`)).data || []).filter(d => d.DishName && d.DishType && d.DishName != "調味料").sort((a, c) => (a.DishOrder || 0) - (c.DishOrder || 0));
      ds.forEach(d => { if (!dishes.some(x => x.n == String(d.DishName).trim() && x.v == v)) dishes.push({ v, n: String(d.DishName).trim(), t: d.DishType || "", u: d.DishId ? H.MOE + "/dish/pic/" + d.DishId : "", id: String(d.DishId || ""), b: String(b.BatchDataId) }); }); }
    const ing = [];
    if (withIng) await Promise.all(dishes.filter(d => d.id).map(async d => { try {
      const l = ((await get(`/ingredient?BatchDataId=${d.b}&DishId=${d.id}`)).data || []).map(x => [String(x.IngredientName || "").trim(), String(x.IngredientSourceNameList || "").trim(), (x.Certification || []).map(c => c.SourceCertification).filter(Boolean).join("/")]).filter(x => x[0]);
      if (l.length) ing.push({ n: d.n, i: l, v: d.v }); } catch (e) { log.push("食材讀取失敗：" + d.n); } }));
    const at = x => dishes.findIndex(d => d.n == x.n && d.v == x.v); ing.sort((a, b) => at(a) - at(b));
    return { dishes, nut, ing, log };
  } catch (e) { log.push("瀏覽器查詢失敗：" + e.message); return { dishes: [], nut: null, ing: [], log }; } };
// 填寫範本：有平台菜色就依菜名（附類別），否則一般範本
H.dishTpl = menu => { const list = Array.isArray(menu) ? meatOf(menu).map(d => d.t ? `${d.n}（${d.t}）` : d.n) : String(menu || "").split(/[、，,\n]+/).map(s => s.trim()).filter(Boolean);
  return (list.length ? list : ["白飯", "主菜", "副菜", "青菜", "湯"]).map(x => x + "：").join("\n") + "\n整體："; };
// 「插入範本」：內容是空的或仍是上一次的範本就直接取代；有自己寫的內容才先確認
H.putTpl = (ta, tpl) => { const cur = ta.value.trim(); if (cur && cur != (ta.dataset.tpl || "").trim() && !confirm("要用新的範本取代目前已填寫的內容嗎？")) return false;
  ta.value = tpl; ta.dataset.tpl = tpl; ta.focus(); return true; };
H.isTpl = ta => !ta.value.trim() || ta.value.trim() == (ta.dataset.tpl || "").trim();

// 每日卡 / 反映卡（首頁與週報共用）
H.dayCard = x => `<section class="day" id="d-${x.d.slice(5, 7)}${x.d.slice(8, 10)}"><div class="dh"><div class="badge">${H.md(x.d)}<small>週${H.wd(x.d)}</small></div>${x.nut && x.nut.cal ? `<span class="kcal">🔥 ${Math.round(x.nut.cal)} 大卡</span>` : ""}</div>
${x.plat.length ? `<div class="menu">📋 <b>今日菜色</b><span class="src">資料來源：${SRC_LINK}</span>${H.platMenu(x.plat)}${H.nutHtml(x.nut)}${H.ingHtml(x.ing)}${H.vegHtml(x.plat, x.nut, x.ing)}</div>`
  : x.menu ? `<div class="menu">📋 <b>今日菜色</b>　${H.E(x.menu)}${x.msrc == "教育局" ? `<span class="src">資料來源：${SRC_LINK}</span>` : ""}</div>` : ""}${x.mi.length ? H.gal(x.mi, "menus") : ""}
${H.moeGal(x.mp)}${x.ph.length ? `<div class="realbox"><div class="sec">📷 家代現場實拍 <span class="src">由當天試菜的家長代表拍攝（${x.ph.length} 張）</span></div>${H.gal(x.ph, "real")}</div>` : ""}
${x.reps.length ? `<div class="sec">✏️ 代表試菜紀錄</div>` + x.reps.map(r => `<div class="rep"><strong>${H.E(r.c)}</strong><ul>${r.l.map(l => `<li>${H.E(l)}</li>`).join("")}</ul></div>`).join("") : ""}
${x.n.map(n => `<div class="bub"><div class="av">🥗</div><div class="tx"><b>校方／營養師回應</b><br>${H.E(n)}</div></div>`).join("")}</section>`;
// 議題卡：摘要列（燈號、分類、日期、核心問題、最新回覆）＋展開後的時間軸、Q&A、佐證
H.latest = q => q.a || ([...(q.tl || [])].reverse().find(x => x.k == "說明" || x.k == "改善") || {}).t || "";
H.tags = q => (q.tags || []).map(c => `<span class="tag">${H.CAT_ICON[c] || "📌"} ${H.E(c)}</span>`).join("");
H.br = s => H.E(s).replace(/\n/g, "<br>");
H.tlHtml = (tl, major) => { if (!tl || !tl.length) return "";
  const item = x => `<li class="k-${H.E(x.k)}"><span class="tld">${x.d ? H.md(x.d) : ""}</span>${major ? "" : `<b>${H.E(H.TLN[x.k] || x.k)}</b>　`}${H.br(x.t)}</li>`;
  if (!major) return `<div class="sec">🕒 處理時間軸</div><ol class="tl">${tl.map(item).join("")}</ol>`;
  return `<div class="sec">🕒 事件時間軸</div>` + H.TL.map(([k, n], i) => { const xs = tl.filter(x => x.k == k); if (!xs.length && i > 3) return "";
    return `<div class="stage"><div class="sh">${i < 4 ? `<i>${i + 1}</i>` : "•"} ${H.E(n)}</div>${xs.length ? `<ol class="tl">${xs.map(item).join("")}</ol>` : `<p class="mu">尚待更新</p>`}</div>`; }).join(""); };
H.qasHtml = qs => qs && qs.length ? `<div class="sec">❓ 常見問題整理</div><dl class="qas">${qs.map(x => `<dt>Q：${H.E(x.q)}</dt><dd>A：${x.a ? H.br(x.a) : '<span class="mu">尚待校方回覆</span>'}</dd>`).join("")}</dl>` : "";
H.evHtml = ev => ev && ev.length ? `<div class="sec">📎 佐證資料與檢驗紀錄 <span class="src">（${ev.length} 件，已去識別化）</span></div><div class="gal ev">${ev.map(x => `<a href="${H.E(H.big(x.u))}"><img src="${H.E(H.thumb(x.u))}" alt="${H.E(x.c || "佐證照片")}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${x.c ? `<span class="cap">${H.E(x.c)}</span>` : ""}</a>`).join("")}</div>` : "";
H.qaCard = (q, open) => { const last = H.latest(q);
  return `<details class="qi ${H.stKey(q.s)}${q.major ? " major" : ""}"${q.id ? ` id="i-${H.E(q.id)}"` : ""}${open ? " open" : ""}><summary><div class="qh">${H.chip(q.s)}${q.major ? '<span class="chip hot">📣 重大事件</span>' : ""}${H.tags(q)}<span class="d">${H.md(q.d)}${q.up && q.up > q.d ? `・更新 ${H.md(q.up)}` : ""}</span></div>
<b class="qt">${H.E(q.t)}</b>${q.q ? `<p class="qs">${H.E(q.q)}</p>` : ""}${last ? `<p class="ql">💬 <b>最新回覆</b>　${H.E(last)}</p>` : q.s == "追蹤中" ? `<p class="ql mu">⏳ 已轉達學校，尚待回覆</p>` : ""}<span class="more">看完整內容 ▾</span></summary>
<div class="qb">${q.q ? `<div class="ask">✏️ <b>問題描述</b>　${H.br(q.q)}</div>` : ""}${H.tlHtml(q.tl, q.major)}${H.qasHtml(q.qas)}
${q.a ? `<div class="bub"><div class="av">🥗</div><div class="tx"><b>營養師／學校回覆</b><br>${H.br(q.a)}</div></div>` : ""}${H.evHtml(q.ev || (q.ph || []).map(u => ({ u, c: "" })))}</div></details>`; };

})();
