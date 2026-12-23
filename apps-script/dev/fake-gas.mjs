// 本機測試用：模擬 Google Apps Script 的服務（試算表、雲端硬碟、屬性…），
// 讓 Code.gs 在 Node 裡跑起來，瀏覽器的 google.script.run 會轉到這個伺服器。
// 用法：node apps-script/dev/fake-gas.mjs [port] [網站資料夾]
import { readFileSync } from 'node:fs';
import http from 'node:http';
import vm from 'node:vm';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2] || 8768);
const SITE = process.argv[3] || 'http://localhost:' + PORT + '/';
const SITE_DIR = process.argv[4] || join(dir, '../../site');

// ---------- 試算表 ----------
class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  getValues() { const o = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh.cell(this.r + i, this.c + j)); o.push(row); } return o; }
  getValue() { return this.sh.cell(this.r, this.c); }
  setValues(v) { v.forEach((row, i) => row.forEach((x, j) => this.sh.put(this.r + i, this.c + j, x))); return this; }
  setValue(x) { this.sh.put(this.r, this.c, x); return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sh.put(this.r + i, this.c + j, ''); return this; }
}
for (const m of ['setFontWeight', 'setBackground', 'setNote', 'setNumberFormat', 'setDataValidation', 'insertCheckboxes']) Range.prototype[m] = function () { return this; };
class Sheet {
  constructor(name) { this.name = name; this.d = []; }
  cell(r, c) { const v = (this.d[r - 1] || [])[c - 1]; return v === undefined ? '' : v; }
  put(r, c, v) { while (this.d.length < r) this.d.push([]); const row = this.d[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  getName() { return this.name; }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
  getLastRow() { let n = this.d.length; while (n && this.d[n - 1].every((x) => x === '' || x == null)) n--; return n; }
  getLastColumn() { return Math.max(0, ...this.d.map((r) => { let n = r.length; while (n && (r[n - 1] === '' || r[n - 1] == null)) n--; return n; })); }
  getMaxRows() { return 1000; }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  appendRow(v) { const r = this.getLastRow() + 1; v.forEach((x, j) => this.put(r, j + 1, x)); }
  deleteRow(r) { this.d.splice(r - 1, 1); }
  setFrozenRows() {} setColumnWidth() {} hideSheet() {}
}
class SS {
  constructor(name) { this.name = name; this.id = 'ss' + Math.random().toString(36).slice(2); this.sheets = [new Sheet('工作表1')]; }
  getId() { return this.id; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n, i) { const s = new Sheet(n); if (i === 0) this.sheets.unshift(s); else this.sheets.push(s); return s; }
  getSheets() { return this.sheets; } getNumSheets() { return this.sheets.length; } getName() { return this.name; } deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
}
const books = {};
const validation = () => { const o = { requireValueInList: () => o, setAllowInvalid: () => o, build: () => ({}) }; return o; };
const props = {};
const files = {};
const pad = (n) => String(n).padStart(2, '0');
function formatDate(d, tz, f) {
  const t = new Date(new Date(d).getTime() + 8 * 3600000);
  const Y = t.getUTCFullYear(), M = pad(t.getUTCMonth() + 1), D = pad(t.getUTCDate()), h = pad(t.getUTCHours()), m = pad(t.getUTCMinutes()), s = pad(t.getUTCSeconds());
  return f.replace('yyyy', Y).replace('yy', String(Y).slice(2)).replace('MM', M).replace('dd', D).replace('HH', h).replace('mm', m).replace('ss', s);
}
const ctx = {
  console, JSON, Date, Math,
  SpreadsheetApp: {
    create: (n) => { const s = new SS(n); books[s.id] = s; return s; },
    openById: (id) => { if (!books[id]) throw new Error('no ss'); return books[id]; },
    getActiveSpreadsheet: () => null,
    newDataValidation: validation, getUi: () => { throw new Error('no ui'); },
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  CacheService: { getScriptCache: () => ({ get: (k) => (k === 'line_ping' ? (props.__ping || null) : null), put(k, v) { if (k === 'line_ping') props.__ping = v; } }) },
  Logger: { log() {} },
  Utilities: {
    formatDate, getUuid: () => crypto.randomUUID(),
    base64Decode: (b) => Array.from(Buffer.from(b, 'base64')),
    newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
    sleep() {},
  },
  DriveApp: {
    Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
    getFoldersByName: () => { let n = 0; return { hasNext: () => n++ === 0, next: () => ctx.DriveApp.createFolder() }; },
    getRootFolder: () => ({}),
    createFolder: (n) => ({ getId: () => 'folder1', createFile: (b) => { const id = 'f' + crypto.randomUUID().replace(/-/g, '').slice(0, 24); files[id] = b; return { getId: () => id, setSharing() {}, setTrashed() {} }; } }),
    getFolderById: () => ctx.DriveApp.createFolder(),
    getFileById: () => ({ setTrashed() {} }),
  },
  UrlFetchApp: {
    fetch: (url, opts) => {
      let body = '', code = 200;
      if (url.includes('AKfycbymrs')) {   // 模擬舊試菜網：通關密語 oldpass
        const b = JSON.parse((opts && opts.payload) || '{}');
        if (b.key !== 'oldpass') body = JSON.stringify({ status: 'error', message: '通關密語錯誤' });
        else { const j = JSON.parse(readFileSync(process.env.OLD_LUNCH || '/tmp/pw/lunch-backup.json', 'utf8')); j.roster.forEach((r, i) => { r.Token = 'oldtoken' + String(i).padStart(24, '0'); }); body = JSON.stringify(Object.assign({ status: 'success' }, j)); }
        return { getResponseCode: () => 200, getContentText: () => body };
      }
      if (url.includes('data/items.json')) body = readFileSync(join(SITE_DIR, 'data/items.json'), 'utf8');
      else if (url.includes('fatraceschool')) {   // 模擬教育部平台：預設查不到；FAKE_MOE=1 時回傳編造的菜單（12/25 仍查不到）
        const d = (url.match(/period=([\d-]+)/) || [])[1];
        body = JSON.stringify({ data: !process.env.FAKE_MOE || d === '2026-12-25' ? [] : url.includes('/offered/meal') ? [{ BatchDataId: 'V' + d, MenuName: '素食', Calorie: '580', TypeGrains: '4' }, { BatchDataId: 'B' + d, MenuName: '葷食', Calorie: '650', TypeGrains: '4' }]
          : url.includes('/dish?') ? [{ DishName: '測試白飯', DishType: '主食', DishId: 11, DishOrder: 1 }, /BatchDataId=V/.test(url) ? { DishName: '測試豆包', DishType: '主菜', DishId: 13, DishOrder: 2 } : { DishName: '測試雞腿', DishType: '主菜', DishId: 12, DishOrder: 2 }]
          : [{ IngredientName: '測試食材', IngredientSourceNameList: '臺灣' }] });
      }
      else if (url.includes('action=public')) body = JSON.stringify({ q: [{ ID: 'L1', 日期: '2026-11-10', 標題: '湯品溫度不足', 反映摘要: '家代反映湯送到教室時已經不熱', 營養師回覆: '已請廠商改用保溫桶', 狀態: '已回覆', 分類: '溫度與供餐時間', 佐證: '[]', 置頂: '', 更新時間: '2026-11-12' }] });
      else if (url.includes('api.line.me') || url.includes('api-data.line.me')) {   // 模擬 LINE（測試用的假帳號與假群組）
        const tok = String(((opts || {}).headers || {}).Authorization || '');
        if (!tok.endsWith('good-token')) code = 401;
        else if (url.endsWith('/v2/bot/info')) body = JSON.stringify({ displayName: '測試小幫手' });
        else if (url.endsWith('/webhook/endpoint')) { if ((opts || {}).method === 'put') props.__hook = JSON.parse(opts.payload).endpoint; else body = JSON.stringify({ endpoint: props.__hook || '', active: true }); }
        else if (url.endsWith('/webhook/test')) { const ep = JSON.parse(opts.payload).endpoint; const k = (ep.split('key=')[1] || ''); ctx.doPost({ parameter: { key: k }, postData: { contents: '{"events":[]}' } }); body = JSON.stringify({ success: false, statusCode: 302, reason: 'unexpected status code' }); }
        else if (/\/summary$/.test(url)) body = JSON.stringify({ groupName: '測試試菜群' });
        else if (/\/member\//.test(url)) body = JSON.stringify({ displayName: url.includes('U-a') ? '測試甲媽媽' : '測試路人' });
        else if (/\/content$/.test(url)) return { getResponseCode: () => 200, getContentText: () => '', getBlob: () => { const b = { bytes: [1, 2, 3], mime: 'image/jpeg', name: 'x.jpg' }; b.setName = (n) => { b.name = n; return b; }; return b; } };
      }
      else if (url.includes('api.github.com')) code = 204;
      else code = 404;
      return { getResponseCode: () => code, getContentText: () => body };
    },
  },
  ScriptApp: { getService: () => ({ getUrl: () => `http://localhost:${PORT}/exec` }), getProjectTriggers: () => [], deleteTrigger() {},
    newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }), everyDays: () => ({ atHour: () => ({ create() {} }) }) }) }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
  HtmlService: { createHtmlOutput: (h) => ({ h, setTitle() { return this; }, addMetaTag() { return this; } }) },
};
vm.createContext(ctx);
vm.runInContext(readFileSync(join(dir, '../Code.gs'), 'utf8'), ctx);
vm.runInContext(`CONFIG.SITE_URL = ${JSON.stringify(SITE)};`, ctx);

const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', ics: 'text/calendar', webmanifest: 'application/manifest+json' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/exec') {
    const p = Object.fromEntries(u.searchParams);
    const done = (o) => { if (o.t !== undefined) { res.setHeader('content-type', 'application/json'); res.setHeader('access-control-allow-origin', '*'); res.end(o.t); } else { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(o.h); } };
    if (req.method === 'POST') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => done(ctx.doPost({ parameter: p, postData: { contents: b } }))); return; }
    return done(ctx.doGet({ parameter: p }));
  }
  // 網站檔案；js/config.js 改指向這個假的 Apps Script
  let f = decodeURIComponent(u.pathname); if (f.endsWith('/')) f += 'index.html';
  if (f === '/js/config.js') { res.setHeader('content-type', MIME.js); res.end(`window.CONFIG = { VERSION: ${JSON.stringify(ctx.APP_VERSION || '2.0.0')}, GAS_URL: 'http://localhost:${PORT}/exec', SCHOOL_ID: '353606' };`); return; }
  try { const buf = readFileSync(join(SITE_DIR, f)); res.setHeader('content-type', MIME[f.split('.').pop()] || 'application/octet-stream'); res.end(buf); }
  catch (e) { res.statusCode = 404; res.end('not found'); }
}).listen(PORT, () => console.log('fake GAS + site on http://localhost:' + PORT + '/'));
