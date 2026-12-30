// 網頁裡沒有 Node 的 process；js/ 裡的程式出現 process. 會讓頁面載入失敗。
import { readdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
const root = fileURLToPath(new URL('../../js/', import.meta.url));
const bad = readdirSync(root).filter((f) => f.endsWith('.js') && /\bprocess\./.test(readFileSync(root + f, 'utf8')));
if (bad.length) { console.log(`網頁程式用到 process：${bad.join('、')}`); process.exitCode = 1; } else console.log('通過：網頁程式沒有用到 process');
