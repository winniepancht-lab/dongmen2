// 共用小工具放在 site/lib/，網站和整理程式共用同一份
import { readFile, writeFile } from 'node:fs/promises';
import { fetchJson as fetchOnce, sleep } from '../site/lib/util.js';

export * from '../site/lib/util.js';

// 整理程式用的 fetchJson：網站偶爾太慢或暫時出錯時，等幾秒再試一次，兩次都失敗才算失敗。
// 對方明確拒絕（4xx，例如網址錯、權杖過期）就不重試。這裡呼叫的都是「讀資料」，重試不會重複寫入。
export async function fetchJson(url, options = {}, timeoutMs = 20000, { retries = 1, waitMs = 5000 } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await fetchOnce(url, options, timeoutMs);
    } catch (e) {
      const client = /^HTTP 4\d\d /.test(String(e.message || ''));
      if (client || i >= retries) throw e;
      console.error(`  第 ${i + 1} 次讀取失敗（${String(e.message || e).slice(0, 60)}），${waitMs / 1000} 秒後重試`);
      await sleep(waitMs);
    }
  }
}

// 寫 JSON 檔；內容和舊檔一樣（只差 updatedAt 時間）就不寫，避免每小時多一筆沒意義的更新紀錄。
// 回傳 true 表示有寫入。
export async function writeJsonIfChanged(path, data, space) {
  const strip = (o) => { if (!o || typeof o !== 'object') return o; const { updatedAt, ...rest } = o; return rest; };
  try {
    const old = JSON.parse(await readFile(path, 'utf8'));
    if (JSON.stringify(strip(old)) === JSON.stringify(strip(data))) return false;
  } catch { /* 沒有舊檔或讀不懂：照常寫入 */ }
  await writeFile(path, JSON.stringify(data, null, space));
  return true;
}
