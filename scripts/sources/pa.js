// 家長會網站（uSchoolNet）：公開的公告 API
import { config } from '../config.js';
import { fetchJson, htmlToText, taipeiDate, daysBetween } from '../util.js';

export function normalize(posts, today = taipeiDate()) {
  const c = config.pa;
  return (posts || [])
    .filter((p) => !p.isHidden)
    .map((p) => {
      const at = p.postedAt || p.createdAt;
      const imgs = [...String(p.content || '').matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
      return {
        id: 'pa:' + p.id,
        source: 'pa',
        unit: '家長會' + (p.category ? '・' + p.category.replace(/\s+/g, '') : ''),
        title: (p.title || '').trim(),
        text: htmlToText(p.content).slice(0, 3000),
        full: htmlToText(p.content).replace(/\s/g, '').length >= 30,
        // 每篇文章自己的網址：家長會網站沒有提供，知道格式後填在 config.pa.postUrl（{id} 會換成文章編號）
        url: p.websiteLink || (c.postUrl ? c.postUrl.replace('{id}', p.id) : c.pageUrl),
        attachments: [],
        images: imgs.filter((u) => /^https:\/\//.test(u)).slice(0, 8),
        posted: taipeiDate(new Date(at)),
        postedAt: new Date(at).toISOString(),
        expires: p.visibleUntil ? taipeiDate(new Date(p.visibleUntil)) : null,
        pinned: !!p.isPinned,
      };
    })
    .filter((x) => x.title && daysBetween(x.posted, today) <= c.maxAgeDays);
}

export async function fetchPA(fixture) {
  if (fixture) return normalize(fixture, fixture.__today);
  const posts = await fetchJson(config.pa.api);
  // 記錄 API 有哪些欄位（不含內容），方便找出每篇文章自己的網址
  const p0 = (Array.isArray(posts) ? posts : [])[0];
  if (p0) console.log('家長會網站 API 欄位：' + Object.keys(p0).join(', ') + '｜' + Object.entries(p0).filter(([k, v]) => /id|slug|link|url|path|share/i.test(k) && typeof v !== 'object').map(([k, v]) => k + '=' + String(v).slice(0, 80)).join(' '));
  return normalize(posts);
}
