// ======================= 入口 =======================
// 2.0 起所有畫面都在網站（GitHub Pages）上，這裡只提供資料：
//   GET  ?api=items | issues | site | config     網站讀取的公開資料
//   GET  ?action=public                           試菜紀錄（公開，只有年級）
//   GET  ?action=repinfo&t=個人連結碼              家代頁：試菜輪值＋我的提問
//   GET  ?api=push&k=…                            GitHub Actions 發推播用（要 PUSH_KEY）
//   POST {fn, args}                               網站管理頁、家代頁呼叫下方 API 清單裡的函式
//   POST {type:'submit', t, …}                    家代送出試菜紀錄
//   POST {op, key, …}                             試菜後台（key＝管理密碼）
//   POST ?key=…                                   LINE 小幫手（預留）
var API = {
  apiStatus: apiStatus, apiInit: apiInit, apiLogin: apiLogin, apiConfig: apiConfig, apiSheetUrl: apiSheetUrl,
  apiList: apiList, apiLog: apiLog, apiUpload: apiUpload, apiSave: apiSave, apiSetStatus: apiSetStatus, apiDelete: apiDelete, apiRestore: apiRestore,
  apiImportedKeys: apiImportedKeys, apiImport: apiImport,
  apiAskInfo: apiAskInfo, apiAskUpload: apiAskUpload, apiAskSubmit: apiAskSubmit, apiAskWithdraw: apiAskWithdraw, apiAskRecent: apiAskRecent,
  apiPosts: apiPosts, apiIssueList: apiIssueList, apiIssueSave: apiIssueSave, apiIssueAction: apiIssueAction, apiIssueImport: apiIssueImport,
  apiRoster: apiRoster, apiLinks: apiLinks, apiLinksSave: apiLinksSave,
  apiSettings: apiSettings, apiSettingsSave: apiSettingsSave, apiGitHubSave: apiGitHubSave, apiUpdateNow: apiUpdateNow,
  apiLine: apiLine, apiLineSave: apiLineSave, apiLineGroup: apiLineGroup, apiLineKeyReset: apiLineKeyReset, apiLineCheck: apiLineCheck, apiLineAuto: apiLineAuto,
  apiPushSetup: apiPushSetup, apiPushStatus: apiPushStatus, apiPushSubscribe: apiPushSubscribe, apiPushUnsubscribe: apiPushUnsubscribe, apiPushReport: apiPushReport,
};

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// 後台、家代頁開始時要的設定（分類、進度、網站網址…）
function apiConfig() {
  return { version: APP_VERSION, siteUrl: CONFIG.SITE_URL, cats: CONFIG.CATEGORIES, officer: CONFIG.OFFICER_PATTERN,
    issueCats: CONFIG.ISSUE_CATS, issueStatus: CONFIG.ISSUE_STATUS, replyBy: CONFIG.REPLY_BY, semester: CONFIG.SEMESTER_START, tlKinds: TL_KINDS,
    fileMb: CONFIG.ASK_FILE_MB, limit: CONFIG.ASK_DAILY_LIMIT, vapidPublic: pushCfg_().pub };
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.api === 'items') return json_(publicItems_());
    if (p.api === 'issues') return json_(publicIssues_());
    if (p.api === 'site') return json_(publicSite_());
    if (p.api === 'config') return json_(apiConfig());
    if (p.api === 'push') return json_(pushFeed_(p.k));
    if (p.action === 'public') return json_(LUNCH.publicData());
    if (p.action === 'repinfo') return json_(repInfo_(p.t));
  } catch (x) { return json_({ status: 'error', message: String(x.message || x) }); }
  // 舊的網址（v1 的管理頁、家代提問頁）：轉到網站上的新頁面
  var to = CONFIG.SITE_URL + (p.t ? 'rep.html?t=' + encodeURIComponent(p.t) : 'admin.html');
  return HtmlService.createHtmlOutput('<p style="font:16px sans-serif;padding:20px">頁面已搬到網站，<a href="' + to + '" target="_top">請點這裡</a>。</p><script>window.top.location.href=' + JSON.stringify(to) + ';</script>')
    .setTitle('東門資訊站');
}

// 家代頁：試菜輪值（沒有排班也能開）＋家長提問
function repInfo_(t) {
  var lunch;
  try { lunch = LUNCH.repInfo(t); } catch (e) { lunch = { status: 'error', message: String(e.message || e) }; }
  if (lunch.status !== 'success') return lunch;
  try { lunch.ask = apiAskInfo(t); } catch (e) { lunch.ask = null; }
  lunch.version = APP_VERSION;
  return lunch;
}

function doPost(e) {
  if (e && e.parameter && e.parameter.key) return lineWebhook_(e);
  var b;
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return json_({ ok: false, error: '資料格式不對' }); }
  if (b.fn) {
    var f = API.hasOwnProperty(b.fn) ? API[b.fn] : null;
    if (!f) return json_({ ok: false, error: '不認得的功能：' + b.fn });
    try { return json_({ ok: true, result: f.apply(null, b.args || []) }); }
    catch (x) { return json_({ ok: false, error: String(x.message || x) }); }
  }
  try {
    if (b.type === 'submit') return json_(LUNCH.lock(function () { return LUNCH.submit(b); }));
    if (b.op) {
      try { checkPin_(b.key); } catch (x) { return json_({ status: 'error', message: '管理密碼不對' }); }
      var fn = LUNCH.OPS[b.op];
      if (!fn) return json_({ status: 'error', message: '未知的操作：' + b.op });
      if (b.op === 'import_backup') b.who = b.who || '幹部';
      return json_(LUNCH.READ_ONLY[b.op] ? fn(b) : LUNCH.lock(function () { return fn(b); }));
    }
  } catch (x) { return json_({ status: 'error', message: String(x.message || x) }); }
  return json_({ status: 'error', message: '不認得的要求' });
}
