# 東門資訊站

自動整理東門國小**學校官網、家長會網站、家長會粉專、幹部轉傳**的公告，讓家長一頁看完「要處理的事」和「最新消息」。

- 每天台北時間 07:05、12:05、18:05 自動更新
- 0 成本：GitHub Actions ＋ GitHub Pages ＋ GitHub Models（免費 AI，不用申請任何金鑰）
- 截止日可以訂閱到手機行事曆，自動提醒
- 不需要資料庫、不用租主機

---

## 第一次設定（約 5 分鐘）

### 1. 建立 repo
1. 在 GitHub 建立新的 repo，名稱建議 `dongmen-info`，設成 **Public**（免費帳號的 Pages 只支援公開 repo）。
2. 把這個資料夾的所有檔案上傳（包含 `.github` 資料夾）。

### 2. 開啟 GitHub Pages
`Settings` → `Pages` → **Source** 選 `GitHub Actions`。

### 3. AI 整理（不用做任何事）
程式在 GitHub Actions 裡會用內建的權杖呼叫 **GitHub Models**（GitHub 提供的免費 AI），不用申請金鑰、不用綁卡。
免費額度約每天 150 次，這個網站一天用不到 50 次。

AI 暫時不能用時（額度用完、服務異常），程式會自動改用規則判斷，網站照常更新，下次再補整理。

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

### 幹部轉傳（LINE 群組裡的重要訊息）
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
| 預設 | GitHub Models，模型 `openai/gpt-4o-mini`。要換模型就在 `Variables` 新增 `GH_MODEL` |
| 想改用 Gemini | 在 `Secrets` 新增 `GEMINI_API_KEY`，程式會自動優先用 Gemini |
| 完全不用 AI | 在 `Variables` 新增 `AI_PROVIDER`，值填 `rule` |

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

## 程式結構

```
scripts/
  update.js          主程式：抓取 → AI 整理 → 寫出 site/data/items.json
  config.js          所有設定
  ai.js              AI 整理（GitHub Models 或 Gemini）
  calendar.js        產生可訂閱的 .ics 行事曆
  heuristics.js      沒有 AI 時的規則判斷，也用來檢查 AI 輸出
  sources/
    school.js        學校官網（呼叫網站自己的公告 API）
    pa.js            家長會網站（uSchoolNet 公開 API）
    fb.js            家長會 FB 粉專（Graph API）
    manual.js        幹部轉傳（manual.json 或 Google 試算表）
site/                網站（純 HTML／CSS／JS，GitHub Pages 直接發佈）
  index.html         首頁
  digest.html        每週摘要
  subscribe.html     訂閱行事曆說明
  calendar*.ics      行事曆檔（Actions 自動更新）
  data/items.json    整理好的資料（Actions 自動更新）
data/manual.json     幹部手動新增的公告
test/                測試與範例資料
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
