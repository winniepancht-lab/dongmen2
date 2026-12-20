// 家長會布達：從「布達管理」試算表（Apps Script 網頁應用程式）讀取已發佈的布達。
// 來源可能是人工貼上，或之後的 LINE 小幫手；兩者都是家代群的原文，這裡負責整理成網站用的格式。
import { readFile } from 'node:fs/promises';
import { config } from '../config.js';
import { fetchJson } from '../util.js';
import { normalize } from '../../site/lib/board.js';
export { cleanText, splitAnnouncement, tagOrg, normalize } from '../../site/lib/board.js';

export async function fetchBoard(fixture) {
  if (fixture) return normalize(fixture);
  const url = config.board.url;
  if (!url) return null; // 未設定：跳過
  return normalize(await fetchJson(url + (url.includes('?') ? '&' : '?') + 'api=items', {}, 30000));
}

// 家長提問議題與網站連結（布達管理的 ?api=issues、?api=site）。只留公開欄位，避免意外帶出個資。
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));
export function cleanIssues(d) {
  if (!d || !Array.isArray(d.issues)) throw new Error('議題資料格式不對');
  return {
    updatedAt: d.updatedAt || new Date().toISOString(),
    cats: (d.cats || []).map((c) => pick(c, ['name', 'color', 'subs'])),
    issues: d.issues.map((x) => ({
      ...pick(x, ['id', 'date', 'created', 'updated', 'main', 'sub', 'title', 'summary', 'status', 'pinned', 'asks', 'major']),
      tl: (x.tl || []).map((t) => pick(t, ['d', 'k', 't'])),
      qa: (x.qa || []).map((t) => pick(t, ['q', 'a'])),
      replies: (x.replies || []).map((r) => pick(r, ['by', 'text', 'at'])),
      related: (x.related || []).map((r) => pick(r, ['id', 'title', 'src', 'url'])),
      media: (x.media || []).filter((m) => m && m.id).map((m) => pick(m, ['id', 'type', 'name', 'cap'])),
    })),
  };
}
export function cleanSite(d) {
  if (!d || !Array.isArray(d.links)) throw new Error('連結資料格式不對');
  return { updatedAt: d.updatedAt || new Date().toISOString(), credit: String(d.credit || ''), contact: String(d.contact || ''),
    links: d.links.filter((l) => l && l.name && /^https?:\/\//.test(l.url || '')).map((l) => pick(l, ['name', 'url', 'note'])) };
}
export async function fetchBoardApi(kind, fixture) {
  if (fixture) return fixture;
  const url = config.board.url;
  if (!url) return null;
  return fetchJson(url + (url.includes('?') ? '&' : '?') + 'api=' + kind, {}, 30000);
}

// 舊的 data/manual.json 仍可用（緊急時直接在 GitHub 編輯）
export async function fetchLegacyManual() {
  try { return JSON.parse(await readFile(config.manual.file, 'utf8')); } catch { return []; }
}
