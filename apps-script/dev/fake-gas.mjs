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
const SITE = process.argv[3] || 'http://localhost:8766/';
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
  getSheets() { return this.sheets; } deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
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
  CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
  Utilities: {
    formatDate, getUuid: () => crypto.randomUUID(),
    base64Decode: (b) => Array.from(Buffer.from(b, 'base64')),
    newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
  },
  DriveApp: {
    Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
    createFolder: (n) => ({ getId: () => 'folder1', createFile: (b) => { const id = 'f' + crypto.randomUUID().replace(/-/g, '').slice(0, 24); files[id] = b; return { getId: () => id, setSharing() {}, setTrashed() {} }; } }),
    getFolderById: () => ctx.DriveApp.createFolder(),
    getFileById: () => ({ setTrashed() {} }),
  },
  UrlFetchApp: {
    fetch: (url) => {
      let body = '', code = 200;
      if (url.includes('data/items.json')) body = readFileSync(join(SITE_DIR, 'data/items.json'), 'utf8');
      else if (url.includes('action=public')) body = JSON.stringify({ q: [{ ID: 'L1', 日期: '2026-11-10', 標題: '湯品溫度不足', 反映摘要: '家代反映湯送到教室時已經不熱', 營養師回覆: '已請廠商改用保溫桶', 狀態: '已回覆', 分類: '溫度與供餐時間', 佐證: '[]', 置頂: '', 更新時間: '2026-11-12' }] });
      else if (url.includes('api.github.com')) code = 204;
      else code = 404;
      return { getResponseCode: () => code, getContentText: () => body };
    },
  },
  ScriptApp: { getService: () => ({ getUrl: () => `http://localhost:${PORT}/exec` }), getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create() {} }) }) }) }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
  HtmlService: { createHtmlOutput: (h) => ({ h, setTitle() { return this; }, addMetaTag() { return this; } }) },
};
vm.createContext(ctx);
vm.runInContext(readFileSync(join(dir, '../Code.gs'), 'utf8'), ctx);
vm.runInContext(`CONFIG.SITE_URL = ${JSON.stringify(SITE)};`, ctx);

const BRIDGE = `<script>window.google={script:{run:(function(){function mk(ok,fail){return new Proxy({},{get:function(_,k){if(k==='withSuccessHandler')return function(f){return mk(f,fail)};if(k==='withFailureHandler')return function(f){return mk(ok,f)};return function(){var a=[].slice.call(arguments);fetch('/rpc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fn:k,args:a})}).then(function(r){return r.json()}).then(function(j){if(j.error){fail&&fail({message:j.error})}else{ok&&ok(j.result)}})}}})}return mk(null,null)})()}};</script>`;

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST' && u.pathname === '/rpc') {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const { fn, args } = JSON.parse(b);
      let out;
      try { out = { result: JSON.parse(JSON.stringify(ctx[fn](...args) ?? null)) }; } catch (e) { out = { error: e.message }; }
      res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out));
    });
    return;
  }
  if (u.pathname === '/exec') {
    const p = Object.fromEntries(u.searchParams);
    const o = ctx.doGet({ parameter: p });
    if (o.t !== undefined) { res.setHeader('content-type', 'application/json'); res.end(o.t); return; }
    res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(o.h.replace('<base target="_top">', '<base target="_top">' + BRIDGE));
    return;
  }
  res.statusCode = 404; res.end('not found');
}).listen(PORT, () => console.log('fake GAS on http://localhost:' + PORT + '/exec'));
