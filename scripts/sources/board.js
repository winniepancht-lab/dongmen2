// 家長會布達：從「布達管理」試算表（Apps Script 網頁應用程式）讀取已發佈的布達。
// 來源可能是人工貼上，或之後的 LINE 小幫手；兩者都是家代群的原文，這裡負責整理成網站用的格式。
import { readFile } from 'node:fs/promises';
import { config } from '../config.js';
import { fetchJson, taipeiDate } from '../util.js';
import { heuristic, CATEGORIES } from '../heuristics.js';

const TAG_RE = /^[\[［【《]\s*(.{2,30}?)\s*[\]］】》]\s*/;
const GREET_RE = /^(各位|親愛的|全校)?(的)?(家代|家長|家長代表)?(們|夥伴們)?[^\n]{0,4}(早安|午安|晚安|您好|你好|大家好|好)[，,。!！～~\s]*$/;

// 把 LINE 的文字整理乾淨：去掉 @All、LINE 的 *粗體* 記號、(hands together) 這類表情代碼
export function cleanText(s = '') {
  return String(s)
    .replace(/@All/gi, '')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/\((hands together|bow|smile|謝謝|感謝|拜託|emoji|聯絡|moon grin|ok)\)/gi, '')
    .replace(/#全校家代/g, '')
    .replace(/[ \t\u3000]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// 從布達原文找出：標籤（例如「轉知學務處公告」）、標題、內文
export function splitAnnouncement(raw, hasMedia = false) {
  const text = cleanText(raw);
  const lines = text.split('\n').map((l) => l.trim());
  let tag = '';
  const body = [];
  for (const l of lines) {
    if (!l) { body.push(''); continue; }
    if (!tag && !body.some(Boolean)) {
      const m = l.match(TAG_RE);
      if (m) { tag = m[1].trim(); const rest = l.slice(m[0].length).trim(); if (rest) body.push(rest); continue; }
    }
    body.push(l);
  }
  const isFiller = (l) => GREET_RE.test(l) || /^https?:\/\//.test(l) ||
    /^(各位|親愛的)?(家代|家長|老師|同仁)(們|夥伴們)?[、，,]?.{0,16}(早安|午安|晚安|您好|你好|大家好|好)/.test(l) && l.length < 30 ||
    (l.length < 70 && /(協助|麻煩|請|煩請|還請|再請).{0,24}(轉達|轉發|轉傳|轉知|轉回|回傳|分享)/.test(l)) ||
    /^(以上|以下|上則|上述).{0,30}(轉發|轉傳|轉達|分享)/.test(l) || /^(打擾|抱歉打擾|謝謝大家|感謝大家)/.test(l) ||
    /^(早安|午安|晚安|大家早|大家好)[～~，,！!\s]*(打擾了)?[～~，,！!。]*$/.test(l) ||
    /^(轉知|轉發|轉達|分享)?.{0,12}(如下|如附|如上)[:：。]?$/.test(l) || /^(謝謝|感謝).{0,20}(提供|協助|回覆).{0,30}以下/.test(l);
  const meaningful = body.filter((l) => l && !isFiller(l));
  // 只有「以上○○資訊請轉發」這類的話（內容在圖片裡）：用它提到的主題當標題
  const ref = text.match(/(以上|上述|上則|以下)\s*[的]?\s*(.{2,36}?)(資訊|訊息|公告|圖卡|檔案|名單|連結)/);
  const fallback = tag || (ref ? (ref[2] + ref[3]).replace(/^[\[［【]|[\]］】]$/g, '') : '') ||
    (hasMedia ? '家長會布達（詳見圖片）' : (body.find((l) => l && !/^https?:\/\//.test(l)) || '').slice(0, 40)) || '家長會布達';
  let title = (meaningful[0] || fallback).replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').replace(/[：:]$/, '');
  // 標籤本身就是主題（例如【營養午餐事件追蹤 Checklist】），不是「轉知學務處」這類來源標示時，用標籤當標題
  const topicTag = tag && !/^(轉知|轉發|轉達|代|協助)/.test(tag) && !/(處|室|資訊|訊息|公告|佈達|布達|提醒|分享)$/.test(tag);
  if (topicTag || (!meaningful.length && tag)) title = tag.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '');
  if (title.length > 42) title = title.slice(0, 40) + '…';
  const rest = meaningful.slice(1).join(' ').replace(/\s+/g, ' ');
  let summary = rest.split(/(?<=[。！？!?])/)[0] || '';
  if (summary.length > 60) summary = summary.slice(0, 58) + '…';
  return { tag, title, summary, text };
}

// 標籤裡的處室，例如「轉知學務處公告」→ 學務處
export function tagOrg(tag) {
  const m = String(tag).match(/(教務處|學務處|總務處|輔導室|人事室|營養師|家長會聯合會|志工團|合作社)/);
  return m ? m[1] : '';
}

export function normalize(raw) {
  return (raw?.items || []).map((r) => {
    const { tag, title, summary, text } = splitAnnouncement(r.text || '', (r.media || []).length > 0);
    const created = r.created || new Date().toISOString();
    const posted = taipeiDate(new Date(created));
    const item = {
      id: 'board:' + r.id,
      source: 'board',
      unit: '家長會' + (tagOrg(tag) ? '・轉知' + tagOrg(tag) : ''),
      tag,
      title: (r.title || '').trim() || title,
      text: text.slice(0, 4000),
      full: true, // 網站可以展開全文
      url: '',
      attachments: [],
      media: (r.media || []).filter((m) => m && /^[\w-]{10,}$/.test(m.id)).map((m) => ({ id: m.id, type: m.type === 'video' ? 'video' : m.type === 'file' ? 'file' : 'image', name: String(m.name || '').slice(0, 80) })),
      links: (r.links || []).filter((l) => /^https?:\/\//.test(l)).slice(0, 8),
      posted,
      postedAt: new Date(created).toISOString(),
      expires: null,
      pinned: false,
      reviewed: true,
    };
    // 幹部有填的欄位優先，沒填的用規則判斷
    const auto = heuristic({ ...item, text: text });
    item.ai = {
      summary: summary || auto.summary,
      category: CATEGORIES.includes(r.category) ? r.category : auto.category,
      audience: 'parent',
      grades: (r.grades && r.grades.length) ? r.grades : auto.grades,
      deadline: r.deadline || auto.deadline,
      urgent: !!r.urgent || auto.urgent,
      by: 'board',
    };
    return item;
  }).filter((x) => x.title);
}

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
      ...pick(x, ['id', 'date', 'created', 'updated', 'main', 'sub', 'title', 'summary', 'status', 'pinned', 'asks']),
      replies: (x.replies || []).map((r) => pick(r, ['by', 'text', 'at'])),
      related: (x.related || []).map((r) => pick(r, ['id', 'title', 'src', 'url'])),
      media: (x.media || []).filter((m) => m && m.id).map((m) => pick(m, ['id', 'type', 'name'])),
    })),
  };
}
export function cleanSite(d) {
  if (!d || !Array.isArray(d.links)) throw new Error('連結資料格式不對');
  return { updatedAt: d.updatedAt || new Date().toISOString(), links: d.links.filter((l) => l && l.name && /^https?:\/\//.test(l.url || '')).map((l) => pick(l, ['name', 'url', 'note'])) };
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
