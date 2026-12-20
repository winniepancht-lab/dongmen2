// 把 src/ 底下的伺服器程式合併成一份 Code.gs（給使用者整份貼進 Apps Script）
// 2.0 起畫面都在網站上（site/admin.html、site/rep.html），Code.gs 只剩資料處理。
// 用法：node apps-script/build.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const dir = dirname(fileURLToPath(import.meta.url));
const src = join(dir, 'src');
const server = readdirSync(src).filter((f) => /^\d\d-.*\.js$/.test(f)).sort();
const version = /APP_VERSION = '([\d.]+)'/.exec(readFileSync(join(src, '00-config.js'), 'utf8'))[1];
let out = server.map((f) => readFileSync(join(src, f), 'utf8').trimEnd()).join('\n\n') + '\n';
writeFileSync(join(dir, 'Code.gs'), out);
// 布達辨識規則：伺服器（LINE 小幫手）和管理頁（匯入 LINE 紀錄）共用同一份
writeFileSync(join(dir, '../site/admin/js/detector.js'), '// 由 apps-script/src/40-detector.js 複製（node apps-script/build.mjs），請改原始檔\n' + readFileSync(join(src, '40-detector.js'), 'utf8'));
// 管理頁、家代頁一開始就要用的設定（分類、進度…），從 00-config.js 產生，登入後再以伺服器的為準
const ctx = {}; vm.createContext(ctx);
vm.runInContext(readFileSync(join(src, '00-config.js'), 'utf8') + ';this.C={version:APP_VERSION,siteUrl:CONFIG.SITE_URL,cats:CONFIG.CATEGORIES,officer:CONFIG.OFFICER_PATTERN,issueCats:CONFIG.ISSUE_CATS,issueStatus:CONFIG.ISSUE_STATUS,replyBy:CONFIG.REPLY_BY,semester:CONFIG.SEMESTER_START,tlKinds:TL_KINDS,fileMb:CONFIG.ASK_FILE_MB,limit:CONFIG.ASK_DAILY_LIMIT};', ctx);
writeFileSync(join(dir, '../site/admin/js/cfg.js'), '// 由 apps-script/src/00-config.js 產生（node apps-script/build.mjs），請改原始檔\nwindow.CFG = ' + JSON.stringify(ctx.C, null, 1) + ';\n');
console.log('Code.gs 產生完成：' + (out.length / 1024).toFixed(0) + ' KB，版本 ' + version);
