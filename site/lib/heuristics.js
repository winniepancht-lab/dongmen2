// 沒有 AI 金鑰、或 AI 失敗時的備案：用規則判斷。也用來檢查 AI 的輸出是否合理。
import { daysBetween } from './util.js';

export const RULE_VERSION = 6; // 改了規則就加 1，舊資料會用新規則重算
export const CATEGORIES = ['繳費', '回條', '報名', '活動', '異動', '會議', '榮譽', '行政', '資訊'];
const CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

function validDate(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// 找出文字中所有日期（民國年、西元年、M/D、M月D日），回傳 YYYY-MM-DD
export function findDates(text, posted) {
  const baseY = Number(posted.slice(0, 4));
  const out = [];
  const push = (y, m, d, idx) => { if (validDate(y, m, d)) out.push({ date: iso(y, m, d), idx }); };
  for (const m of text.matchAll(/(\d{3,4})\s*[年\/.-]\s*(\d{1,2})\s*[月\/.-]\s*(\d{1,2})\s*日?/g)) {
    let y = Number(m[1]); if (y < 1911) y += 1911;
    push(y, Number(m[2]), Number(m[3]), m.index);
  }
  for (const m of text.matchAll(/(?<![\d\/年])(\d{1,2})\s*(?:\/|月)\s*(\d{1,2})\s*日?(?![\d\/])/g)) {
    let y = baseY;
    const cand = iso(y, Number(m[1]), Number(m[2]));
    if (validDate(y, Number(m[1]), Number(m[2])) && daysBetween(posted, cand) < -60) y += 1;
    push(y, Number(m[1]), Number(m[2]), m.index);
  }
  return out.sort((a, b) => a.idx - b.idx);
}

// 從一個日期開始，到「至／～」為止（中間可以有星期和時間），後面緊接著另一個日期
const RANGE = /^(\d{3,4}\s*[年\/.-]\s*)?\d{1,2}\s*[月\/.-]\s*\d{1,2}\s*日?\s*([（(][^)）]{0,8}[)）])?\s*(\d{1,2}[:：]\d{2})?\s*起?\s*(至|到|~|～|-|–|—)\s*$/;

export function guessDeadline(text, posted) {
  const kw = /(截止|為止|期限|報名|繳交|繳費|交回|填寫|申請|前(完成|填寫|報名|繳|交|回覆|提出|申請|登記))|至.{0,12}止/;
  const dates = findDates(text, posted);
  for (const [i, d] of dates.entries()) {
    const around = text.slice(Math.max(0, d.idx - 12), d.idx + 22);
    if (/^\s*\d{1,2}[:：]\d{2}\s*前/.test(text.slice(d.idx).replace(/^[^）)]*[）)]/, ''))) continue; // 「12/22（二）7:30前」是集合時間
    if (kw.test(around) && daysBetween(posted, d.date) >= 0) {
      // 「1/4 12:30 至 1/6 12:30」是一段期間：截止日是後面那天
      const end = dates.slice(i + 1).find((n) => n.date > d.date && RANGE.test(text.slice(d.idx, n.idx)));
      return end ? end.date : d.date;
    }
  }
  return null;
}

export function guessGrades(text) {
  const g = new Set();
  for (const m of text.matchAll(/([一二三四五六])\s*(?:至|到|~|～|-)\s*([一二三四五六])\s*年級/g)) {
    for (let i = CN[m[1]]; i <= CN[m[2]]; i++) g.add(i);
  }
  for (const m of text.matchAll(/([一二三四五六])年級/g)) g.add(CN[m[1]]);
  for (const m of text.matchAll(/([1-6])\s*(?:至|到|~|～|-)\s*([1-6])\s*年級/g)) {
    for (let i = Number(m[1]); i <= Number(m[2]); i++) g.add(i);
  }
  if (/小一新生|新生入學/.test(text)) g.add(1);
  return [...g].sort();
}

// parent＝家長要知道；staff＝給老師或行政；external＝轉知的校外資訊（顯示在消息，但不列入待辦）
export function guessAudience(title, text = '') {
  // 社團報名、繳費是給學生和家長的，內文常會提到「任課教師」，不能因此當成給老師的公告（老師的「開課申請」不算）
  if (/社團.{0,8}(報名|繳費|選課|加退選)/.test(title) && !/(開課|開班|教師|師資)/.test(title)) return 'parent';
  if (/(代理教師|教師甄選|研習|工作坊|種子教師|教師專業|教育人員|教學實踐|教師參考|歡迎教師)/.test(title)) return 'staff';
  if (/(教師|老師們|種子教師|研習|工作坊|教學設計|行政人員|校長|甄選簡章|廚工|代理教師|教育人員)/.test(text) &&
    !/(家長|親子|小朋友|同學|學童|學生參加|學生報名)/.test(title + text)) return 'staff';
  if (/^[【\[(（]?轉知/.test(title) || /依據.{0,40}(函|字第)/.test(text.slice(0, 120))) return 'external';
  return 'parent';
}

export function guessCategory(title, text) {
  const t = title + ' ' + text.slice(0, 300);
  if (/(停課|停班|颱風|延期|取消|異動|調整|暫停|停餐|事件說明)/.test(t)) return '異動';
  if (/(繳費|費用繳交|代收|繳交.*元)/.test(t)) return '繳費';
  if (/(回條|同意書)/.test(t)) return '回條';
  if (/(報名|招生|招募|申請|徵件|徵選)/.test(t)) return '報名';
  if (/(會議|座談|說明會)/.test(t)) return '會議';
  if (/(恭喜|榮獲|佳績|冠軍|第[一二三]名|金牌)/.test(t)) return '榮譽';
  if (/(活動|講座|營隊|體驗|表演|運動會)/.test(t)) return '活動';
  if (/(公告|規範|計畫|辦法)/.test(t)) return '行政';
  return '資訊';
}

export function heuristic(item) {
  const all = item.title + '\n' + (item.text || '');
  let t = (item.text || '')
    .replace(/[（(]?[一二三四五六七八九十]+[、)）]\s*/g, '')
    .replace(/(旨揭|相關資訊如下|說明如下)[:：]?/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ').trim();
  if (t.startsWith(item.title)) t = t.slice(item.title.length).replace(/^[！!。，,\s]+/, '');
  let summary = (t.split(/(?<=[。！？!?])/)[0] || '').trim();
  if (summary.length > 50) summary = summary.slice(0, 48) + '…';
  if (summary.length < 6 || /^(相關資訊)?(請)?(詳|參閱|參見|如)(見)?附件/.test(summary)) summary = (item.attachments || []).length ? '詳見原文附件。' : '';
  const category = guessCategory(item.title, item.text || '');
  // 得獎公告常列出學生班級與姓名：摘要不轉載，請家長看原文
  if (category === '榮譽' || /\d{3}\s*[\u4e00-\u9fff]{2,3}\s*(同學|榮獲)/.test(summary)) summary = '得獎名單詳見原文。';
  return {
    summary,
    category,
    audience: guessAudience(item.title, item.text || ''),
    grades: guessGrades(all),
    deadline: guessDeadline(all, item.posted),
    urgent: /(停課|停班|颱風假|停餐|事件說明|緊急通知)/.test(item.title),
    by: 'rule',
    rv: RULE_VERSION,
  };
}

// 檢查並修正 AI 的輸出
export function sanitize(ai, item) {
  const out = { ...ai };
  if (!CATEGORIES.includes(out.category)) out.category = '資訊';
  if (!['parent', 'staff', 'external'].includes(out.audience)) out.audience = 'parent';
  out.grades = [...new Set((out.grades || []).map(Number).filter((n) => n >= 1 && n <= 6))].sort();
  if (out.grades.length === 6) out.grades = [];
  if (out.deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(out.deadline) || daysBetween(item.posted, out.deadline) < -7 || daysBetween(item.posted, out.deadline) > 400)) out.deadline = null;
  out.summary = String(out.summary || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  out.urgent = !!out.urgent;
  return out;
}
