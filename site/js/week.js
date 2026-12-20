(() => {
const { $, E, md, wd } = H;
(async () => {
  const { cache, fresh } = H.load(); let d;
  try { d = await fresh; } catch (e) { d = cache; }
  if (!d) { $("rep").innerHTML = '<div class="empty">資料暫時載入失敗，請稍後重新整理 🙏</div>'; return; }
  const sems = H.build(d.l, []), days = sems.flatMap(s => s.days);   // 2.1：議題改看「家代提問週報」
  const last = days.length ? days[days.length - 1].d : new Date().toISOString().slice(0, 10);
  const param = new URLSearchParams(location.search).get("w");
  const k = H.monday(H.norm(param) || last), end = H.addDays(k, 4);
  const D = days.filter(x => H.monday(x.d) == k);
  const photos = D.flatMap(x => x.ph), kw = H.kw(D);
  document.title = `${md(k)}–${md(end)} 營養午餐週報・東門國小家長會`;
  $("nav").innerHTML = `<a href="?w=${H.addDays(k, -7)}">‹ 上一週</a><a href="?w=${H.monday(last)}">本週／最新</a><a href="?w=${H.addDays(k, 7)}">下一週 ›</a><button onclick="DM.printPage()">🖨️ 列印／存成 PDF</button>`;
  let h = `<h1>📄 營養午餐週報 <small>${md(k)}（一）– ${md(end)}（五）</small></h1><p class="mu">東門國小家長會・由家長代表每天試菜記錄，本頁依試算表資料自動產生。</p>`;
  if (!D.length) { $("rep").innerHTML = h + `<div class="empty">🌱 這一週還沒有紀錄</div>`; return; }
  h += `<div class="st"><div><b>${D.length}/5</b>試菜天數</div><div><b>${D.reduce((a, x) => a + x.reps.length, 0)}</b>✏️ 代表回報</div><div><b>${photos.length}</b>📷 照片</div></div>`;
  const NU = D.filter(x => x.nut && x.nut.cal);
  if (NU.length) { const av = k => (NU.reduce((a, x) => a + (+x.nut[k] || 0), 0) / NU.length), f1 = v => (+v || 0).toFixed(1).replace(/\.0$/, "");
    h += `<h2>本週營養份量 <span class="mini">資料來源：教育部校園食材登錄平台</span></h2><div class="tb-w"><table class="tb"><tr><th>日期</th><th>熱量（大卡）</th><th>全穀雜糧</th><th>豆魚蛋肉</th><th>蔬菜</th><th>水果</th><th>乳品</th></tr>${NU.map(x => `<tr><td>${md(x.d)}（${wd(x.d)}）</td><td><b>${Math.round(x.nut.cal)}</b></td><td>${f1(x.nut.g)}</td><td>${f1(x.nut.m)}</td><td>${f1(x.nut.v)}</td><td>${f1(x.nut.f)}</td><td>${f1(x.nut.k)}</td></tr>`).join("")}<tr class="avg"><td>平均</td><td><b>${Math.round(av("cal"))}</b></td><td>${f1(av("g"))}</td><td>${f1(av("m"))}</td><td>${f1(av("v"))}</td><td>${f1(av("f"))}</td><td>${f1(av("k"))}</td></tr></table></div><p class="mini">單位：份（依衛福部每日飲食指南的份量計算），僅統計有平台資料的日子。</p>`; }
  if (kw.total) h += `<h2>本週回饋關鍵字</h2><div class="kw">${kw.bad.length ? kw.bad.map(([n, c]) => `<span>${n} × ${c}</span>`).join("") : `<span class="g">沒有偏鹹、偏乾等負面關鍵字 🎉</span>`}${kw.good ? `<span class="g">好評關鍵字 × ${kw.good}</span>` : ""}</div><p class="mu">依代表文字自動統計，僅供參考；共 ${kw.total} 則評語。</p>`;
  if (D.length) h += `<h2>每日紀錄</h2>` + D.map(H.dayCard).join("");
  $("rep").innerHTML = h;
})();
})();
