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
        url: p.websiteLink || c.pageUrl,
        attachments: [],
        images: imgs.slice(0, 2),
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
  return normalize(await fetchJson(config.pa.api));
}
