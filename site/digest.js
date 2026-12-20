(function () {
  const $ = (id) => document.getElementById(id);
  const { taipeiToday, days, md, gradeText, store, load, mine, scopeOf, CAT_ORDER } = window.DM;
  window.DM.chrome('digest');
    const today = taipeiToday();
  let grade = store('digestGrade') || 0;
  let data = null;
  const site = location.href.replace(/digest\.html.*$/, '');

  function build() {
    const grades = grade ? [grade] : [];
    const items = data.items.filter((it) => it.ai && it.ai.audience !== 'staff' && mine(it, grades));
    const todo = items.filter((it) => it.ai.audience === 'parent' && it.ai.deadline && days(today, it.ai.deadline) >= 0 && days(today, it.ai.deadline) <= 14)
      .sort((a, b) => a.ai.deadline.localeCompare(b.ai.deadline));
    const news = items.filter((it) => !todo.includes(it) && days(it.posted, today) <= 7);
    const L = [];
    const tag = (it) => '【' + (it.ai.category || '資訊') + '】';
    const cut = (t) => (t.length > 40 ? t.slice(0, 38) + '…' : t);
    const gradeTag = (it) => (it.ai.grades.length ? '（' + gradeText(it.ai.grades) + '）' : '');
    const brief = (it) => (it.ai.summary && it.ai.by !== 'rule' && it.ai.summary.length <= 45 ? '：' + it.ai.summary : '');
    const byCat = (a, b) => (CAT_ORDER.indexOf(a.ai.category) - CAT_ORDER.indexOf(b.ai.category)) || b.posted.localeCompare(a.posted);
    L.push('📮 東門資訊站｜' + md(today) + ' 每週摘要' + (grade ? '（' + gradeText([grade]) + '）' : ''));
    L.push('');
    L.push('⏰ 兩週內要處理（依截止日）');
    if (!todo.length) L.push('・目前沒有');
    todo.forEach((it) => L.push('・' + md(it.ai.deadline) + ' 截止 ' + tag(it) + cut(it.title) + gradeTag(it)));
    const section = (title, list) => {
      L.push('');
      L.push(title);
      if (!list.length) { L.push('・這週沒有新消息'); return; }
      list.sort(byCat).slice(0, 8).forEach((it) => L.push('・' + tag(it) + cut(it.title) + gradeTag(it) + brief(it)));
      if (list.length > 8) L.push('・…還有 ' + (list.length - 8) + ' 則，請看網站');
    };
    section('🤝 家長會消息', news.filter((it) => scopeOf(it) === 'pa'));
    section('🏫 學校公告', news.filter((it) => scopeOf(it) === 'school'));
    L.push('');
    L.push('類型：【報名】【繳費】【回條】要動手，【活動】【會議】看時間，【資訊】參考就好');
    L.push('完整內容與原文連結 👉 ' + site);
    L.push('（摘要由程式整理，請以原文為準）');
    $('out').value = L.join('\n');
    sync();
  }

  function sync() { $('share').href = 'https://line.me/R/share?text=' + encodeURIComponent($('out').value); }

  function chips() {
    const box = $('gradeChips');
    box.replaceChildren();
    ['全校', '一年級', '二年級', '三年級', '四年級', '五年級', '六年級'].forEach((label, v) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = label;
      b.setAttribute('aria-pressed', String(v === grade));
      b.onclick = () => { grade = v; store('digestGrade', v); chips(); build(); };
      box.append(b);
    });
  }

  $('out').addEventListener('input', sync);
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('out').value); $('msg').textContent = '已複製，可以貼到班群了'; }
    catch (e) { $('out').select(); $('msg').textContent = '請長按文字框選取後複製'; }
  };
  chips();
  load().then((d) => { data = d; build(); return window.DM.live(d); }).then((d2) => { if (d2 && d2 !== data) { data = d2; build(); } }).catch(() => { $('msg').textContent = '資料讀取失敗'; });
})();
