// 把 src/ 底下的原始檔合併成一份 Code.gs（給使用者整份貼進 Apps Script）
// 用法：node apps-script/build.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const src = join(dir, 'src');
const server = readdirSync(src).filter((f) => /^\d\d-.*\.js$/.test(f)).sort();
const UI = {
  'admin.html': 'ui/admin.html', 'ask.html': 'ui/ask.html', 'style.css': 'ui/style.css',
  'common.js': 'client/common.js', 'detector.js': '40-detector.js', 'qr.js': 'client/qr.js', 'board.js': 'client/board.js',
  'import.js': 'client/import.js', 'issues.js': 'client/issues.js', 'settings.js': 'client/settings.js', 'ask.js': 'client/ask.js',
};
const version = new Date().toISOString().slice(0, 16).replace('T', ' ');
let out = server.map((f) => readFileSync(join(src, f), 'utf8').trimEnd()).join('\n\n');
out += '\n\n// ======================= 畫面與前端程式（由 build.mjs 產生，請勿直接修改） =======================\n';
out += 'var BUILD_VERSION = ' + JSON.stringify(version) + ';\n';
out += 'var UI = {\n' + Object.entries(UI).map(([k, p]) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(readFileSync(join(src, p), 'utf8')) + ',').join('\n') + '\n};\n';
writeFileSync(join(dir, 'Code.gs'), out);
console.log('Code.gs 產生完成：' + (out.length / 1024).toFixed(0) + ' KB，版本 ' + version);
