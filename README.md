# 東門資訊站

自動整理東門國小**學校官網、家長會網站、家長會粉專、幹部轉傳**的公告，讓家長一頁看完「要處理的事」和「最新消息」。

- 每小時自動更新
- 0 成本：GitHub Actions ＋ GitHub Pages，不需要任何金鑰
- 截止日可以訂閱到手機行事曆，自動提醒
- 不需要資料庫、不用租主機

> 幹部日常操作與交接：登入管理後台，看「🏠 首頁 → 使用說明／交接清單」。這份 README 給負責網站程式的人看。

---

## 第一次設定（約 5 分鐘）

### 1. 建立 repo
1. 在 GitHub 建立新的 repo，名稱建議 `dongmen-info`，設成 **Public**（免費帳號的 Pages 只支援公開 repo）。
2. 把這個資料夾的所有檔案上傳（包含 `.github` 資料夾）。

### 2. 開啟 GitHub Pages
`Settings` → `Pages` → **Source** 選 `GitHub Actions`。

### 3. 公告整理（不用做任何事）
預設**不需要任何 AI 金鑰**：程式用規則判斷類別、年級、截止日，摘要取公告的第一句。
想要更好的摘要，可以之後再加 Gemini 金鑰（見下方「AI 的選擇」）。

### 4. 第一次執行
`Actions` → 左邊選「更新公告並發佈網站」→ 右邊 `Run workflow`。
跑完（約 3～5 分鐘）網站就上線了：

```
https://<你的 GitHub 帳號>.github.io/dongmen-info/
```

---

## 選用設定

### 家長會 FB 粉專
需要粉專管理者權限。

1. 到 [Meta for Developers](https://developers.facebook.com/) 建立一個應用程式（類型選「商家」）。
2. 用 [Graph API Explorer](https://developers.facebook.com/tools/explorer/) 取得**長期有效的粉專權杖**（Page Access Token，權限勾 `pages_read_engagement`、`pages_show_list`）。
3. 在 repo 設定：
   - `Variables` 新增 `FB_PAGE_ID`：粉專編號
   - `Secrets` 新增 `FB_PAGE_TOKEN`：粉專權杖

沒設定就自動跳過，不影響其他來源。

### 家長會布達（家代群的訊息、圖片、影片）
請看 [`apps-script/README.md`](apps-script/README.md)：手機「貼公告」管理頁（可上傳圖片影片、幹部可修改刪除），以及之後可以開啟的 LINE 小幫手。

### 幹部轉傳（舊方式，備用）
**第一版：** 直接在 GitHub 網頁上編輯 [`data/manual.json`](data/manual.json)，照範例格式新增一筆，存檔後網站幾分鐘內就會更新。

| 欄位 | 說明 |
|---|---|
| `title` | 標題 |
| `summary` | 一兩句摘要 |
| `category` | 繳費／回條／報名／活動／異動／會議／榮譽／行政／資訊 |
| `grades` | 年級，例如 `[1]`、`[3,4]`；全校就填 `[]` |
| `deadline` | 截止日 `2026-12-18`，沒有就填 `null` |
| `url` | 原文連結（可空白） |
| `urgent` | 緊急（停課等）填 `true`，會顯示在最上方紅色橫幅 |
| `posted` | 發布日 |
| `unit` | 發布者，例如「一年級家代」 |
| `publish` | `true` 才會顯示 |

**之後（第三階段）：** 改用 Google 試算表當後台，幹部不用碰 GitHub。
試算表第一列放：`標題, 摘要, 類別, 年級, 截止日, 原文連結, 緊急, 發布日, 發布者, 發佈`，
然後 `檔案 → 共用 → 發佈到網路 → 選該工作表 → CSV`，把網址存成 repo 的 Variable `SHEET_CSV_URL`。

### AI 的選擇
| 情況 | 做法 |
|---|---|
| 預設 | 規則判斷，不需要金鑰 |
| 想要 AI 摘要 | 到 Google AI Studio 申請免費金鑰，在 `Secrets` 新增 `GEMINI_API_KEY`，程式會自動改用 Gemini，之前的公告也會補整理 |
| 試用 GitHub Models | 在 `Variables` 新增 `AI_PROVIDER`＝`github`（2026/12 測試時服務沒有正常回應，不建議） |

---

## 日常維護

- **不用每天看。** 有來源抓不到時，那次執行會標成失敗，GitHub 會寄 email 給你；網站會繼續顯示上次的資料。
- 收到失敗通知 → `Actions` → 點那次執行 →「抓取並整理公告」看錯誤訊息。常見原因：
  - 學校或家長會網站改版 → 修 `scripts/sources/` 裡對應的檔案
  - FB 權杖過期 → 重新產生並更新 `FB_PAGE_TOKEN`
  - AI 額度用完 → 會自動改用規則判斷，隔天恢復
- 網站 60 天以上、且沒有未到期截止日的公告會自動移除。

## 給家長：截止日訂閱到手機行事曆
網站上「訂閱到行事曆」→ 選年級 → iPhone 按一下就訂好；Google 日曆用瀏覽器加一次。
之後新的截止日會自動出現，前一天會提醒（部分 App 會忽略訂閱行事曆的提醒）。

## 家代用：每週摘要
網站下方「家代專用：產生每週摘要」→ 選班級年級 → 複製文字或直接分享到 LINE 班群。

---

## 程式結構（2.0）

```
site/                     網站（GitHub Pages 直接發佈）
  index.html  app.js      公告首頁
  issues.html issues.js   家代提問專區
  lunch.html  week.html   營養午餐試菜紀錄、週報（由試菜網搬來）
  digest.html subscribe.html  每週摘要、訂閱通知（行事曆＋手機推播）
  rep.html                家代專屬頁（試菜填寫＋提問）
  admin.html  admin/      幹部後台（布達、家代提問、試菜、網站設定）
  js/config.js            Apps Script 網址與版本（只有這裡要改）
  js/gas.js               呼叫 Apps Script
  lib/                    網站與整理程式共用的規則（布達整理、類別判斷）
  sw.js manifest.webmanifest  手機推播、加入主畫面
  css/theme.css           2.0 版型（試菜網風格）；style.css 是 1.0 的元件
apps-script/              後台程式（src/ 合併成 Code.gs，見 apps-script/README.md）
scripts/
  update.js               抓學校官網、家長會網站 → site/data/items.json、行事曆
  push.js                 手機推播（新消息、截止前一天）
test/                     測試與範例資料（都是編造的，沒有真實個資）
CHANGELOG.md              版本紀錄
```

### 在自己電腦上試
需要 Node.js 20 以上。

```bash
npm test                              # 跑測試
TODAY=2026-12-09 npm run demo         # 用範例資料產生網站資料（不連網）
npm run update                        # 實際抓取（需要網路）
cd site && python3 -m http.server     # 打開 http://localhost:8000/?today=2026-12-09
```

## 隱私原則
- 只整理各來源**已公開**的公告，不收集任何家長或學生資料。
- AI 摘要被要求不寫人名、電話、email。
- 交給 AI 的只有公開公告；**幹部轉傳的內容請先刪掉個資**再填。
- 網站不需要登入，年級選擇只存在家長自己的手機裡。
