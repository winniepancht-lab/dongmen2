// ======================= 網站設定：更新方式、製作資訊、GitHub 立即更新 =======================
// 網站的布達、家長提問、連結、試菜紀錄都是「即時」讀這支程式，存檔後重新整理就看得到。
// 學校官網、家長會網站的公告則由 GitHub 定時整理；這裡可以設定多久整理一次，或按「立即更新」。
function settings_() {
  var p = PropertiesService.getScriptProperties(), s = jsonOf_(p.getProperty('SITE_SETTINGS'), {});
  return {
    updateHours: s.updateHours === undefined ? 0 : Number(s.updateHours) || 0,
    credit: s.credit || CONFIG.CREDIT,
    contact: s.contact || '',
    repo: p.getProperty('GITHUB_REPO') || '',
    hasToken: !!p.getProperty('GITHUB_TOKEN'),
    lastRun: p.getProperty('LAST_TRIGGER') || '',
    lastResult: p.getProperty('LAST_TRIGGER_RESULT') || '',
  };
}
function apiSettings(pin) { checkPin_(pin); var s = settings_(); s.version = APP_VERSION; s.sheetUrl = spreadsheet_().getUrl(); return s; }
var UPDATE_CHOICES = [0, 1, 2, 4, 6, 12, 24];
function apiSettingsSave(pin, d, who) {
  checkPin_(pin);
  var p = PropertiesService.getScriptProperties(), s = jsonOf_(p.getProperty('SITE_SETTINGS'), {});
  if (d.updateHours !== undefined) {
    var h = Number(d.updateHours);
    if (UPDATE_CHOICES.indexOf(h) < 0) throw new Error('更新頻率不對');
    s.updateHours = h;
    installAutoUpdate_(h);
  }
  if (d.credit !== undefined) s.credit = String(d.credit || '').trim().slice(0, 80);
  if (d.contact !== undefined) s.contact = String(d.contact || '').trim().slice(0, 200);
  p.setProperty('SITE_SETTINGS', JSON.stringify(s));
  log_(who, '修改網站設定', '', '');
  return settings_();
}
// 定時更新：用 Apps Script 的時間觸發器叫 GitHub 整理（比 GitHub 自己的排程準時）
function installAutoUpdate_(hours) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'autoUpdate') ScriptApp.deleteTrigger(t); });
  if (!hours) return;
  var b = ScriptApp.newTrigger('autoUpdate').timeBased();
  if (hours >= 24) b.everyDays(1).atHour(6).create(); else b.everyHours(hours).create();
}
function autoUpdate() { triggerSite_(); }

function apiGitHubSave(pin, repo, token, who) {
  checkPin_(pin);
  repo = String(repo || '').trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('repo 格式像 winniepancht-lab/dongmen2');
  var p = PropertiesService.getScriptProperties();
  p.setProperty('GITHUB_REPO', repo);
  if (String(token || '').trim()) p.setProperty('GITHUB_TOKEN', String(token).trim());
  log_(who, '設定 GitHub 立即更新', '', repo);
  var ok = triggerSite_();
  return { ok: ok, settings: settings_() };
}
function apiUpdateNow(pin, who) {
  checkPin_(pin);
  var s = settings_();
  if (!s.repo || !s.hasToken) return { ok: false, reason: '還沒設定 GitHub 權杖，請先在下方設定' };
  var ok = triggerSite_();
  if (ok) log_(who, '立即更新學校公告', '', '');
  return { ok: ok, reason: ok ? '' : PropertiesService.getScriptProperties().getProperty('LAST_TRIGGER_RESULT') };
}
