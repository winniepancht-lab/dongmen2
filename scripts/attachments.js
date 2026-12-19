// 學校公告的截止日常寫在 PDF 附件裡：下載近期公告的 PDF，抽出文字找截止日。
// 結果存在 data/attach-cache.json，同一個附件不會重複下載。需要系統有 pdftotext（poppler-utils）。
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { guessDeadline } from './heuristics.js';
import { daysBetween } from './util.js';

const run = promisify(execFile);
const CACHE = 'data/attach-cache.json';
const MAX_BYTES = 8 * 1024 * 1024;

export async function pdfText(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'dongmen-info-bot/0.1 (parents association news digest)' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('檔案太大');
  const dir = await mkdtemp(join(tmpdir(), 'att-'));
  try {
    const f = join(dir, 'a.pdf');
    await writeFile(f, buf);
    const { stdout } = await run('pdftotext', ['-l', '4', '-enc', 'UTF-8', f, '-'], { maxBuffer: 4 * 1024 * 1024, timeout: 30000 });
    return stdout;
  } finally { await rm(dir, { recursive: true, force: true }); }
}

export async function hasPdftotext() {
  try { await run('pdftotext', ['-v']); return true; } catch (e) { return !!(e && e.stderr && /pdftotext/.test(e.stderr)); }
}

// items：會直接修改 item.ai.deadline 與 item.ai.deadlineFrom
export async function enrichFromAttachments(items, today, { extract = pdfText, limit = 12 } = {}) {
  let cache = {};
  try { cache = JSON.parse(await readFile(CACHE, 'utf8')); } catch {}
  let fetched = 0, found = 0;
  for (const it of items) {
    if (it.source !== 'school' || !it.ai || it.ai.deadline || it.ai.audience === 'staff') continue;
    if (daysBetween(it.posted, today) > 21) continue;
    const pdfs = (it.attachments || []).filter((a) => /\.pdf($|\?)/i.test(a.name || a.url || '')).slice(0, 3);
    for (const a of pdfs) {
      let c = cache[a.url];
      if (!c && fetched < limit) {
        fetched++;
        try {
          const text = await extract(a.url);
          c = { deadline: guessDeadline(text.replace(/\s+/g, ' '), it.posted), at: today };
        } catch (e) { c = { deadline: null, at: today, error: String(e.message || e).slice(0, 80) }; }
        cache[a.url] = c;
      }
      if (c && c.deadline && daysBetween(today, c.deadline) >= 0) {
        it.ai = { ...it.ai, deadline: c.deadline, deadlineFrom: a.name || '附件' };
        found++;
        break;
      }
    }
  }
  // 只保留 60 天內檢查過的紀錄
  for (const [k, v] of Object.entries(cache)) if (daysBetween(v.at, today) > 60) delete cache[k];
  await writeFile(CACHE, JSON.stringify(cache, null, 1));
  return { fetched, found };
}
