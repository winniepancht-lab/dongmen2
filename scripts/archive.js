// 歷史公告：把每次抓到的公告都留下來（學校下架了也保留），網站可以依月份查、搜尋更早的消息。
// 家長會布達以布達管理為準：下架、刪除的會從歷史拿掉。
import { readFile } from 'node:fs/promises';
import { config } from './config.js';
import { fetchSchoolHistory } from './sources/school.js';
import { heuristic } from './heuristics.js';
import { fingerprint, writeJsonIfChanged } from './util.js';

const FILE = 'site/data/archive.json';
const slim = (it) => {
  const o = { ...it };
  delete o.reviewed;
  if (o.text && o.text.length > 6000) o.text = o.text.slice(0, 6000);
  return o;
};

// items：這次抓到（含 AI／規則判斷）的全部公告；failed：這次抓失敗的來源
export async function updateArchive(items, { failed = new Set(), fixture = null, since = config.archiveSince } = {}) {
  let arc = { items: [] };
  try { arc = JSON.parse(await readFile(FILE, 'utf8')); } catch { /* 第一次 */ }
  const byId = new Map(arc.items.map((it) => [it.id, it]));
  const boardOk = !failed.has('board');
  // 布達：以這次讀到的為準（沒讀到就保留上次的）
  if (boardOk) for (const [id, it] of byId) if (it.source === 'board') byId.delete(id);
  for (const it of items) if (it.ai) byId.set(it.id, slim(it));

  // 第一次：往回補抓本學期的學校公告
  let backfill = arc.backfill || null;
  if (!backfill || backfill.since !== since || backfill.error) {
    try {
      const old = fixture || await fetchSchoolHistory(since);
      let n = 0;
      for (const it of old) {
        if (byId.has(it.id)) continue;
        byId.set(it.id, slim({ ...it, fp: fingerprint(it.title + '|' + (it.text || '')), ai: heuristic(it), history: true }));
        n++;
      }
      backfill = { since, at: new Date().toISOString(), added: n, got: old.length };
    } catch (e) {
      backfill = { since, at: new Date().toISOString(), error: String(e.message || e).slice(0, 120) };
    }
  }
  const list = [...byId.values()].filter((it) => (it.posted || '') >= since)
    .sort((a, b) => (b.postedAt || b.posted || '').localeCompare(a.postedAt || a.posted || ''));
  await writeJsonIfChanged(FILE, { updatedAt: new Date().toISOString(), since, backfill, items: list });
  return { count: list.length, backfill };
}
