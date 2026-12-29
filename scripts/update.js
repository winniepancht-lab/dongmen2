// 主程式：抓取所有來源 → 只把新的或有改過的公告交給 AI → 合併 → 寫出網站資料
// 用法：node scripts/update.js       （正式抓取）
//       FIXTURES=1 node scripts/update.js （用 test/fixtures 的範例資料，不連網）
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { config } from './config.js';
import { fingerprint, sleep, taipeiDate, daysBetween, writeJsonIfChanged } from './util.js';
import { fetchSchool } from './sources/school.js';
import { fetchPA } from './sources/pa.js';
import { fetchFB } from './sources/fb.js';
import { fetchManual } from './sources/manual.js';
import { fetchBoard, fetchBoardApi, cleanIssues, cleanSite } from './sources/board.js';
import { analyze, aiEnabled } from './ai.js';
import { writeCalendars } from './calendar.js';
import { enrichFromAttachments, hasPdftotext } from './attachments.js';
import { heuristic, RULE_VERSION } from './heuristics.js';
import { updateArchive } from './archive.js';

const FIX = !!process.env.FIXTURES;
const today = process.env.TODAY || taipeiDate();

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

const SOURCES = [
  { key: 'school', name: '學校官網', run: fetchSchool },
  { key: 'pa', name: '家長會網站', run: fetchPA },
  { key: 'fb', name: '家長會粉專', run: fetchFB },
  { key: 'board', name: '家長會布達', run: fetchBoard },
  { key: 'manual', name: '手動補充', run: fetchManual },
];

export async function main() {
  const prev = await readJson(config.output, { items: [] });
  const prevById = new Map(prev.items.map((it) => [it.id, it]));
  const status = {};
  const fetched = [];
  const failed = new Set();

  for (const s of SOURCES) {
    try {
      const fixture = FIX ? await readJson(`test/fixtures/${s.key}.json`, null) : undefined;
      if (FIX && fixture && s.key === 'pa') fixture.__today = today;
      const items = FIX && !fixture ? null : await s.run(fixture);
      if (items === null) { status[s.key] = { name: s.name, state: 'skipped', note: '尚未設定' }; continue; }
      fetched.push(...items);
      status[s.key] = { name: s.name, state: 'ok', count: items.length, at: new Date().toISOString() };
    } catch (e) {
      failed.add(s.key);
      status[s.key] = { name: s.name, state: 'error', note: String(e.message || e).slice(0, 200), at: new Date().toISOString(), ...failState(prev.sources?.[s.key]) };
      console.error(`✗ ${s.name} 抓取失敗：`, e.message);
    }
  }

  // 抓取失敗的來源，保留上一次的資料，網站不會突然空掉
  for (const it of prev.items) if (failed.has(it.source)) fetched.push(it);

  // 決定哪些要交給 AI
  const queue = [];
  const items = fetched.map((it) => {
    if (it.reviewed) return it; // 幹部手動確認過的
    const fp = fingerprint(it.title + '|' + (it.text || ''));
    const old = prevById.get(it.id);
    const reuse = old && old.fp === fp && old.ai && !(old.ai.by === 'rule' && (aiEnabled() || old.ai.rv !== RULE_VERSION));
    const out = { ...it, fp, ai: reuse ? old.ai : null };
    if (!reuse) queue.push(out);
    return out;
  });

  // 新的先處理
  queue.sort((a, b) => (b.postedAt || '').localeCompare(a.postedAt || ''));
  let aiStopped = !aiEnabled();
  let done = 0;
  let fails = 0;
  for (const it of queue) {
    if (!aiStopped && done < config.ai.maxPerRun) {
      try {
        it.ai = await analyze(it);
        done++;
        fails = 0;
        if (aiEnabled()) await sleep(config.ai.delayMs);
        continue;
      } catch (e) {
        console.error(`AI 整理失敗（${it.title.slice(0, 20)}）：`, e.message);
        fails++;
        // 額度用完、權限不足、模型名稱錯誤，或連續失敗 3 次：這次就不再呼叫 AI
        if ([400, 401, 403, 404, 429].includes(e.status) || fails >= 3) aiStopped = true;
      }
    }
    it.ai = heuristic(it); // 備案；下次執行會再試 AI
  }
  status.ai = { name: 'AI 整理', state: aiEnabled() ? (aiStopped && queue.length ? 'partial' : 'ok') : 'skipped', count: done, note: aiEnabled() ? config.ai.provider : '沒有可用的 AI，暫用規則判斷' };

  // 學校公告沒寫截止日時，到 PDF 附件裡找
  if (!FIX && (await hasPdftotext())) {
    try {
      const r = await enrichFromAttachments(items, today);
      status.attach = { name: '附件截止日', state: 'ok', count: r.found, note: '這次讀了 ' + r.fetched + ' 個 PDF' };
    } catch (e) { status.attach = { name: '附件截止日', state: 'partial', note: String(e.message || e).slice(0, 120) }; }
  }

  dropDeadlines(items);

  // 清理：學校已下架的、太舊又沒有未來截止日的
  const kept = items.filter((it) => {
    if (it.expires && daysBetween(it.expires, today) > 0) return false;
    const futureDl = it.ai?.deadline && daysBetween(today, it.ai.deadline) >= 0;
    return futureDl || daysBetween(it.posted, today) <= config.keepDays;
  });

  // 去重（同一來源同一 id）
  const seen = new Set();
  const final = kept.filter((it) => (seen.has(it.id) ? false : seen.add(it.id)))
    .sort((a, b) => (b.postedAt || '').localeCompare(a.postedAt || ''));

  await mkdir(dirname(config.output), { recursive: true });
  await writeFile(config.output, JSON.stringify({ updatedAt: new Date().toISOString(), today, sources: status, items: final }, null, 1));

  await writeCalendars(final, today);

  // 歷史公告（依月份查、搜尋更早的消息）
  try {
    const fx = FIX ? await readJson('test/fixtures/school-history.json', []) : null;
    const r = await updateArchive(items, { failed, fixture: fx });
    const b = r.backfill || {};
    status.archive = { name: '歷史公告', state: b.error ? 'partial' : 'ok', count: r.count, note: b.error ? '補抓較早公告失敗：' + b.error : b.got !== undefined && b.at > new Date(Date.now() - 600000).toISOString() ? '補抓本學期較早公告 ' + b.added + ' 則' : '' };
  } catch (e) { status.archive = { name: '歷史公告', state: 'error', note: String(e.message || e).slice(0, 120) }; }

  // 家長提問專區與相關網站連結：讀不到時保留上一版檔案
  for (const [kind, file, clean, name] of [['issues', 'issues.json', cleanIssues, '家長提問'], ['site', 'site.json', cleanSite, '網站連結']]) {
    try {
      const fixture = FIX ? await readJson(`test/fixtures/${kind}.json`, null) : null;
      const raw = FIX && !fixture ? null : await fetchBoardApi(kind, fixture);
      if (!raw) { status[kind] = { name, state: 'skipped', note: '尚未設定' }; continue; }
      const d = clean(raw);
      await writeJsonIfChanged(join(dirname(config.output), file), d, 1);
      status[kind] = { name, state: 'ok', count: d.issues ? d.issues.length : d.links.length };
    } catch (e) {
      status[kind] = { name, state: 'error', note: String(e.message || e).slice(0, 120) + '（保留上一版；布達管理需要更新到新版）' };
    }
  }
  await writeFile(config.output, JSON.stringify({ updatedAt: new Date().toISOString(), today, sources: status, items: final }, null, 1));

  console.log(`完成：共 ${final.length} 則，AI 整理 ${done} 則`);
  for (const s of Object.values(status)) console.log(`  ${s.name}：${s.state}${s.count !== undefined ? ' ' + s.count : ''}${s.note ? '（' + s.note + '）' : ''}`);
  // 剛壞的先不通知：下一小時通常就好了，網站也還有上次的資料
  return Object.values(status).some((s) => s.alert) ? 2 : 0;
}

// 來源抓取失敗時，記下從何時開始壞。連續壞滿 3 小時才通知（讓這次執行標成失敗），之後還沒好就每 24 小時提醒一次。
export function failState(prev, now = Date.now()) {
  const was = prev?.state === 'error' ? prev : {};
  const since = was.since || new Date(now).toISOString();
  const hours = (t) => (now - Date.parse(t)) / 3600000;
  const alert = hours(since) >= 3 && (!was.alertedAt || hours(was.alertedAt) >= 24);
  const alertedAt = alert ? new Date(now).toISOString() : was.alertedAt;
  return { since, ...(alertedAt && { alertedAt }), ...(alert && { alert }) };
}

// config.noDeadline 列出的公告不採用截止日（附件、AI、規則判讀的都不算）
export function dropDeadlines(items, ids = config.noDeadline) {
  for (const it of items) if (ids.includes(it.id) && it.ai) { it.ai = { ...it.ai, deadline: null }; delete it.ai.deadlineFrom; }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code)).catch((e) => { console.error(e); process.exit(1); });
}
