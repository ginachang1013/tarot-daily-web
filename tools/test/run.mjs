// 每次上線前執行：node tools/test/run.mjs。全部通過才上線；不通過會列出是哪一項。
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
const dir = fileURLToPath(new URL('.', import.meta.url));
const parts = [['browser-safe.mjs'], ['refs.mjs'], ['books.mjs'], ['quick.mjs'], ['quickprose.mjs'], ['reply.mjs'], ['layout.mjs'], ['spread.mjs', 'bazi'], ['spread.mjs', 'page'], ['spread.mjs', 'astro'], ['text.mjs', '1', '6'], ['text.mjs', '2', '6'], ['text.mjs', '3', '6'], ['natcat.mjs', '300', '21'], ['natsec.mjs', '200', '11'], ['natplanet.mjs', '200', '7'], ['repeat.mjs', 'ziwei', 'y'], ['repeat.mjs', 'ziwei', 'm'], ['repeat.mjs', 'ziwei', 'n'], ['repeat.mjs', 'bazi', 'y'], ['length.mjs', '20'], ['repeat.mjs', 'bazi', 'l'], ['repeat.mjs', 'ziwei', 'l'], ['repeat.mjs', 'astro', 'l'], ['zwcore.mjs', '60'], ['bzcore.mjs', '30']];
const res = await Promise.all(parts.map((p) => new Promise((ok) => { const c = spawn(process.execPath, [dir + p[0], ...p.slice(1)]); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => ok({ p, out, code })); })));
for (const { p, out } of res) console.log(`— ${p.join(' ')}\n${out}`);
const bad = res.filter((x) => x.code).length;
console.log(bad ? `有 ${bad} 部分沒通過` : '全部通過');
process.exitCode = bad ? 1 : 0;
