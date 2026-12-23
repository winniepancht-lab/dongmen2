// 產生可訂閱的行事曆（.ics）：家長在手機行事曆訂閱一次，之後所有截止日會自動出現、還會提醒。
// 全校一個檔，加上一到六年級各一個檔（只含全校＋該年級）。
import { writeFile } from 'node:fs/promises';
import { config } from './config.js';
import { daysBetween } from './util.js';

const esc = (s = '') => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// 每行不超過 75 bytes（ICS 規定），中文要以 UTF-8 位元組計算
function fold(line) {
  const out = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const ymd = (s) => s.replace(/-/g, '');
function nextDay(s) {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// DTSTAMP 用公告自己的發布時間，不用「現在」：內容沒變時檔案就一模一樣，
// 不會每小時多一筆更新紀錄，訂閱的手機也不會以為行程改過
const NOW_STAMP = new Date().toISOString();
function stampOf(it) {
  let t = it.postedAt && !Number.isNaN(Date.parse(it.postedAt)) ? new Date(it.postedAt).toISOString()
    : /^\d{4}-\d{2}-\d{2}$/.test(it.posted || '') ? new Date(it.posted + 'T00:00:00+08:00').toISOString() : NOW_STAMP;
  return t.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

export function buildIcs(items, today, grade) {
  const name = config.site.name + (grade ? `（${'一二三四五六'[grade - 1]}年級）` : '（全校）') + '截止日';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dongmen-info//ZH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + esc(name), 'X-WR-TIMEZONE:Asia/Taipei', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H',
  ];
  const list = items.filter((it) => it.ai && it.ai.deadline && it.ai.audience === 'parent' && daysBetween(today, it.ai.deadline) >= -30)
    .filter((it) => !config.site.calendarSkip.includes(it.id))
    .filter((it) => !grade || !it.ai.grades.length || it.ai.grades.includes(grade));
  for (const it of list) {
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + esc(it.id.replace(/[^\w:-]/g, '')) + '@dongmen-info',
      'DTSTAMP:' + stampOf(it),
      'DTSTART;VALUE=DATE:' + ymd(it.ai.deadline),
      'DTEND;VALUE=DATE:' + ymd(nextDay(it.ai.deadline)),
      'SUMMARY:' + esc('【截止】' + it.title),
      'DESCRIPTION:' + esc([it.ai.summary, it.url ? '原文：' + it.url : ''].filter(Boolean).join('\n')),
      ...(it.url ? ['URL:' + it.url] : []),
      'TRANSP:TRANSPARENT',
      // 前一天早上 9 點提醒（部分行事曆 App 會忽略訂閱行事曆的提醒）
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc('明天截止：' + it.title), 'TRIGGER:-PT15H', 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export async function writeCalendars(items, today) {
  const dir = config.site.calendarDir;
  await writeFile(`${dir}/calendar.ics`, buildIcs(items, today, 0));
  for (let g = 1; g <= 6; g++) await writeFile(`${dir}/calendar-g${g}.ics`, buildIcs(items, today, g));
}
