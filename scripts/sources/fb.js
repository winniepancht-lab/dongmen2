// 家長會 FB 粉專：用粉專管理者的權杖呼叫 Graph API。沒設定權杖就跳過。
import { config } from '../config.js';
import { fetchJson, taipeiDate } from '../util.js';

export function normalize(raw) {
  return (raw?.data || [])
    .filter((p) => p.message)
    .map((p) => {
      const msg = p.message.trim();
      const firstLine = msg.split('\n').find((l) => l.trim()) || msg;
      return {
        id: 'fb:' + p.id,
        source: 'fb',
        unit: '家長會粉專',
        title: firstLine.replace(/[#＃]\S+/g, '').trim().slice(0, 60),
        text: msg.slice(0, 3000),
        url: p.permalink_url || 'https://www.facebook.com/' + p.id,
        attachments: [],
        posted: taipeiDate(new Date(p.created_time)),
        postedAt: new Date(p.created_time).toISOString(),
        expires: null,
        pinned: false,
      };
    });
}

export function isConfigured() {
  return !!(config.fb.pageId && config.fb.token);
}

export async function fetchFB(fixture) {
  if (fixture) return normalize(fixture);
  if (!isConfigured()) return null; // null = 未設定，跳過
  const c = config.fb;
  const url = `https://graph.facebook.com/${c.apiVersion}/${c.pageId}/posts?fields=message,created_time,permalink_url&limit=${c.limit}&access_token=${encodeURIComponent(c.token)}`;
  return normalize(await fetchJson(url));
}
