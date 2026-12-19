/**
 * 東門資訊站：管理後台（Google Apps Script）
 *
 * ⚠️ 這份 Code.gs 是由 apps-script/src/ 底下的原始檔自動合併產生的（node apps-script/build.mjs），
 *    要修改請改 src/ 裡的檔案再重新產生。使用時整份貼進 Apps Script 即可。
 *
 * 功能：
 *   1. 布達管理：幹部新增、修改、下架、刪除家長會布達，可上傳圖片、影片、附件；可匯入 LINE 對話紀錄
 *   2. 家長提問議題：家代用個人連結（QR Code）提問；幹部審核、回覆、關聯公告、合併、統計
 *   3. 網站設定：相關網站連結、家代名冊與 QR Code
 *   4. 提供網站讀取的公開資料（只輸出已發佈／已公開的內容，不含提問人個資）
 *   5. 預留：LINE 小幫手（加進家代群後自動辨識幹部布達）
 */

// ======================= 可調整的設定 =======================
var CONFIG = {
  SHEET: '布達',
  BUFFER_SHEET: '_LINE暫存',
  FOLDER: '東門資訊站-布達圖片影片',
  // 家代群裡，顯示名稱含這些字的人視為幹部（例如「606張瑜珊_115公關副會」「309/505 施維宜（115會長）」）
  OFFICER_PATTERN: '會長|副會',
  // LINE 小幫手抓到的布達：false＝先放「待審」，由真人確認；運作穩定後改成 true＝直接發佈
  LINE_AUTO_PUBLISH: false,
  // 布達前後幾分鐘內，同一位幹部傳的照片／影片會併成同一則
  MEDIA_WINDOW_MIN: 15,
  STATUS: ['發佈', '待審', '下架'],
  SITE_URL: 'https://winniepancht-lab.github.io/dongmen2/',
  CATEGORIES: ['繳費', '回條', '報名', '異動', '活動', '會議', '榮譽', '行政', '資訊'],

  // ---------- 家長提問議題 ----------
  // 分類依 115 學年度家代群 6～12 月的提問整理（約 350 則提問、66 位家代）：午餐與食安約占一半，其次是家長會事務
  ISSUE_CATS: [
    { name: '午餐與食安', color: '#C2410C', subs: ['廠商與合約', '食安與衛生', '溫度與供餐', '菜色與份量', '特殊飲食／過敏'] },
    { name: '家長會事務', color: '#9A3412', subs: ['捐款與募款', '會務與經費', '家代與會議'] },
    { name: '活動與志工', color: '#9A2659', subs: ['校慶與節慶', '講座與親職', '校外教學與營隊', '志工'] },
    { name: '課程與課後', color: '#1F4E8C', subs: ['課後照顧與社團', '課程與評量', '幼兒園'] },
    { name: '校園安全與設施', color: '#0E5249', subs: ['上下學與交通', '安全與防災', '設施與環境'] },
    { name: '健康衛生', color: '#17663F', subs: ['傳染病與防疫', '身體健康與保健'] },
    { name: '其他', color: '#46505C', subs: ['行政與溝通', '其他'] },
  ],
  // 處理進度：待審核（只有幹部與提問的家代看得到）→ 處理中 → 已轉達 → 已回覆 → 結案；不處理＝不公開並結束
  ISSUE_STATUS: ['待審核', '處理中', '已轉達', '已回覆', '結案', '不處理'],
  REPLY_BY: ['學校', '家長會', '營養師', '廠商', '其他'],
  ASK_DAILY_LIMIT: 5,          // 每位家代每天最多提問幾則
  ASK_FILE_MB: 20,             // 家代每個附件的大小上限
  SEMESTER_START: '2026-08-01', // 統計「本學期」的起點
  // 試菜網（舊的議題系統）公開資料，用來一次搬移舊議題
  LUNCH_GAS_URL: 'https://script.google.com/macros/s/AKfycbymrsDtI_45T7y_NVqJCksr6sDNBczAZqGdTWN__in9tVqz3IxSDStY1aQxr54vugCj/exec',
  // 網站上「相關網站」的預設連結（之後在後台「網站設定」修改，這裡只是第一次的內容）
  DEFAULT_LINKS: [
    { name: '學校官網', url: 'https://www.tmps.tp.edu.tw/nss/p/index', note: '東門國小校園資訊網' },
    { name: '家長會官網', url: 'https://uschoolnet.ai/pa/3', note: '家長會公告、募款、檔案' },
    { name: '學校粉絲頁', url: '', note: '學校 Facebook 粉絲專頁' },
    { name: '家長會粉絲頁', url: '', note: '家長會 Facebook 粉絲專頁' },
    { name: '試菜網', url: 'https://winniepancht-lab.github.io/115dmpaslunch/', note: '營養午餐試菜紀錄' },
  ],
};
var COLS = ['ID', '建立時間', '來源', '發布者', '狀態', '標題', '內容', '圖片影片', '連結', '類別', '年級', '截止日', '緊急', '最後修改', 'LINE訊息', '修改者'];
var DEL_SHEET = '已刪除', LOG_SHEET = '操作紀錄';
var BUF_COLS = ['訊息ID', '時間', '使用者ID', '名稱', '類型', '文字', '檔案ID'];
var ISS_SHEET = '議題', ISS_DEL_SHEET = '已刪除議題', ROSTER_SHEET = '家代名冊', LINKS_SHEET = '網站連結';
var ISS_COLS = ['ID', '建立時間', '事件日期', '來源', '提問人', '班級', '年級', '主分類', '子分類', '標題', '提問原文', '公開摘要',
  '狀態', '公開', '回覆', '關聯公告', '附件', '合併至', '置頂', '給提問人說明', '首次回覆時間', '最後修改', '修改者', '匯入鍵'];
var ROSTER_COLS = ['姓名', '班級', '年級', 'Token', '啟用', '建立時間', '最後使用'];
var LINK_COLS = ['名稱', '網址', '說明', '顯示', '排序'];

