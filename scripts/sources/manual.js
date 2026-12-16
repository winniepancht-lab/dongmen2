// 幹部轉傳／手動新增的公告。
// 第一版：直接在 GitHub 網頁上編輯 data/manual.json。
// 第三階段：改成 Google 試算表（檔案 → 共用 → 發佈到網路 → CSV），把網址設成 SHEET_CSV_URL。
// 這些內容已經是人工確認過的，所以不再交給 AI，欄位照填寫的內容顯示。
import { readFile } from 'node:fs/promises';
import { config } from '../config.js';
import { taipeiDate } from '../util.js';

const FIELDS = ['title', 'summary', 'category', 'grades', 'deadline', 'url', 'urgent', 'posted', 'unit', 'publish'];

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

// 試算表欄位（第一列標題）：標題, 摘要, 類別, 年級, 截止日, 原文連結, 緊急, 發布日, 發布者, 發佈
const ZH = { 標題: 'title', 摘要: 'summary', 類別: 'category', 年級: 'grades', 截止日: 'deadline', 原文連結: 'url', 緊急: 'urgent', 發布日: 'posted', 發布者: 'unit', 發佈: 'publish' };

function toItem(o, i) {
  const truthy = (v) => v === true || /^(true|yes|是|v|✓|☑|1)$/i.test(String(v ?? '').trim());
  if (o.publish !== undefined && !truthy(o.publish)) return null; // 沒打勾就不發佈
  const grades = Array.isArray(o.grades) ? o.grades : String(o.grades || '').split(/[,，、\s]+/).map(Number).filter((n) => n >= 1 && n <= 6);
  const posted = o.posted ? taipeiDate(new Date(o.posted)) : taipeiDate();
  return {
    id: 'manual:' + (o.id || posted + '-' + i),
    source: 'manual',
    unit: o.unit || '幹部轉傳',
    title: String(o.title || '').trim(),
    url: o.url || '',
    attachments: [],
    posted,
    postedAt: new Date(posted + 'T08:00:00+08:00').toISOString(),
    expires: null,
    pinned: false,
    reviewed: true,
    ai: {
      summary: o.summary || '',
      category: o.category || '資訊',
      audience: 'parent',
      grades,
      deadline: o.deadline ? taipeiDate(new Date(o.deadline)) : null,
      urgent: truthy(o.urgent),
    },
  };
}

export async function fetchManual(fixture) {
  let rows = [];
  if (fixture) rows = fixture;
  else if (config.manual.sheetCsvUrl) {
    const res = await fetch(config.manual.sheetCsvUrl);
    if (!res.ok) throw new Error('試算表讀取失敗 HTTP ' + res.status);
    const [head, ...body] = parseCsv(await res.text());
    const keys = head.map((h) => ZH[h.trim()] || h.trim());
    rows = body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]])));
  } else {
    try { rows = JSON.parse(await readFile(config.manual.file, 'utf8')); } catch { rows = []; }
  }
  return rows
    .map((o) => Object.fromEntries(Object.entries(o).filter(([k]) => FIELDS.includes(k) || k === 'id')))
    .map(toItem)
    .filter((x) => x && x.title);
}
