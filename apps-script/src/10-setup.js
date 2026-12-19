// ======================= 試算表選單與初始設定 =======================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('東門資訊站')
    .addItem('① 初始設定', 'setup')
    .addItem('② 設定／更換管理密碼', 'setPin')
    .addSeparator()
    .addItem('網站立即更新', 'menuTriggerSite')
    .addItem('設定網站立即更新（GitHub）', 'setupGitHub')
    .addSeparator()
    .addItem('設定 LINE 小幫手（之後再用）', 'setupLine')
    .addToUi();
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  setupSheet_(ss);
  var ui = SpreadsheetApp.getUi();
  if (!PropertiesService.getScriptProperties().getProperty('PIN')) setPin();
  ui.alert('初始設定完成',
    '下一步：右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」\n' +
    '執行身分：我　／　誰可以存取：所有人\n\n' +
    '部署後會拿到一個網址：\n・加到手機主畫面，就是「貼公告」管理頁\n・網址後面加上 ?api=items 就是網站讀取用的網址，請填到 GitHub 的 BOARD_URL',
    ui.ButtonSet.OK);
}

// 建立或整理「布達」工作表（不需要畫面，手機上第一次登入時也會自動執行）
function setupSheet_(ss) {
  var sh = ss.getSheetByName(CONFIG.SHEET) || ss.insertSheet(CONFIG.SHEET, 0);
  sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#FFF2DC');
  sh.setFrozenRows(1);
  var n = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, col_('狀態'), n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CONFIG.STATUS, true).build());
  sh.getRange(2, col_('類別'), n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CONFIG.CATEGORIES, true).setAllowInvalid(true).build());
  sh.getRange(2, col_('緊急'), n, 1).insertCheckboxes();
  sh.getRange(2, col_('截止日'), n, 1).setNumberFormat('yyyy-mm-dd');
  sh.getRange(2, col_('建立時間'), n, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  sh.getRange(2, col_('最後修改'), n, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  sh.setColumnWidth(col_('內容'), 420);
  sh.getRange(1, col_('年級')).setNote('只限特定年級時填數字，例如 1 或 3,4；全校留空');
  sh.getRange(1, col_('狀態')).setNote('發佈＝顯示在網站；待審＝還沒確認；下架＝從網站拿掉但保留紀錄。刪除請用管理頁，會移到「已刪除」工作表');
  sh.getRange(1, col_('標題')).setNote('留空會自動抓內容的第一行');
  var def = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (def && def.getName() !== CONFIG.SHEET && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  folder_();
  return sh;
}

// 試算表：已記錄就打開；沒有的話（獨立專案、在手機上建立）自動新建一份
function spreadsheet_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) {} }
  var active = null;
  try { active = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  var ss = active || SpreadsheetApp.create('東門資訊站-布達管理');
  p.setProperty('SHEET_ID', ss.getId());
  setupSheet_(ss);
  return ss;
}

function setPin() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('設定管理密碼', '幹部登入管理頁用的密碼（至少 6 個字，請私下告訴幹部）：', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pin = r.getResponseText().trim();
  if (pin.length < 6) { ui.alert('密碼至少要 6 個字'); return; }
  PropertiesService.getScriptProperties().setProperty('PIN', pin);
  ui.alert('已設定。換密碼後，大家需要重新登入。');
}

function setupGitHub() {
  var ui = SpreadsheetApp.getUi();
  var repo = ui.prompt('網站立即更新（選用）', 'GitHub repo，例如 winniepancht-lab/dongmen2：', ui.ButtonSet.OK_CANCEL);
  if (repo.getSelectedButton() !== ui.Button.OK) return;
  var tok = ui.prompt('網站立即更新（選用）', 'GitHub 權杖（Fine-grained token，只勾這個 repo 的 Actions：Read and write）：', ui.ButtonSet.OK_CANCEL);
  if (tok.getSelectedButton() !== ui.Button.OK) return;
  var p = PropertiesService.getScriptProperties();
  p.setProperty('GITHUB_REPO', repo.getResponseText().trim());
  p.setProperty('GITHUB_TOKEN', tok.getResponseText().trim());
  var ok = triggerSite_();
  ui.alert(ok ? '設定完成，之後每次儲存布達，網站約 1～2 分鐘內更新。' : '設定已存，但測試沒有成功，請檢查 repo 名稱和權杖權限。');
}

function menuTriggerSite() {
  SpreadsheetApp.getUi().alert(triggerSite_() ? '已通知網站更新，約 1～2 分鐘後完成。' : '還沒設定 GitHub，網站會在下一個整點自動更新。');
}

