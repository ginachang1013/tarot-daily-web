// 字數檢查：每類看得到的段落有最低字數，並跟上一版（length-base.json）比較，免得改著改著又縮水。
// 用法：node tools/test/length.mjs [張數]；確認新長度沒問題後，加 --save 把這一版存成比較基準。
import fs from 'fs';
import { sys, rng, randBirth, check, done } from './env.mjs';
const N = +(process.argv.find((a) => /^\d+$/.test(a)) || 20), SAVE = process.argv.includes('--save');
const basePath = new URL('./length-base.json', import.meta.url);
const cj = (x) => (String(x || '').match(/[\p{Script=Han}]/gu) || []).length;
const catLen = (c) => (c.paras || []).reduce((b, x) => b + cj(typeof x === 'string' ? x : ''), 0) + cj(c.single) + cj(c.partner);
const r = rng(4242), births = Array.from({ length: N }, () => randBirth(r, 1960, 2005));
const pages = [['bazi', 'y'], ['bazi', 'd'], ['bazi', 'm'], ['ziwei', 'y'], ['astro', 'y']];
const res = {}, low = [];
for (const [id, k] of pages) {
  const per = {};
  for (const b of births) for (const Y of [2026, 2027]) {
    const s = await sys(id, b); let o;
    if (k === 'y') o = s.year(Y);
    else if (k === 'm') o = s.detail(s.year(Y).periods[4]);
    else { const ds = s.decades?.() || []; const d = ds.find((x) => x.startYear <= Y && x.endYear >= Y); if (!d) continue; o = s.decade(d.k); }
    for (const c of o?.cats || []) { const n = catLen(c); (per[c.key] ??= []).push(n); if (id === 'bazi' && k === 'y' && n < 60) low.push(`${b.date} ${Y} ${c.key} ${n} 字`); }
  }
  const avg = Object.fromEntries(Object.entries(per).map(([c, xs]) => [c, Math.round(xs.reduce((a, x) => a + x, 0) / xs.length)]));
  res[`${id}|${k}`] = { ...avg, 合計: Object.values(avg).reduce((a, x) => a + x, 0) };
}
const base = fs.existsSync(basePath) ? JSON.parse(fs.readFileSync(basePath, 'utf8')) : {};
const name = { 'bazi|y': '八字流年', 'bazi|d': '八字大運', 'bazi|m': '八字流月', 'ziwei|y': '紫微流年', 'astro|y': '星座流年' };
console.log('頁面　　　上一版　這一版　差');
for (const k in res) { const a = base[k]?.合計, b = res[k].合計; console.log(`${name[k]}　${a ?? '—'}　${b}　${a ? (b - a > 0 ? '+' : '') + (b - a) : ''}`); }
const by = res['bazi|y'];
check(`八字流年每類平均至少 130 字（${N} 張盤）`, Object.entries(by).every(([c, n]) => c === '合計' || n >= 130), JSON.stringify(by));
check('八字流年沒有哪類只剩不到 60 字', !low.length, low.slice(0, 5).join('；'));
for (const k in res) if (base[k]) check(`${name[k]}六類合計沒比上一版少一成以上`, res[k].合計 >= base[k].合計 * 0.9, `${base[k].合計} → ${res[k].合計}`);
if (SAVE) { fs.writeFileSync(basePath, JSON.stringify(res, null, 1) + '\n'); console.log('已存成比較基準'); }
done();
