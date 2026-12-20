// 學校官網：直接呼叫網站自己用的公告 API（不需要無頭瀏覽器）
import { config } from '../config.js';
import { fetchJson, htmlToText, taipeiDate } from '../util.js';

const FAR_FUTURE = 253402271940000; // 平台用來表示「不下架」

// history=true：不限「目前上架中」，用來補抓本學期較早、已經下架的公告（歷史公告查詢用）
export function buildBody(page, history) {
  const match = { released: true, status: 'passed', show: true };
  return {
    option: {
      number: 15,
      sort: { stime: -1, ctime: -1 },
      page,
      keyword: '',
      match: {},
      query: [history ? { match } : { between: { max: 'dtime', min: 'stime', value: 'now' }, match }],
    },
    vector: 'private',
    static: false,
  };
}

export function normalize(raw) {
  const c = config.school;
  return (raw?.data?.result || []).map((r) => {
    const d = r.data || {};
    const ext = (d.ext || []).map((e) => ({ name: e.name, url: e.url?.startsWith('http') ? e.url : c.base + e.url }));
    const links = (d.links || []).map((l) => (typeof l === 'string' ? { name: l, url: l } : { name: l.name || l.url, url: l.url })).filter((l) => l.url);
    return {
      id: 'school:' + r._id,
      source: 'school',
      // 只保留處室和組別，不放承辦人姓名
      unit: [d.annoName, /組$/.test(d.person || '') ? d.person : ''].filter(Boolean).join(' ').trim() || '學校',
      title: (d.name || '').trim(),
      text: htmlToText(d.content).slice(0, 6000),
      url: c.base + c.detailPath + r._id + '?vector=private&static=false',
      attachments: [...ext, ...links],
      posted: taipeiDate(new Date(d.stime)),
      postedAt: new Date(d.stime).toISOString(),
      expires: d.dtime && d.dtime < FAR_FUTURE ? taipeiDate(new Date(d.dtime)) : null,
      pinned: !!d.top,
    };
  }).filter((x) => x.title).map((x) => {
    // 內文比標題多出一段有意義的文字，就在網站上直接顯示全文（不用再去學校官網）
    const body = x.text.replace(/\s/g, '');
    x.full = body.length >= 30 && !/^.{0,40}(詳見附件|如附件|請參閱附件|詳如附件)[。.]?$/.test(body) && body !== x.title.replace(/\s/g, '');
    return x;
  });
}

// 補抓較早的公告：一頁一頁往回，到 since（YYYY-MM-DD）之前或抓不到就停
export async function fetchSchoolHistory(since, maxPages = 25) {
  const c = config.school;
  const out = [];
  for (let p = 1; p <= maxPages; p++) {
    const raw = await fetchJson(c.base + c.findPath, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(buildBody(p, true)) });
    const got = normalize(raw);
    if (!got.length) break;
    out.push(...got);
    if (got[got.length - 1].posted < since) break;
  }
  return out.filter((x) => x.posted >= since);
}

export async function fetchSchool(fixture) {
  if (fixture) return normalize(fixture);
  const c = config.school;
  const out = [];
  for (let p = 1; p <= c.pages; p++) {
    const raw = await fetchJson(c.base + c.findPath, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(buildBody(p)),
    });
    out.push(...normalize(raw));
  }
  return out;
}
