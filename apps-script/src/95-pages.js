// ======================= 網頁入口 =======================
//   ?api=items   網站讀取的布達（只有發佈的）
//   ?api=issues  網站讀取的公開議題（沒有提問人資料）
//   ?api=site    網站讀取的相關連結等設定
//   ?t=個人連結碼  家代提問頁（中台）
//   （沒有參數）  幹部管理頁（後台，要密碼）
function doGet(e) {
  var p = (e && e.parameter) || {};
  var json = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  if (p.api === 'items') return json(publicItems_());
  if (p.api === 'issues') return json(publicIssues_());
  if (p.api === 'site') return json(publicSite_());
  if (p.t) {
    return page_('ask', '東門資訊站｜家代提問', { token: String(p.t), siteUrl: CONFIG.SITE_URL });
  }
  return page_('admin', '東門資訊站｜管理', {
    siteUrl: CONFIG.SITE_URL, cats: CONFIG.CATEGORIES, officer: CONFIG.OFFICER_PATTERN,
    issueCats: CONFIG.ISSUE_CATS, issueStatus: CONFIG.ISSUE_STATUS, replyBy: CONFIG.REPLY_BY, semester: CONFIG.SEMESTER_START,
  });
}

// 組合畫面：HTML 樣板 + 共用樣式 + 前端程式（都放在 UI 物件裡，由 build.mjs 產生）
function page_(name, title, cfg) {
  var safe = function (s) { return String(s).replace(/<\/(script|style)/gi, '<\\/$1'); };
  var html = UI[name + '.html']
    .replace('<!--CSS-->', '<style>' + UI['style.css'] + '</style>')
    .replace(/<!--JS:([\w.-]+)-->/g, function (_, f) { return '<script>' + safe(UI[f]) + '</script>'; })
    .replace('/*CFG*/', 'var CFG = ' + JSON.stringify(cfg).replace(/</g, '\\u003c') + ';');
  return HtmlService.createHtmlOutput(html).setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}
