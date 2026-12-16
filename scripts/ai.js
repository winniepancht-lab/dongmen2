// 用 Gemini 把一則公告整理成：摘要、類別、對象、年級、截止日、是否緊急
import { config } from './config.js';
import { CATEGORIES, heuristic, sanitize } from './heuristics.js';

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING', description: '繁體中文摘要，40 字以內' },
    category: { type: 'STRING', enum: CATEGORIES },
    audience: { type: 'STRING', enum: ['parent', 'staff', 'external'] },
    grades: { type: 'ARRAY', items: { type: 'INTEGER' } },
    deadline: { type: 'STRING', nullable: true, description: 'YYYY-MM-DD 或 null' },
    urgent: { type: 'BOOLEAN' },
  },
  required: ['summary', 'category', 'audience', 'grades', 'deadline', 'urgent'],
};

export function buildPrompt(item) {
  const att = (item.attachments || []).map((a) => a.name).join('、');
  return `你在幫臺北市東門國小的家長整理學校與家長會的公告。請讀下面這則公告，依規則輸出 JSON。

規則：
- summary：用繁體中文寫給家長看的摘要，40 字以內。只寫家長需要知道的：要做什麼、什麼時候、對象是誰。不要重複標題，不要寫任何人名、電話、email、網址。內容只有「詳見附件」時，就根據標題與附件檔名簡短說明。
- category：從 ${CATEGORIES.join('、')} 選一個。繳費＝要交錢；回條＝要交同意書或回條；報名＝可以報名或申請；異動＝停課、時間地點改變；榮譽＝得獎、賀報；行政＝規範、制度、計畫；資訊＝其他參考資訊。
- audience：東門國小或家長會要家長、學生知道或配合的填 parent；主要寫給老師、行政人員的研習、招募、甄選填 staff；其他單位的活動、轉知的校外資訊填 external。
- grades：只限特定年級時，列出年級數字（1～6）；全校或沒有限制就給空陣列。
- deadline：家長要完成某個動作（報名、繳費、交回條、申請）的最後一天，格式 YYYY-MM-DD。民國年加 1911 換成西元年。沒有這種期限就填 null。活動舉辦日不是截止日。
- urgent：停課、停班、颱風、食安、校安等需要家長立刻知道的才填 true。

公告發布日：${item.posted}
發布單位：${item.unit}
標題：${item.title}
附件：${att || '無'}
內容：
${(item.text || '').slice(0, 2500) || '（無文字內容）'}`;
}

export async function analyze(item) {
  const p = config.ai.provider;
  if (p === 'gemini' && config.ai.key) return analyzeGemini(item);
  if (p === 'github' && config.ai.githubToken) return analyzeGitHub(item);
  return heuristic(item);
}

export const aiEnabled = () =>
  (config.ai.provider === 'gemini' && !!config.ai.key) || (config.ai.provider === 'github' && !!config.ai.githubToken);

async function fail(res, name) {
  const body = await res.text();
  const err = new Error(`${name} HTTP ${res.status}: ${body.slice(0, 200)}`);
  err.status = res.status;
  return err;
}

async function analyzeGemini(item) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.ai.model}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': config.ai.key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: buildPrompt(item) }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA },
    }),
  });
  if (!res.ok) throw await fail(res, 'Gemini');
  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  return { ...sanitize(JSON.parse(text), item), by: 'ai' };
}

// GitHub Models：在 GitHub Actions 裡用內建的 GITHUB_TOKEN 就能呼叫，不用另外申請金鑰
async function analyzeGitHub(item) {
  const res = await fetch('https://models.github.ai/inference/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      authorization: 'Bearer ' + config.ai.githubToken,
    },
    body: JSON.stringify({
      model: config.ai.githubModel,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: '你只輸出一個 JSON 物件，欄位：summary(字串)、category(字串)、audience("parent"、"staff"或"external")、grades(整數陣列)、deadline("YYYY-MM-DD"或null)、urgent(布林)。不要輸出其他文字。' },
        { role: 'user', content: buildPrompt(item) },
      ],
    }),
  });
  if (!res.ok) throw await fail(res, 'GitHub Models');
  const raw = await res.text();
  let json;
  try { json = JSON.parse(raw); } catch { throw new Error('GitHub Models 回應不是 JSON：' + raw.slice(0, 120)); }
  const text = json?.choices?.[0]?.message?.content || '';
  return { ...sanitize(JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()), item), by: 'ai' };
}
