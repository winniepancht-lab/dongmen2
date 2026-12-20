// ======================= 家長提問議題 =======================
// 三種角色：
//   前台（所有家長）：網站的「家長提問」專區，只看公開的議題，沒有提問人姓名、班級
//   中台（家代）：用個人連結（QR Code）提問、看自己提問的進度與回覆
//   後台（幹部）：審核、整理成議題、回覆、關聯公告、合併、統計

// ---------- 通用的工作表讀寫（欄位用標題對應，之後加欄位不會亂掉） ----------
function tbl_(name, cols) {
  var ss = spreadsheet_(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#FFF2DC'); sh.setFrozenRows(1); }
  var c = sh.getLastColumn(), hs = c ? sh.getRange(1, 1, 1, c).getValues()[0].map(function (x) { return String(x).trim(); }) : [];
  cols.forEach(function (k) { if (hs.indexOf(k) < 0) { sh.getRange(1, hs.length + 1).setValue(k).setFontWeight('bold'); hs.push(k); } });
  return { sh: sh, hs: hs };
}
function trows_(t) {
  var n = t.sh.getLastRow();
  if (n < 2) return [];
  return t.sh.getRange(2, 1, n - 1, t.hs.length).getValues().map(function (r, i) {
    var o = { _r: i + 2 }; t.hs.forEach(function (h, j) { o[h] = r[j]; }); return o;
  }).filter(function (o) { return String(o[t.hs[0]]) !== ''; });
}
function tadd_(t, obj) { t.sh.appendRow(t.hs.map(function (h) { return obj[h] === undefined || obj[h] === null ? '' : obj[h]; })); }
function tset_(t, r, obj) {
  var row = t.sh.getRange(r, 1, 1, t.hs.length).getValues()[0];
  t.hs.forEach(function (h, j) { if (obj[h] !== undefined) row[j] = obj[h]; });
  t.sh.getRange(r, 1, 1, t.hs.length).setValues([row]);
}
function jsonOf_(v, d) { try { return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function ymd_(v) { return v ? Utilities.formatDate(new Date(v), 'Asia/Taipei', 'yyyy-MM-dd') : ''; }
function gradeOf_(cls) { var m = String(cls || '').match(/^\s*([1-6])\d{2}/); return m ? Number(m[1]) : ''; }
function issueId_() { return 'Q' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10); }
function catOk_(main, sub) {
  var c = CONFIG.ISSUE_CATS.filter(function (x) { return x.name === main; })[0];
  if (!c) return { main: '其他', sub: '其他' };
  return { main: main, sub: c.subs.indexOf(sub) >= 0 ? sub : '' };
}
function cleanTl_(a) {
  return (a || []).slice(0, 60).map(function (x) { return { d: String(x.d || '').slice(0, 10), k: TL_KINDS.indexOf(x.k) >= 0 ? x.k : '進度', t: String(x.t || '').slice(0, 3000) }; })
    .filter(function (x) { return x.t.trim(); }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
}
function cleanQa_(a) { return (a || []).slice(0, 40).map(function (x) { return { q: String(x.q || '').slice(0, 500), a: String(x.a || '').slice(0, 3000) }; }).filter(function (x) { return x.q.trim(); }); }
function cleanMedia_(a) {
  return (a || []).filter(function (m) { return m && m.id; }).slice(0, 30).map(function (m) {
    return { id: String(m.id), type: ['image', 'video', 'file'].indexOf(m.type) >= 0 ? m.type : 'file', name: String(m.name || '').slice(0, 80), cap: String(m.cap || '').slice(0, 100), pub: !!m.pub, from: m.from || '' };
  });
}
// 公開的進度名稱：家長在前台看到的
function pubStatus_(st) { return st === '已回覆' ? '已回覆' : st === '結案' ? '已結案' : '追蹤中'; }
function isPublic_(r) { return r['公開'] === '是' && !r['合併至'] && r['狀態'] !== '待審核' && r['狀態'] !== '不處理'; }

// 給管理頁的一筆議題（含提問人等私有欄位）
function issueOut_(r) {
  return {
    id: String(r['ID']), created: iso_(r['建立時間']), date: ymd_(r['事件日期']), source: r['來源'] || '',
    asker: String(r['提問人'] || ''), cls: String(r['班級'] || ''), grade: r['年級'] || '',
    main: r['主分類'] || '其他', sub: r['子分類'] || '', title: String(r['標題'] || ''), question: String(r['提問原文'] || ''),
    summary: String(r['公開摘要'] || ''), status: r['狀態'] || '待審核', pub: r['公開'] === '是',
    replies: jsonOf_(r['回覆'], []), related: jsonOf_(r['關聯公告'], []), media: jsonOf_(r['附件'], []),
    mergedTo: String(r['合併至'] || ''), pinned: r['置頂'] === '是', note: String(r['給提問人說明'] || ''),
    firstReply: iso_(r['首次回覆時間']), modified: iso_(r['最後修改']), modifiedBy: String(r['修改者'] || ''), key: String(r['匯入鍵'] || ''),
    tl: jsonOf_(r['時間軸'], []), qa: jsonOf_(r['問答'], []), major: r['重大'] === '是',
  };
}

// ---------- 網站讀取的公開資料：沒有提問人、班級、原文、來源 ----------
function publicIssues_() {
  var rows = trows_(tbl_(ISS_SHEET, ISS_COLS));
  var askCount = {};
  rows.forEach(function (r) { if (r['合併至']) askCount[r['合併至']] = (askCount[r['合併至']] || 0) + 1; });
  return {
    updatedAt: new Date().toISOString(),
    cats: CONFIG.ISSUE_CATS,
    issues: rows.filter(isPublic_).map(function (r) {
      return {
        id: String(r['ID']), date: ymd_(r['事件日期'] || r['建立時間']), created: ymd_(r['建立時間']), updated: ymd_(r['最後修改']),
        main: r['主分類'] || '其他', sub: r['子分類'] || '', title: String(r['標題'] || ''), summary: String(r['公開摘要'] || ''),
        status: pubStatus_(r['狀態']),
        replies: jsonOf_(r['回覆'], []).filter(function (x) { return x && x.text && x.pub !== false; }).map(function (x) { return { by: x.by, text: x.text, at: x.at }; }),
        related: jsonOf_(r['關聯公告'], []),
        media: jsonOf_(r['附件'], []).filter(function (m) { return m && m.id && m.pub; }).map(function (m) { return { id: m.id, type: m.type, name: m.name || '', cap: m.cap || '' }; }),
        tl: cleanTl_(jsonOf_(r['時間軸'], [])), qa: cleanQa_(jsonOf_(r['問答'], [])), major: r['重大'] === '是',
        pinned: r['置頂'] === '是' || r['重大'] === '是', asks: Math.max(1, Number(r['反映人數']) || 1) + (askCount[r['ID']] || 0),
      };
    }),
  };
}

// 試菜紀錄頁、週報要顯示的「家長反映與校方回覆」：公開的午餐與食安議題，轉成舊試菜網的格式
function lunchQa_() {
  var back = { '溫度與供餐': '溫度與供餐時間', '廠商與合約': '制度與流程' };
  return publicIssues_().issues.filter(function (x) { return x.main === '午餐與食安'; }).map(function (x) {
    var last = x.replies[x.replies.length - 1];
    return { 'ID': x.id, '日期': x.date, '標題': x.title, '反映摘要': x.summary,
      '營養師回覆': last ? (last.by && last.by !== '營養師' ? last.by + '：' : '') + last.text : '',
      '狀態': x.status, '照片連結': '', '分類': back[x.sub] || x.sub || '其他',
      '時間軸': JSON.stringify(x.tl.map(function (t) { return { d: t.d, k: t.k === '提問' ? '提報' : t.k, t: t.t }; })), '問答': JSON.stringify(x.qa),
      '佐證': JSON.stringify(x.media.filter(function (m) { return m.type === 'image'; }).map(function (m) { return { u: 'https://drive.google.com/thumbnail?id=' + m.id + '&sz=w800', c: m.cap || '' }; })),
      '置頂': x.pinned ? '是' : '', '重大': x.major ? '是' : '', '更新時間': x.updated };
  });
}

// ======================= 中台：家代個人連結 =======================
function repByToken_(t) {
  t = String(t || '');
  if (t.length < 16) return null;
  var rt = tbl_(ROSTER_SHEET, ROSTER_COLS);
  return trows_(rt).filter(function (r) { return r['Token'] === t && r['啟用'] !== '否'; })[0] || null;
}
function needRep_(t) { var r = repByToken_(t); if (!r) throw new Error('連結已失效，請向家長會索取新的提問連結'); return r; }

function askView_(r) {
  var o = issueOut_(r), parent = null;
  if (o.mergedTo) {
    parent = trows_(tbl_(ISS_SHEET, ISS_COLS)).filter(function (x) { return String(x['ID']) === o.mergedTo; })[0];
  }
  var src = parent || r, pub = isPublic_(src);
  var st = o.status === '待審核' ? '家長會確認中' : o.status === '不處理' ? '已處理完畢' : (parent ? pubStatus_(parent['狀態']) : pubStatus_(o.status));
  return {
    id: o.id, created: o.created, main: o.main, sub: o.sub, title: o.title, question: o.question, media: o.media,
    status: st, editable: o.status === '待審核' && !o.mergedTo, note: o.note,
    replies: jsonOf_(src['回覆'], []).filter(function (x) { return x && x.text && x.pub !== false; }),
    publicId: pub ? String(src['ID']) : '', publicTitle: pub ? String(src['標題'] || '') : '',
  };
}

function apiAskInfo(t) {
  var rep = needRep_(t);
  var mine = trows_(tbl_(ISS_SHEET, ISS_COLS)).filter(function (r) { return r['提問人'] === rep['姓名'] && r['來源'] === '家代提問'; })
    .sort(function (a, b) { return new Date(b['建立時間']) - new Date(a['建立時間']); }).slice(0, 50).map(askView_);
  return { name: rep['姓名'], cls: String(rep['班級'] || ''), cats: CONFIG.ISSUE_CATS, mine: mine, siteUrl: CONFIG.SITE_URL, fileMb: CONFIG.ASK_FILE_MB, limit: CONFIG.ASK_DAILY_LIMIT };
}

function apiAskUpload(t, name, mime, base64) {
  needRep_(t);
  var bytes = Utilities.base64Decode(base64);
  if (bytes.length > CONFIG.ASK_FILE_MB * 1024 * 1024) throw new Error('檔案超過 ' + CONFIG.ASK_FILE_MB + 'MB');
  var f = folder_().createFile(Utilities.newBlob(bytes, mime, String(name).slice(0, 80)));
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { id: f.getId(), type: /^image\//.test(mime) ? 'image' : /^video\//.test(mime) ? 'video' : 'file', name: String(name).slice(0, 80), pub: false };
}

function apiAskSubmit(t, d) {
  var rep = needRep_(t);
  var text = String(d.question || '').trim();
  if (text.length < 5) throw new Error('請多寫一點內容');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), all = trows_(it), today = ymd_(new Date());
    if (d.id) {
      var r = all.filter(function (x) { return String(x['ID']) === String(d.id) && x['提問人'] === rep['姓名']; })[0];
      if (!r) throw new Error('找不到這則提問');
      if (r['狀態'] !== '待審核') throw new Error('家長會已經開始處理，無法再修改；有補充請另外提問');
      var c0 = catOk_(d.main, d.sub);
      tset_(it, r._r, { '主分類': c0.main, '子分類': c0.sub, '標題': String(d.title || '').slice(0, 60), '提問原文': text.slice(0, 4000), '事件日期': d.date ? new Date(d.date + 'T00:00:00+08:00') : '', '附件': JSON.stringify((d.media || []).slice(0, 6)), '關聯公告': JSON.stringify((d.related || []).slice(0, 3)), '最後修改': new Date(), '修改者': rep['姓名'] });
      log_(rep['姓名'], '家代修改提問', d.id, d.title || text.slice(0, 30));
      return { id: d.id };
    }
    var n = all.filter(function (x) { return x['提問人'] === rep['姓名'] && ymd_(x['建立時間']) === today && x['來源'] === '家代提問'; }).length;
    if (n >= CONFIG.ASK_DAILY_LIMIT) throw new Error('今天已經提問 ' + n + ' 則，明天再來，或直接聯絡家長會');
    var c = catOk_(d.main, d.sub), id = issueId_();
    tadd_(it, {
      'ID': id, '建立時間': new Date(), '事件日期': d.date ? new Date(d.date + 'T00:00:00+08:00') : '', '來源': '家代提問', '提問人': rep['姓名'],
      '班級': String(rep['班級'] || ''), '年級': rep['年級'] || gradeOf_(rep['班級']), '主分類': c.main, '子分類': c.sub,
      '標題': String(d.title || '').slice(0, 60), '提問原文': text.slice(0, 4000), '公開摘要': '', '狀態': '待審核', '公開': '否',
      '回覆': '[]', '關聯公告': JSON.stringify((d.related || []).slice(0, 3)), '附件': JSON.stringify((d.media || []).slice(0, 6)),
      '最後修改': new Date(), '修改者': rep['姓名'],
    });
    var rt = tbl_(ROSTER_SHEET, ROSTER_COLS);
    tset_(rt, rep._r, { '最後使用': new Date() });
    log_(rep['姓名'], '家代提問', id, d.title || text.slice(0, 30));
    return { id: id };
  } finally { lock.releaseLock(); }
}

function apiAskWithdraw(t, id) {
  var rep = needRep_(t);
  var it = tbl_(ISS_SHEET, ISS_COLS);
  var r = trows_(it).filter(function (x) { return String(x['ID']) === String(id) && x['提問人'] === rep['姓名']; })[0];
  if (!r) throw new Error('找不到這則提問');
  if (r['狀態'] !== '待審核') throw new Error('家長會已經開始處理，無法撤回');
  archiveIssue_(it, r, rep['姓名'] + '（家代撤回）');
  log_(rep['姓名'], '家代撤回提問', id, r['標題'] || String(r['提問原文']).slice(0, 30));
  return true;
}

// 最近的公告標題，讓家代提問時可以選「跟哪一則公告有關」
function apiAskRecent(t) {
  needRep_(t);
  return recentPosts_();
}
function apiPosts(pin) {
  checkPin_(pin);
  return recentPosts_();
}
function recentPosts_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('recentPosts');
  if (hit) return JSON.parse(hit);
  var out = [];
  try {
    var res = UrlFetchApp.fetch(CONFIG.SITE_URL + 'data/items.json', { muteHttpExceptions: true });
    if (res.getResponseCode() === 200) {
      out = (JSON.parse(res.getContentText()).items || []).filter(function (x) { return x.ai && x.ai.audience !== 'staff'; }).slice(0, 80)
        .map(function (x) { return { id: x.id, title: x.title, src: x.source === 'school' ? '學校' : '家長會', date: x.posted, url: x.url || '' }; });
    }
  } catch (e) {}
  cache.put('recentPosts', JSON.stringify(out), 600);
  return out;
}

// ======================= 後台：議題管理 =======================
function apiIssueList(pin) {
  checkPin_(pin);
  var rows = trows_(tbl_(ISS_SHEET, ISS_COLS)).map(issueOut_);
  var del = spreadsheet_().getSheetByName(ISS_DEL_SHEET), deleted = [];
  if (del) deleted = trows_(tbl_(ISS_DEL_SHEET, ISS_COLS.concat(['刪除時間', '刪除者']))).map(function (r) { var o = issueOut_(r); o.deleted = true; o.status = '已刪除'; o.modified = iso_(r['刪除時間']); o.modifiedBy = String(r['刪除者'] || ''); return o; });
  return { issues: rows.concat(deleted), cats: CONFIG.ISSUE_CATS, statuses: CONFIG.ISSUE_STATUS, replyBy: CONFIG.REPLY_BY, semester: CONFIG.SEMESTER_START };
}

function apiIssueSave(pin, d, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), c = catOk_(d.main, d.sub);
    var replies = (d.replies || []).filter(function (x) { return x && String(x.text || '').trim(); }).map(function (x) {
      return { by: CONFIG.REPLY_BY.indexOf(x.by) >= 0 ? x.by : '其他', text: String(x.text).trim().slice(0, 4000), at: x.at || ymd_(new Date()), src: x.src || '後台', pub: x.pub !== false };
    });
    var status = CONFIG.ISSUE_STATUS.indexOf(d.status) >= 0 ? d.status : '處理中';
    if (replies.length && (status === '處理中' || status === '已轉達' || status === '待審核')) status = '已回覆';
    var v = {
      '事件日期': d.date ? new Date(d.date + 'T00:00:00+08:00') : '', '主分類': c.main, '子分類': c.sub,
      '標題': String(d.title || '').trim().slice(0, 80), '公開摘要': String(d.summary || '').trim().slice(0, 2000), '狀態': status,
      '公開': d.pub ? '是' : '否', '回覆': JSON.stringify(replies), '關聯公告': JSON.stringify((d.related || []).slice(0, 8)),
      '附件': JSON.stringify(cleanMedia_(d.media)), '置頂': d.pinned ? '是' : '', '給提問人說明': String(d.note || '').slice(0, 1000),
      '時間軸': JSON.stringify(cleanTl_(d.tl)), '問答': JSON.stringify(cleanQa_(d.qa)), '重大': d.major ? '是' : '',
      '最後修改': new Date(), '修改者': String(who || '').slice(0, 20),
    };
    if (d.pub && !v['標題']) throw new Error('公開前請填標題');
    if (d.pub && !v['公開摘要']) throw new Error('公開前請寫公開摘要（不要放提問人姓名、班級）');
    var id = d.id;
    if (id) {
      var r = trows_(it).filter(function (x) { return String(x['ID']) === String(id); })[0];
      if (!r) throw new Error('找不到這則議題');
      if (replies.length && !r['首次回覆時間']) v['首次回覆時間'] = new Date();
      if (d.question !== undefined && r['來源'] !== '家代提問') v['提問原文'] = String(d.question).slice(0, 4000);
      if (d.asker !== undefined && r['來源'] !== '家代提問') { v['提問人'] = String(d.asker || '').slice(0, 30); v['班級'] = String(d.cls || ''); v['年級'] = gradeOf_(d.cls); }
      tset_(it, r._r, v);
      log_(who, '修改議題（' + status + (d.pub ? '・公開' : '') + '）', id, v['標題'] || String(r['提問原文']).slice(0, 30));
    } else {
      id = issueId_();
      v['ID'] = id; v['建立時間'] = new Date(); v['來源'] = d.source || '幹部新增'; v['提問原文'] = String(d.question || '').slice(0, 4000);
      v['提問人'] = String(d.asker || '').slice(0, 30); v['班級'] = String(d.cls || ''); v['年級'] = gradeOf_(d.cls);
      if (replies.length) v['首次回覆時間'] = new Date();
      tadd_(it, v);
      log_(who, '新增議題（' + status + '）', id, v['標題'] || v['提問原文'].slice(0, 30));
    }
  } finally { lock.releaseLock(); }
  return { id: id, instant: d.pub ? triggerSite_() : false };
}

// 快速動作：公開／不公開、改進度、合併、取消合併、不處理（結案）、刪除、還原
function apiIssueAction(pin, id, action, who, extra) {
  checkPin_(pin);
  extra = extra || {};
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), all = trows_(it);
    var r = all.filter(function (x) { return String(x['ID']) === String(id); })[0];
    if (action === 'restore') return restoreIssue_(id, who);
    if (!r) throw new Error('找不到這則議題');
    var now = new Date(), title = r['標題'] || String(r['提問原文']).slice(0, 30), patch = { '最後修改': now, '修改者': String(who || '').slice(0, 20) };
    if (action === 'publish') {
      if (!r['標題'] || !r['公開摘要']) throw new Error('請先按「編輯」填好標題與公開摘要');
      patch['公開'] = '是'; if (r['狀態'] === '待審核') patch['狀態'] = '處理中';
    } else if (action === 'unpublish') patch['公開'] = '否';
    else if (action === 'status') {
      if (CONFIG.ISSUE_STATUS.indexOf(extra.status) < 0) throw new Error('進度不對');
      patch['狀態'] = extra.status;
    } else if (action === 'reject') {
      patch['狀態'] = '不處理'; patch['公開'] = '否'; patch['給提問人說明'] = String(extra.note || '').slice(0, 1000);
    } else if (action === 'merge') {
      var p = all.filter(function (x) { return String(x['ID']) === String(extra.into); })[0];
      if (!p || String(p['ID']) === String(id)) throw new Error('請選另一則議題');
      if (p['合併至']) throw new Error('那一則已經併入別的議題，請選主議題');
      patch['合併至'] = String(p['ID']); patch['公開'] = '否'; if (r['狀態'] === '待審核') patch['狀態'] = '處理中';
      all.filter(function (x) { return String(x['合併至']) === String(id); }).forEach(function (c) { tset_(it, c._r, { '合併至': String(p['ID']) }); });
      tset_(it, p._r, { '最後修改': now, '修改者': patch['修改者'] });
    } else if (action === 'unmerge') patch['合併至'] = '';
    else if (action === 'delete') {
      all.filter(function (x) { return String(x['合併至']) === String(id); }).forEach(function (c) { tset_(it, c._r, { '合併至': '', '狀態': '結案', '公開': '否' }); });
      archiveIssue_(it, r, who);
      log_(who, '刪除議題', id, title);
      return { instant: triggerSite_() };
    } else throw new Error('不認得的動作');
    tset_(it, r._r, patch);
    log_(who, { publish: '公開議題', unpublish: '取消公開', status: '進度改為' + extra.status, reject: '不處理（結案）', merge: '併入 ' + extra.into, unmerge: '取消合併' }[action], id, title);
  } finally { lock.releaseLock(); }
  return { instant: triggerSite_() };
}

function archiveIssue_(it, r, who) {
  var del = tbl_(ISS_DEL_SHEET, ISS_COLS.concat(['刪除時間', '刪除者']));
  var o = {}; it.hs.forEach(function (h) { o[h] = r[h]; }); o['刪除時間'] = new Date(); o['刪除者'] = String(who || '').slice(0, 30);
  tadd_(del, o);
  it.sh.deleteRow(r._r);
}
function restoreIssue_(id, who) {
  var del = tbl_(ISS_DEL_SHEET, ISS_COLS.concat(['刪除時間', '刪除者'])), r = trows_(del).filter(function (x) { return String(x['ID']) === String(id); })[0];
  if (!r) throw new Error('找不到已刪除的這則');
  var it = tbl_(ISS_SHEET, ISS_COLS), o = {};
  ISS_COLS.forEach(function (h) { o[h] = r[h]; });
  o['公開'] = '否'; o['最後修改'] = new Date(); o['修改者'] = String(who || '').slice(0, 20);
  tadd_(it, o); del.sh.deleteRow(r._r);
  log_(who, '還原議題（不公開）', id, r['標題'] || '');
  return { instant: false };
}

// LINE 對話匯入的提問（分析在手機上完成，只送來勾選的；姓名已遮蔽）
// 家代群對話匯入：新增議題（可直接上架），或補充到既有議題（加回覆與時間軸）
function apiIssueImport(pin, list, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var added = 0, merged = 0, updated = 0, skipped = 0;
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), all = trows_(it), keys = {}, byId = {};
    all.forEach(function (r) { if (r['匯入鍵']) keys[r['匯入鍵']] = 1; byId[r['ID']] = r; });
    var st = function (s) { return CONFIG.ISSUE_STATUS.indexOf(s) >= 0 && s !== '待審核' ? s : ''; };
    (list || []).slice(0, 200).forEach(function (a) {
      if (!a.key || keys[a.key]) { skipped++; return; }
      keys[a.key] = 1;
      var day = new Date(a.ts), ds = ymd_(day);
      var replies = (a.replies || []).filter(function (x) { return x && String(x.text || '').trim(); }).map(function (x) { return { by: CONFIG.REPLY_BY.indexOf(x.by) >= 0 ? x.by : '家長會', text: String(x.text).slice(0, 4000), at: x.at || ds, src: 'LINE匯入', pub: true }; });
      var old = a.into ? byId[a.into] : null;
      if (old) {   // 補充到既有議題
        var tl = jsonOf_(old['時間軸'], []);
        if (String(a.summary || '').trim()) tl.push({ d: ds, k: '提問', t: String(a.summary).slice(0, 3000) });
        replies.forEach(function (r) { tl.push({ d: r.at, k: '說明', t: r.by + '：' + r.text.slice(0, 3000) }); });
        var v = { '時間軸': JSON.stringify(cleanTl_(tl)), '回覆': JSON.stringify(jsonOf_(old['回覆'], []).concat(replies)), '反映人數': Number(old['反映人數'] || 1) + Number(a.asks || 1),
          '最後修改': new Date(), '修改者': String(who || '').slice(0, 20) };
        if (st(a.status)) v['狀態'] = st(a.status);
        if (replies.length && !old['首次回覆時間']) v['首次回覆時間'] = day;
        tset_(it, old._r, v); updated++;
        return;
      }
      var c = catOk_(a.main, a.sub), pub = !!a.pub && String(a.title || '').trim() && String(a.summary || '').trim();
      var v2 = { 'ID': issueId_() + added, '建立時間': day, '事件日期': day, '來源': 'LINE匯入', '提問人': String(a.asker || '').slice(0, 30),
        '班級': String(a.cls || ''), '年級': gradeOf_(a.cls), '主分類': c.main, '子分類': c.sub, '標題': String(a.title || '').slice(0, 80),
        '提問原文': String(a.question || '').slice(0, 4000), '公開摘要': String(a.summary || '').slice(0, 2000), '狀態': st(a.status) || (replies.length ? '已回覆' : '處理中'),
        '公開': pub ? '是' : '否', '回覆': JSON.stringify(replies), '關聯公告': '[]', '附件': '[]', '合併至': a.mergeInto || '', '反映人數': Math.max(1, Number(a.asks) || 1),
        '首次回覆時間': replies.length ? new Date(a.replyTs || a.ts) : '', '最後修改': new Date(), '修改者': String(who || '').slice(0, 20), '匯入鍵': a.key };
      tadd_(it, v2);
      if (a.mergeInto) merged++; else added++;
    });
    if (added + merged + updated) log_(who, '家代群對話匯入：新增 ' + added + ' 則、補充 ' + updated + ' 則', '', '');
  } finally { lock.releaseLock(); }
  return { added: added, merged: merged, updated: updated, skipped: skipped };
}

// 家代改名時，提問人一起改（試菜後台改名會呼叫）
function renameAsker_(oldName, name, cls) {
  var it = tbl_(ISS_SHEET, ISS_COLS);
  trows_(it).forEach(function (x) { if (x['提問人'] === oldName) tset_(it, x._r, { '提問人': name, '班級': cls, '年級': gradeOf_(cls) }); });
}

// 舊試菜網備份裡的議題 → 家長提問（午餐與食安）。照片、圖說、隱藏、時間軸、Q&A、重大事件、合併、家代提報都保留
function importLunchIssues_(list, who) {
  var it = tbl_(ISS_SHEET, ISS_COLS), keys = {}, n = 0;
  trows_(it).forEach(function (r) { if (r['匯入鍵']) keys[r['匯入鍵']] = r; });
  var sub = { '食安與衛生': '食安與衛生', '菜色與份量': '菜色與份量', '溫度與供餐時間': '溫度與供餐', '特殊飲食／過敏': '特殊飲食／過敏', '制度與流程': '廠商與合約' };
  var prog = function (r) {
    var p = r['進度']; if (['待查證', '已轉達', '已回覆', '持續追蹤', '結案'].indexOf(p) < 0) p = r['狀態'] === '追蹤中' ? '已轉達' : r['狀態'] === '已結案' ? '結案' : r['狀態'] ? '已回覆' : '待查證';
    return p;
  };
  // 1.x 用「試菜網議題搬移」搬過的議題 ID 不同：合併對照用實際的 ID
  var idOf = function (x) { var old = keys['lunch:' + x]; return old ? String(old['ID']) : 'L' + String(x).replace(/[^\w]/g, ''); };
  var day = function (v) { var m = String(v || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? new Date(m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) + 'T12:00:00+08:00') : ''; };
  var fileId = function (u) { var m = String(u || '').match(/[?&]id=([\w-]{20,})|\/d\/([\w-]{20,})/); return m ? (m[1] || m[2]) : ''; };
  list.forEach(function (r) {
    if (!r || !r['ID']) return;
    var key = 'lunch:' + r['ID'], had = keys[key];
    var p = prog(r), rep = r['來源'] === '家代提報', orig = jsonOf_(r['原始提報'], null);
    var st = p === '待查證' ? (rep ? '待審核' : '處理中') : p === '持續追蹤' ? '處理中' : p;
    var pub = r['公開'] !== '否' && !r['合併至'] && p !== '待查證';
    var cats = String(r['分類'] || '').split(',').filter(Boolean);
    var ev = String(r['照片連結'] || '').split(',').filter(Boolean).map(function (u) { return { u: u, c: '' }; }).concat(jsonOf_(r['佐證'], []));
    var media = ev.map(function (e) { var id = fileId(e.u); return id ? { id: id, type: 'image', name: '', cap: String(e.c || ''), pub: !e.h, from: e.f === '家代' ? 'rep' : '' } : null; }).filter(Boolean);
    var reply = String(r['回覆'] || '').trim(), upd = day(r['更新時間']) || day(r['日期']);
    if (had) {
      // 已經搬過（1.x 只搬了文字）：補上照片、時間軸、Q&A、重大事件、提問人等，不動幹部後來改過的標題摘要回覆
      if (had === true) return;
      var fill = {};
      if (!jsonOf_(had['附件'], []).length && media.length) fill['附件'] = JSON.stringify(media);
      if (!jsonOf_(had['時間軸'], []).length) fill['時間軸'] = JSON.stringify(cleanTl_(jsonOf_(r['時間軸'], []).map(function (x) { return { d: x.d, k: x.k === '提報' ? '提問' : x.k, t: x.t }; })));
      if (!jsonOf_(had['問答'], []).length) fill['問答'] = JSON.stringify(cleanQa_(jsonOf_(r['問答'], [])));
      if (r['重大'] === '是') fill['重大'] = '是';
      if (!had['提問人'] && r['提報人']) { fill['提問人'] = String(r['提報人']); fill['班級'] = String(r['班級'] || ''); fill['年級'] = gradeOf_(r['班級']); }
      if (!had['子分類'] && sub[cats[0]]) fill['子分類'] = sub[cats[0]];
      if (r['合併至'] && !had['合併至']) { fill['合併至'] = idOf(r['合併至']); fill['公開'] = '否'; }
      if (!had['給提問人說明'] && r['處理說明']) fill['給提問人說明'] = String(r['處理說明']);
      if (Object.keys(fill).length) { fill['最後修改'] = new Date(); fill['修改者'] = String(who || '').slice(0, 20); tset_(it, had._r, fill); n++; }
      keys[key] = true;
      return;
    }
    keys[key] = true;
    tadd_(it, {
      'ID': idOf(r['ID']), '建立時間': day(r['建立時間']) || day(r['日期']) || new Date(), '事件日期': day(r['日期']),
      '來源': rep ? '家代提問' : '試菜網' + (r['來源'] && r['來源'] !== '幹部' ? '・' + r['來源'] : ''), '提問人': String(r['提報人'] || ''), '班級': String(r['班級'] || ''), '年級': gradeOf_(r['班級']),
      '主分類': '午餐與食安', '子分類': sub[cats[0]] || '', '標題': String(r['標題'] || ''), '提問原文': orig ? String(orig.text || '') : String(r['摘要'] || ''),
      '公開摘要': String(r['摘要'] || ''), '狀態': st, '公開': pub ? '是' : '否',
      '回覆': JSON.stringify(reply ? [{ by: '營養師', text: reply, at: upd ? ymd_(upd) : '', src: '試菜網', pub: true }] : []),
      '關聯公告': '[]', '附件': JSON.stringify(media), '合併至': r['合併至'] ? idOf(r['合併至']) : '', '置頂': r['置頂'] === '是' ? '是' : '',
      '給提問人說明': String(r['處理說明'] || ''), '首次回覆時間': reply ? upd : '', '最後修改': new Date(), '修改者': String(who || '').slice(0, 20), '匯入鍵': key,
      '時間軸': JSON.stringify(cleanTl_(jsonOf_(r['時間軸'], []).map(function (x) { return { d: x.d, k: x.k === '提報' ? '提問' : x.k, t: x.t }; }))),
      '問答': JSON.stringify(cleanQa_(jsonOf_(r['問答'], []))), '重大': r['重大'] === '是' ? '是' : '',
    });
    n++;
  });
  if (n) log_(who, '從試菜網備份搬入議題 ' + n + ' 則', '', '');
  return n;
}

// （舊版）試菜網的公開議題一次搬過來。2.0 起改用「試菜 → 設定 → 從舊試菜網搬資料」整份搬，這裡保留給還沒搬的人
function apiLunchImport(pin, who) {
  checkPin_(pin);
  var res = UrlFetchApp.fetch(CONFIG.LUNCH_GAS_URL + '?action=public', { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('試菜網讀取失敗（' + res.getResponseCode() + '）');
  var q = (JSON.parse(res.getContentText()).q || []);
  var map = { '食安與衛生': '食安與衛生', '菜色與份量': '菜色與份量', '溫度與供餐時間': '溫度與供餐', '特殊飲食／過敏': '特殊飲食／過敏', '制度與流程': '廠商與合約' };
  var stMap = { '追蹤中': '處理中', '已回覆': '已回覆', '已改善結案': '結案' };
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var added = 0, skipped = 0;
  try {
    var it = tbl_(ISS_SHEET, ISS_COLS), keys = {};
    trows_(it).forEach(function (r) { if (r['匯入鍵']) keys[r['匯入鍵']] = 1; });
    q.forEach(function (x) {
      var key = 'lunch:' + x['ID'];
      if (keys[key]) { skipped++; return; }
      var cat = String(x['分類'] || '').split(/[,，、]/)[0];
      var reply = String(x['營養師回覆'] || '').trim();
      var media = jsonOf_(x['佐證'], []).map(function (p) { var m = String(p.u || '').match(/[-\w]{25,}/); return m ? { id: m[0], type: 'image', name: p.c || '', pub: true } : null; }).filter(Boolean);
      tadd_(it, { 'ID': issueId_() + added, '建立時間': x['日期'] ? new Date(x['日期'] + 'T12:00:00+08:00') : new Date(), '事件日期': x['日期'] ? new Date(x['日期'] + 'T12:00:00+08:00') : '',
        '來源': '試菜網匯入', '主分類': '午餐與食安', '子分類': map[cat] || '', '標題': x['標題'] || '', '提問原文': x['反映摘要'] || '', '公開摘要': x['反映摘要'] || '',
        '狀態': stMap[x['狀態']] || '處理中', '公開': '是', '回覆': JSON.stringify(reply ? [{ by: '營養師', text: reply, at: x['更新時間'] || x['日期'] || '', src: '試菜網', pub: true }] : []),
        '關聯公告': '[]', '附件': JSON.stringify(media), '置頂': x['置頂'] === '是' ? '是' : '', '首次回覆時間': reply ? (x['更新時間'] ? new Date(String(x['更新時間']).slice(0, 10) + 'T12:00:00+08:00') : (x['日期'] ? new Date(x['日期'] + 'T12:00:00+08:00') : new Date())) : '',
        '最後修改': new Date(), '修改者': String(who || '').slice(0, 20), '匯入鍵': key });
      added++;
    });
    if (added) log_(who, '從試菜網匯入議題 ' + added + ' 則', '', '');
  } finally { lock.releaseLock(); }
  return { added: added, skipped: skipped, instant: added ? triggerSite_() : false };
}

// ======================= 後台：家代名冊與個人連結 =======================
function apiRoster(pin) {
  checkPin_(pin);
  var counts = {};
  trows_(tbl_(ISS_SHEET, ISS_COLS)).forEach(function (r) { if (r['提問人']) counts[r['提問人']] = (counts[r['提問人']] || 0) + 1; });
  return trows_(tbl_(ROSTER_SHEET, ROSTER_COLS)).map(function (r) {
    return { name: String(r['姓名']), cls: String(r['班級'] || ''), grade: r['年級'] || '', token: String(r['Token'] || ''), on: r['啟用'] !== '否', lastUsed: iso_(r['最後使用']), asks: counts[r['姓名']] || 0 };
  }).sort(function (a, b) { return a.cls < b.cls ? -1 : a.cls > b.cls ? 1 : a.name < b.name ? -1 : 1; });
}

// lines：[{cls, name}]；mode：add＝只新增沒有的，replace＝名冊以這份為準（沒列到的停用）
function apiRosterImport(pin, lines, mode, who) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  var added = 0, updated = 0, off = 0;
  try {
    var t = tbl_(ROSTER_SHEET, ROSTER_COLS), rows = trows_(t), seen = {};
    (lines || []).forEach(function (l) {
      var name = String(l.name || '').trim(), cls = String(l.cls || '').trim();
      if (!name) return;
      seen[name] = 1;
      var r = rows.filter(function (x) { return x['姓名'] === name; })[0];
      if (r) { tset_(t, r._r, { '班級': cls || r['班級'], '年級': gradeOf_(cls || r['班級']), '啟用': '是' }); updated++; }
      else { tadd_(t, { '姓名': name, '班級': cls, '年級': gradeOf_(cls), 'Token': newToken_(), '啟用': '是', '建立時間': new Date() }); added++; }
    });
    if (mode === 'replace') rows.forEach(function (r) { if (!seen[r['姓名']] && r['啟用'] !== '否') { tset_(t, r._r, { '啟用': '否' }); off++; } });
    log_(who, '家代名冊匯入：新增 ' + added + '、更新 ' + updated + (off ? '、停用 ' + off : ''), '', '');
  } finally { lock.releaseLock(); }
  return { added: added, updated: updated, off: off };
}

// action：reset（換新連結，舊 QR 失效）、on、off、delete、rename（extra.name、extra.cls）、resetAll
function apiRosterAction(pin, name, action, who, extra) {
  checkPin_(pin);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var t = tbl_(ROSTER_SHEET, ROSTER_COLS), rows = trows_(t);
    if (action === 'resetAll') {
      rows.forEach(function (r) { tset_(t, r._r, { 'Token': newToken_() }); });
      log_(who, '全部家代換新提問連結（舊 QR 失效）', '', rows.length + ' 位');
      return true;
    }
    var r = rows.filter(function (x) { return x['姓名'] === name; })[0];
    if (!r) throw new Error('找不到這位家代');
    if (action === 'reset') tset_(t, r._r, { 'Token': newToken_() });
    else if (action === 'on' || action === 'off') tset_(t, r._r, { '啟用': action === 'on' ? '是' : '否' });
    else if (action === 'delete') t.sh.deleteRow(r._r);
    else if (action === 'rename') {
      var nn = String(extra.name || '').trim(), nc = String(extra.cls || '').trim();
      if (!nn) throw new Error('姓名不能空白');
      if (nn !== name && rows.some(function (x) { return x['姓名'] === nn; })) throw new Error('已經有同名的家代');
      tset_(t, r._r, { '姓名': nn, '班級': nc, '年級': gradeOf_(nc) });
      if (nn !== name) {
        var it = tbl_(ISS_SHEET, ISS_COLS);
        trows_(it).forEach(function (x) { if (x['提問人'] === name) tset_(it, x._r, { '提問人': nn, '班級': nc, '年級': gradeOf_(nc) }); });
      }
    } else throw new Error('不認得的動作');
    log_(who, { reset: '換新提問連結', on: '啟用家代', off: '停用家代', delete: '刪除家代', rename: '修改家代資料' }[action], '', name);
  } finally { lock.releaseLock(); }
  return true;
}
function newToken_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); }
function apiExecUrl(pin) { checkPin_(pin); return ScriptApp.getService().getUrl(); }

// ======================= 網站設定：相關連結 =======================
function linksAll_() {
  var t = tbl_(LINKS_SHEET, LINK_COLS), rows = trows_(t);
  if (!rows.length) {
    CONFIG.DEFAULT_LINKS.forEach(function (l, i) { tadd_(t, { '名稱': l.name, '網址': l.url, '說明': l.note, '顯示': l.url ? '是' : '否', '排序': i + 1 }); });
    rows = trows_(t);
  }
  return rows.map(function (r) { return { name: String(r['名稱']), url: String(r['網址'] || ''), note: String(r['說明'] || ''), on: r['顯示'] === '是', order: Number(r['排序']) || 99 }; })
    .sort(function (a, b) { return a.order - b.order; });
}
function apiLinks(pin) { checkPin_(pin); return linksAll_(); }
function apiLinksSave(pin, list, who) {
  checkPin_(pin);
  var t = tbl_(LINKS_SHEET, LINK_COLS), n = t.sh.getLastRow();
  if (n > 1) t.sh.getRange(2, 1, n - 1, t.hs.length).clearContent();
  (list || []).filter(function (l) { return String(l.name || '').trim(); }).slice(0, 30).forEach(function (l, i) {
    var url = String(l.url || '').trim();
    if (url && !/^https?:\/\//.test(url)) throw new Error('「' + l.name + '」的網址要以 https:// 開頭');
    tadd_(t, { '名稱': String(l.name).trim().slice(0, 20), '網址': url, '說明': String(l.note || '').slice(0, 60), '顯示': l.on && url ? '是' : '否', '排序': i + 1 });
  });
  log_(who, '修改網站相關連結', '', '');
  return { instant: triggerSite_() };
}
function publicSite_() {
  var st = settings_();
  return { updatedAt: new Date().toISOString(), version: APP_VERSION, credit: st.credit, contact: st.contact, vapidPublic: pushCfg_().pub,
    links: linksAll_().filter(function (l) { return l.on && l.url && !/115dmpa?slunch/.test(l.url); }).map(function (l) { return { name: l.name, url: l.url, note: l.note }; }), issueCats: CONFIG.ISSUE_CATS };
}
