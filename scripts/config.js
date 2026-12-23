// 所有可調整的設定集中在這裡。金鑰一律從環境變數（GitHub Secrets）讀取，不要寫進程式碼。

export const config = {
  // 學校官網（臺北市校園資訊網平台）「所有公告」模組
  school: {
    base: 'https://www.tmps.tp.edu.tw',
    findPath: '/nss/site/main/storage/5a9759adef37531ea27bf1b0/7qiHGsx3849/find',
    detailPath: '/nss/main/freeze/5a9759adef37531ea27bf1b0/7qiHGsx3849/',
    pages: 2, // 每頁 15 則，抓最新 30 則
  },
  // 家長會網站（uSchoolNet）
  pa: {
    api: 'https://uschoolnet.ai/api/parent-associations/3/posts',
    pageUrl: 'https://uschoolnet.ai/pa/3?tab=posts',
    postUrl: '',   // 單篇文章網址格式，例如 'https://uschoolnet.ai/pa/3/posts/{id}'（確認後再填）
    maxAgeDays: 120,
  },
  // 家長會 FB 粉專（Graph API，需要粉專權杖）
  fb: {
    pageId: process.env.FB_PAGE_ID || '',
    token: process.env.FB_PAGE_TOKEN || '',
    apiVersion: 'v21.0',
    limit: 15,
  },
  // 家長會布達：Apps Script 網頁應用程式的網址（/exec 結尾）
  board: {
    url: process.env.BOARD_URL || '',
  },
  // 幹部轉傳／手動新增：先用 data/manual.json；之後可改用 Google 試算表「發佈到網路」的 CSV 網址
  manual: {
    file: 'data/manual.json',
    sheetCsvUrl: process.env.SHEET_CSV_URL || '',
  },
  // AI 整理：有 GEMINI_API_KEY 就用 Gemini，否則用規則判斷（不需要任何金鑰）。
  // AI_PROVIDER=github 可試用 GitHub Models（2026/12 測試時服務沒有正常回應，所以預設不開）
  ai: {
    provider: process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? 'gemini' : 'rule'),
    key: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-flash-latest',
    githubToken: process.env.GITHUB_TOKEN || '',
    githubModel: process.env.GH_MODEL || 'openai/gpt-4o-mini',
    maxPerRun: 25, // 每次最多整理幾則新公告，避免超過免費額度（GitHub Models 免費約每天 150 次）
    delayMs: 6500, // 免費層每分鐘約 10～15 次，間隔 6.5 秒
  },
  site: {
    name: '東門資訊站',
    calendarDir: 'site', // 產生 calendar.ics 與各年級的 calendar-g1.ics …
  },
  output: 'site/data/items.json',
  keepDays: 60,
  archiveSince: '2026-08-01', // 歷史公告從這天開始保留（本學期）；換學年時改這裡 // 發布超過 60 天、且沒有未到期截止日的公告會被移除
  // 截止日判讀有誤、不要採用的公告（填公告的 id）：公告照常顯示，但不標截止日、不進行事曆、不推播提醒
  noDeadline: [
    'school:6b2a28184ebac9900f596ab2',   // 基隆中山高中慈輝班招生簡章：程式從 PDF 讀到 2027/10/15，不採用
  ],
  timezone: 'Asia/Taipei',
};
