(() => {
const C = window.CONFIG, { $, E, md, wd } = H, tok = new URLSearchParams(location.search).get("t") || "";
const MAXPH = 6;
let info = null, pics = [], view = "", drop = {};
const post = async p => { const r = await fetch(C.GAS_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(p) }); return r.json(); };
const ST = { "待審": '<span class="chip wait">⏳ 待幹部審核</span>', "已發布": '<span class="chip ok">✅ 已上線</span>', "退回": '<span class="chip in">↩ 請修改後再送出</span>', "僅記錄": '<span class="chip ok">✅ 已完成</span>' };
const SRC = s => s && s != "家代填報" ? `<span class="mini">（${E(s)}）</span>` : "";
async function load() {
  if (!tok) return $("app").innerHTML = '<div class="empty">請使用幹部提供的個人連結（或掃描 QR Code）開啟這個頁面。</div>';
  try { info = await (await fetch(`${C.GAS_URL}?action=repinfo&t=${encodeURIComponent(tok)}&v=${Date.now()}`)).json(); } catch (e) { return $("app").innerHTML = '<div class="empty">連線失敗，請稍後再試。</div>'; }
  if (info.status !== "success") return $("app").innerHTML = `<div class="empty">${E(info.message)}<br><span class="mini">若是剛換新的 QR Code，請改用最新的那一張。</span></div>`;
  draw();
}
function draw() {
  info.open.forEach(o => o.k = o.d); const subs = (info.subs || []).map((x, i) => ({ k: "s" + i, d: x.d, sub: { c: x.c, n: x.n }, cand: 1, text: "" }));
  const ed = [...info.open.filter(o => !o.locked), ...subs], done = info.open.filter(o => o.locked);
  if (!view) view = ed.length ? "lunch" : "ask";
  const nMine = info.ask ? info.ask.mine.length : 0;
  // 重畫前先記住打到一半的內容（送出試菜時，提問區寫到一半的字不會不見；反過來也一樣）
  const keepV = {}; ["tx", "a-title", "a-text", "a-date"].forEach(k => { if ($(k)) keepV[k] = $(k).value; }); const keepK = $("d") ? $("d").value : "", keepTpl = $("tx") ? $("tx").dataset.tpl || "" : "";
  $("app").innerHTML = `<p class="hello">${E(info.name)} 家長代表，您好 👋<br><span class="mu">今天是 ${md(info.today)}（${wd(info.today)}）</span></p>
<div class="tabs" id="rtabs"><button data-v="lunch" class="${view == "lunch" ? "on" : ""}">🍱 試菜${ed.filter(o => !o.cand).length ? '<span class="badge2">' + ed.filter(o => !o.cand).length + "</span>" : ""}</button><button data-v="ask" class="${view == "ask" ? "on" : ""}">💬 提問</button><button data-v="mine" class="${view == "mine" ? "on" : ""}">📋 我的提問${nMine ? '<span class="badge2">' + nMine + "</span>" : ""}</button></div>
<div id="v-lunch" ${view == "lunch" ? "" : "hidden"}>
${ed.length ? `<section class="f"><h2>填寫試菜紀錄</h2>
${ed.length > 1 || subs.length ? `<label>輪值日期</label><select id="d">${ed.filter(o => !o.cand).map(o => `<option value="${o.k}">${md(o.d)}（${wd(o.d)}）${o.sub ? `｜🤝代 ${E(o.sub.c)} ${E(o.sub.n)}` : ""}${o.s ? "｜" + o.s : ""}</option>`).join("")}${subs.length ? `<optgroup label="🤝 幫忙代班（原輪值的家代臨時不能來）">${subs.map(o => `<option value="${o.k}">${md(o.d)}（${wd(o.d)}）代 ${E(o.sub.c)} ${E(o.sub.n)}</option>`).join("")}</optgroup>` : ""}</select>
${subs.length ? `<p class="mini">臨時幫別人代班試菜，請在上面選「代 ○○」那一項，這樣原本輪值的家代就不會被算成缺填。</p>` : ""}` : `<input type="hidden" id="d" value="${ed[0].k}"><p class="duty">📅 輪值日：<b>${md(ed[0].d)}（${wd(ed[0].d)}）</b>${ed[0].sub ? `　🤝代 ${E(ed[0].sub.c)} ${E(ed[0].sub.n)}` : ""}${ed[0].s ? "　" + (ST[ed[0].s] || "") : ""}</p>`}
<div id="note"></div><div id="menu"></div>
<label>試菜心得</label><button type="button" class="g" id="tpl">✏️ 插入填寫範本</button><span class="mini" id="tplh"></span>
<textarea id="tx" placeholder="依序寫下每道菜的味道、口感、溫度…"></textarea>
<label>📷 現場餐點照片（最多 ${MAXPH} 張，只拍餐點、不要拍到人）</label><input type="file" id="ph" accept="image/*" multiple><div class="th" id="th"></div>
<button id="go">送出給幹部審核</button><div class="msg" id="m"></div>
<p class="mu">送出後由幹部審核才會公開；審核前可再次送出覆蓋。</p></section>`
   : `<div class="empty">🌱 目前沒有需要填寫的輪值日${info.upcoming.length ? `<br>下一次輪值：<b>${info.upcoming.map(d => md(d) + "（" + wd(d) + "）").join("、")}</b>` : ""}</div>`}
${done.length ? `<section class="f"><h2>已完成</h2><ul class="hi">${done.map(o => `<li>${md(o.d)}　${o.sub ? `🤝代 ${E(o.sub.n)}　` : ""}${ST[o.s] || E(o.s)}</li>`).join("")}</ul></section>` : ""}
${ed.length && info.upcoming.length ? `<p class="mini" style="text-align:center">下一次輪值：${info.upcoming.slice(0, 3).map(d => md(d) + "（" + wd(d) + "）").join("、")}</p>` : ""}
${info.history.length ? `<section class="f"><h2>我的歷史紀錄 <small class="mu">（僅供查看）</small></h2>${info.history.map(h => `<details class="hd"><summary>${md(h.d)}（${wd(h.d)}）　${h.sub ? `🤝代 ${E(h.sub)}　` : ""}${ST[h.s] || E(h.s)}${SRC(h.src)}</summary>
${h.note ? `<p class="mini">幹部備註：${E(h.note)}</p>` : ""}<div class="ht">${E(h.text || "（無文字內容）").replace(/\n/g, "<br>")}</div>${h.ph.length ? H.gal(h.ph, "real") : ""}</details>`).join("")}</section>` : ""}
</div>
<div id="v-ask" ${view == "ask" ? "" : "hidden"}>${ASK.html()}</div>
<div id="v-mine" ${view == "mine" ? "" : "hidden"}>${ASK.mineHtml()}</div>`;
  $("rtabs").onclick = e => { const b = e.target.closest("button"); if (!b) return; view = b.dataset.v; [...$("rtabs").children].forEach(x => x.classList.toggle("on", x == b)); ["lunch", "ask", "mine"].forEach(k => $("v-" + k).hidden = k != view); };
  ASK.bind(); if (!drop.ask) ["a-title", "a-text", "a-date"].forEach(k => { if ($(k) && keepV[k]) $(k).value = keepV[k]; });
  const back = !drop.lunch && (keepV.tx || pics.length) ? keepV.tx || "" : null; drop = {};
  if (!ed.length) return;
  const cur = () => ed.find(x => x.k == $("d").value), ta = $("tx");
  const useMenu = () => !!$("um") && $("um").checked && cur().plat && cur().plat.length;
  const tplHint = () => { $("tplh").textContent = useMenu() ? "（依當日平台菜單）" : "（一般範本）"; };
  const showMenu = o => {
    const has = o.plat && o.plat.length;
    $("menu").innerHTML = has ? `<div class="mbox"><b>📋 當日菜單</b><span class="src">資料來源：教育部校園食材登錄平台</span>${H.platMenu(o.plat)}${H.nutHtml(o.nut)}${H.vegHtml(o.plat, o.nut, [])}
${o.pics && o.pics.length ? `<details class="pv"><summary class="mini">看平台菜色照片（${o.pics.length} 張，僅供對照）</summary>${H.moeGal(o.pics, false)}</details>` : ""}
<div class="opts"><label><input type="checkbox" id="um" ${o.useMenu === false ? "" : "checked"}> 帶入平台菜單（前台顯示菜單、營養與食材資訊）</label>
${o.pics && o.pics.length ? `<label><input type="checkbox" id="up" ${o.usePics === false ? "" : "checked"}> 帶入平台菜色照片（會和你拍的照片分開標示）</label>` : ""}</div></div>`
      : `<p class="mini">${o.menuTried ? "（這天的菜單還沒登錄在教育部平台，可以用一般範本）" : "正在查詢教育部平台菜單…"}</p>`;
    tplHint(); if ($("um")) $("um").onchange = () => { tplHint(); if (H.isTpl(ta) && ta.value.trim()) H.putTpl(ta, H.dishTpl(useMenu() ? cur().plat : "")); }; };
  const sync = async () => { const o = cur(); ta.value = o.text || ""; ta.dataset.tpl = ""; showMenu(o);
    $("note").innerHTML = o.note ? `<p class="msg er">幹部備註：${E(o.note)}</p>` : (o.nph ? `<p class="mu">已上傳 ${o.nph} 張照片；要換照片請重新選擇，沒選就保留原照片。</p>` : "");
    if (!(o.plat && o.plat.length) && !o.menuTried) { const r = await H.moeFetch(o.d, true); o.menuTried = true;
      if (r.dishes.length) { o.plat = r.dishes.map(d => ({ n: d.n, t: d.t, v: d.v })); o.pics = r.dishes.filter(d => d.u).map(d => ({ n: d.n, t: d.t, u: d.u, v: d.v })); o.nut = r.nut; o.ing = r.ing; o.local = { dishes: r.dishes.map(d => ({ n: d.n, t: d.t, u: d.u, v: d.v })), nut: r.nut, ing: r.ing }; }
      if (cur() == o) showMenu(o); } };
  if ($("d").tagName == "SELECT") $("d").onchange = sync;
  if (back != null && ed.some(o => o.k == keepK)) $("d").value = keepK; sync();
  if (back != null && ed.some(o => o.k == keepK)) { ta.value = back; ta.dataset.tpl = keepTpl; $("th").innerHTML = pics.map(p => `<img src="${p.u}" alt="">`).join(""); } else pics = [];
  $("tpl").onclick = () => H.putTpl(ta, H.dishTpl(useMenu() ? cur().plat : ""));
  let phBusy = null;
  $("ph").onchange = e => { pics = []; const fs = [...e.target.files]; $("th").innerHTML = '<span class="mini">照片處理中…</span>'; $("m").textContent = "";
    phBusy = (async () => { let bad = 0; for (const f of fs.slice(0, MAXPH)) { const p = await H.shrink(f); if (p) pics.push(p); else bad++; }
      $("m").className = bad ? "msg er" : "msg"; $("m").textContent = [fs.length > MAXPH ? `最多 ${MAXPH} 張，只會上傳前 ${MAXPH} 張` : "", H.badPics(bad)].filter(Boolean).join("；");
      $("th").innerHTML = pics.map(p => `<img src="${p.u}" alt="">`).join(""); phBusy = null; })(); };
  $("go").onclick = async () => {
    const m = $("m"), b = $("go"); if (phBusy) { m.className = "msg"; m.textContent = "照片處理中，請稍等…"; await phBusy; } if (H.isTpl(ta) && ta.value.trim() && !pics.length) { m.className = "msg er"; m.textContent = "範本還沒填寫內容喔"; return; }
    if (!ta.value.trim() && !pics.length) { m.className = "msg er"; m.textContent = "請填寫試菜心得或選照片"; return; }
    b.disabled = true; m.className = "msg"; m.textContent = "送出中…（有照片會比較久）";
    try { const o = cur(), r = await post({ type: "submit", t: tok, date: o.d, sub: o.sub ? o.sub.c : "", text: ta.value.trim(), photos: pics.map(p => p.b64), useMenu: $("um") ? $("um").checked : true, usePics: $("up") ? $("up").checked : true, menu: o.local });
      if (r.status !== "success") throw new Error(r.message); pics = []; drop = { lunch: 1 }; await load(); $("app").insertAdjacentHTML("afterbegin", r.photoFailed ? `<div class="msg er">✅ 文字已送出，但有 ${r.photoFailed} 張照片沒有存進去，請重新選照片再送一次，或告訴幹部。</div>` : '<div class="msg ok">✅ 已送出，等待幹部審核。謝謝您！</div>'); scrollTo(0, 0);
    } catch (e) { m.className = "msg er"; m.textContent = "⚠️ " + (e.message === "Failed to fetch" ? "無法確認是否成功，請稍後重新整理確認，避免重複送出" : e.message); b.disabled = false; }
  };
}
// ---- 向家長會提問（家代提問專區；任何問題都可以，不限午餐）----
const ASK = (() => {
  let sel = { main: "", sub: "" }, media = [], rel = [], editId = "", recent = null;
  const call = (fn, ...a) => window.GAS.call(fn, ...a);
  const A = () => info.ask || { cats: [], mine: [], limit: 5, fileMb: 20 };
  const catBtns = () => A().cats.map(c => `<button type="button" class="pick ${sel.main == c.name ? "on" : ""}" data-main="${E(c.name)}">${E(c.name)}</button>`).join("");
  const subBtns = () => { const c = A().cats.find(x => x.name == sel.main); return c ? c.subs.map(s => `<button type="button" class="pick ${sel.sub == s ? "on" : ""}" data-sub="${E(s)}">${E(s)}</button>`).join("") : ""; };
  const thumb = (m, i) => `<span class="ath">${m.type == "image" && m.id ? `<img src="https://drive.google.com/thumbnail?id=${E(m.id)}&sz=w200" alt="" referrerpolicy="no-referrer">` : `<b>${m.type == "video" ? "影片" : "檔案"}</b><small>${E((m.name || "").slice(0, 14))}</small>`}${i >= 0 ? `<button type="button" data-rm="${i}" aria-label="移除">×</button>` : ""}</span>`;
  const html = () => !info.ask ? '<div class="empty">提問功能暫時無法使用，請稍後再試。</div>' : `<section class="f"><h2 id="ask-h">${editId ? "修改提問" : "向家長會提問"}</h2>
<p class="mini">學校、家長會、午餐、活動、安全…有問題都可以在這裡提問。家長會整理後會回覆您，常見的問題會整理公開在網站的「家代提問」專區（<b>不會出現您的姓名和班級</b>）。孩子身體不適等<b>緊急狀況</b>，請直接聯繫導師或學校。</p>
<label>問題類別</label><div class="picks" id="a-main">${catBtns()}</div>
<div id="a-subw" ${sel.main ? "" : "hidden"}><label>細項 <span class="mini">（選最接近的，不確定可以不選）</span></label><div class="picks" id="a-sub">${subBtns()}</div></div>
<label>標題 <span class="mini">（選填，一句話說明）</span></label><input id="a-title" maxlength="60" placeholder="例如：湯品送到教室時溫度不夠">
<label>想問或想反映的內容</label><textarea id="a-text" placeholder="請描述發生什麼事、什麼時候、哪個年級，以及您想知道或建議的事。請不要寫其他學生的姓名。"></textarea>
<label>相關日期 <span class="mini">（選填）</span></label><input type="date" id="a-date" max="${info.today}">
<label>跟哪一則公告有關 <span class="mini">（選填）</span></label><div id="a-rel"></div><input id="a-relq" type="search" placeholder="搜尋學校公告或家長會布達…"><div class="pickl" id="a-relp" hidden></div>
<label>📎 照片或檔案 <span class="mini">（選填，最多 6 個，每個 ${A().fileMb}MB 以內；PDF、Word、影片都可以。請避免拍到學生正臉）</span></label><input type="file" id="a-files" multiple accept="image/*,video/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx"><div class="athumbs" id="a-th"></div>
<button id="a-go">${editId ? "儲存修改" : "送出提問"}</button>${editId ? '<button class="g" id="a-cancel">不修改，關閉</button>' : ""}<div class="msg" id="a-m"></div>
<p class="mini">提問原文只有家長會幹部看得到。每天最多提問 ${A().limit} 則。</p></section>`;
  const PST = { "家長會確認中": "chip wait", "追蹤中": "chip in", "已回覆": "chip ok", "已結案": "chip ok", "已處理完畢": "chip ok" };
  const mineHtml = () => { const l = (info.ask && info.ask.mine) || [];
    return l.length ? `<section class="f"><h2>我的提問 <small class="mu">（點開看內容、回覆與進度）</small></h2>${l.map((x, i) => `<details class="hd"${i == 0 && ASK.justSent ? " open" : ""}><summary><b>${E(x.title || "（沒有標題）")}</b><br><span class="${PST[x.status] || "chip in"}">${E(x.status)}</span> <span class="mini">${E(String(x.created || "").slice(0, 10))}・${E(x.main)}${x.sub ? "・" + E(x.sub) : ""}</span></summary>
<div class="ht">${E(x.question).replace(/\n/g, "<br>")}</div>${x.media.length ? `<div class="athumbs">${x.media.map(m => thumb(m, -1)).join("")}</div>` : ""}
${x.replies.map(r => `<div class="bub"><div class="av">💬</div><div class="tx"><b>${E(r.by)}回覆</b>（${E(r.at || "")}）<br>${E(r.text).replace(/\n/g, "<br>")}</div></div>`).join("")}
${x.note ? `<p class="msg ok" style="font-size:.9rem">📝 家長會說明：${E(x.note)}</p>` : ""}
${x.publicId ? `<p class="mini"><a href="issues.html#i-${encodeURIComponent(x.publicId)}">👉 在網站上看這個議題${x.publicTitle && x.publicTitle != x.title ? `（${E(x.publicTitle)}）` : ""}</a></p>` : ""}
${x.editable ? `<button class="g" data-edit="${i}">✏️ 修改</button> <button class="g r" data-wd="${E(x.id)}">撤回</button>` : ""}</details>`).join("")}</section>` : '<div class="empty">您還沒有提問過。</div>'; };
  function drawTh() { $("a-th").innerHTML = media.map(thumb).join(""); }
  function drawRel() { $("a-rel").innerHTML = rel.map((r, i) => `<div class="relr">【${E(r.src)}】${E(r.title)} <button type="button" class="g" data-relrm="${i}">移除</button></div>`).join(""); }
  async function searchRel() {
    if (!recent) { try { recent = await call("apiAskRecent", tok); } catch (e) { recent = []; } }
    const q = $("a-relq").value.trim(), l = recent.filter(p => !q || p.title.includes(q)).slice(0, 20), box = $("a-relp");
    box.hidden = false; box.innerHTML = l.map(p => `<button type="button" data-rp="${recent.indexOf(p)}">【${E(p.src)}】${E(p.title)} <span class="mini">${E(p.date || "")}</span></button>`).join("") || '<p class="mini">找不到</p>';
  }
  async function upload(files) {
    for (const f of [...files]) {
      if (media.length >= 6) { $("a-m").textContent = "最多 6 個檔案"; break; }
      if (f.size > A().fileMb * 1048576) { $("a-m").textContent = f.name + " 超過 " + A().fileMb + "MB"; continue; }
      const ph = { id: "", type: /^image/.test(f.type) ? "image" : /^video/.test(f.type) ? "video" : "file", name: "上傳中…" }; media.push(ph); drawTh();
      try {
        let b64;
        if (ph.type == "image" && !/gif$/.test(f.type)) { const p = await H.shrink(f); b64 = p ? p.b64 : null; }
        if (!b64) b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(f); });
        const m = await call("apiAskUpload", tok, f.name, ph.type == "image" && !/gif$/.test(f.type) ? "image/jpeg" : (f.type || "application/octet-stream"), b64);
        media[media.indexOf(ph)] = m;
      } catch (e) { media.splice(media.indexOf(ph), 1); $("a-m").className = "msg er"; $("a-m").textContent = "上傳失敗：" + e.message; }
      drawTh();
    }
  }
  function reset() { sel = { main: "", sub: "" }; media = []; rel = []; editId = ""; }
  function bind() {
    if (!info.ask || !$("a-go")) return;
    const v = $("v-ask");
    v.onclick = async e => { const t = e.target;
      if (t.dataset.main != null) { sel.main = t.dataset.main; sel.sub = ""; $("a-main").innerHTML = catBtns(); $("a-sub").innerHTML = subBtns(); $("a-subw").hidden = false; }
      if (t.dataset.sub != null) { sel.sub = sel.sub == t.dataset.sub ? "" : t.dataset.sub; $("a-sub").innerHTML = subBtns(); }
      if (t.dataset.rm != null) { media.splice(+t.dataset.rm, 1); drawTh(); }
      if (t.dataset.relrm != null) { rel.splice(+t.dataset.relrm, 1); drawRel(); }
      if (t.closest("[data-rp]")) { const p = recent[+t.closest("[data-rp]").dataset.rp]; if (rel.length < 3 && !rel.some(r => r.id == p.id)) rel.push(p); drawRel(); $("a-relp").hidden = true; $("a-relq").value = ""; }
      if (t.id == "a-cancel") { reset(); drop = { ask: 1 }; draw(); }
      if (t.id == "a-go") send(); };
    $("a-relq").oninput = searchRel; $("a-relq").onfocus = searchRel;
    $("a-files").onchange = e => { upload(e.target.files); e.target.value = ""; };
    drawTh(); drawRel();
    $("v-mine").onclick = async e => { const t = e.target;
      if (t.dataset.edit != null) { const x = info.ask.mine[+t.dataset.edit]; editId = x.id; sel = { main: x.main, sub: x.sub }; media = x.media.slice(); rel = [];
        view = "ask"; drop = { ask: 1 }; draw(); $("a-title").value = x.title; $("a-text").value = x.question; scrollTo(0, 0); }
      if (t.dataset.wd && confirm("確定撤回這則提問嗎？")) { try { await call("apiAskWithdraw", tok, t.dataset.wd); await load(); } catch (x) { alert(x.message); } } };
  }
  async function send() {
    const m = $("a-m"), b = $("a-go"), text = $("a-text").value.trim();
    if (!sel.main) { m.className = "msg er"; m.textContent = "請先選問題類別"; return; }
    if (text.length < 5) { m.className = "msg er"; m.textContent = "請多寫一點內容"; return; }
    if (media.some(x => !x.id)) { m.className = "msg er"; m.textContent = "檔案還在上傳，請稍等"; return; }
    b.disabled = true; m.className = "msg"; m.textContent = "送出中…";
    try { await call("apiAskSubmit", tok, { id: editId, main: sel.main, sub: sel.sub, title: $("a-title").value.trim(), question: text, date: $("a-date").value, media, related: rel.map(r => ({ id: r.id, title: r.title, src: r.src, url: r.url })) });
      const was = editId; reset(); drop = { ask: 1 }; view = "mine"; ASK.justSent = true; await load(); ASK.justSent = false;
      $("app").insertAdjacentHTML("afterbegin", `<div class="msg ok">✅ ${was ? "已修改" : "已收到您的提問，家長會會盡快處理，謝謝您！"}可在「📋 我的提問」看進度。</div>`); scrollTo(0, 0);
    } catch (e) { m.className = "msg er"; m.textContent = "⚠️ " + e.message; b.disabled = false; }
  }
  return { html, mineHtml, bind, justSent: false };
})();
load();
})();
