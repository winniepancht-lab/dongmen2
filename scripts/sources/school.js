// 學校官網：直接呼叫網站自己用的公告 API（不需要無頭瀏覽器）
import { config } from '../config.js';
import { fetchJson, htmlToText, taipeiDate } from '../util.js';

const FAR_FUTURE = 253402271940000; // 平台用來表示「不下架」

export function buildBody(page) {
  return {
    option: {
      number: 15,
      sort: { stime: -1, ctime: -1 },
      page,
      keyword: '',
      match: {},
      query: [{ between: { max: 'dtime', min: 'stime', value: 'now' }, match: { released: true, status: 'passed', show: true } }],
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
      text: htmlToText(d.content).slice(0, 3000),
      url: c.base + c.detailPath + r._id + '?vector=private&static=false',
      attachments: [...ext, ...links],
      posted: taipeiDate(new Date(d.stime)),
      postedAt: new Date(d.stime).toISOString(),
      expires: d.dtime && d.dtime < FAR_FUTURE ? taipeiDate(new Date(d.dtime)) : null,
      pinned: !!d.top,
    };
  }).filter((x) => x.title);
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
