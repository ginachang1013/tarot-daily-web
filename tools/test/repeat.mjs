// 同一句話不要年年出現：虛構生日、十年的流年（和一年十二個流月），每一類的句子最多出現 MAX 次。
// 用法：node tools/test/repeat.mjs ziwei|bazi [y|m]
import { sys, place } from './env.mjs';
const [id = 'ziwei', kind = 'y', only = ''] = process.argv.slice(2);
const ONLY = only ? only.split(',') : null;
const MAX = 4;
const births = [['1990-06-18', '19:20', '新竹', '女'], ['1985-11-02', '06:10', '台北', '男'], ['1998-03-27', '14:45', '高雄', '女'], ['2001-09-09', '03:30', '台中', '男'], ['1976-01-25', '22:05', '台南', '女'], ['1993-12-30', '11:40', '花蓮', '男']];
const norm = (x) => x.replace(/(20\d\d|19\d\d) ?年/g, 'Y').replace(/今年|這一年/g, 'Y').replace(/農曆[閏]?.{1,3}月（[^）]*）/g, 'M').replace(/\d+\/\d+ 起的那個月|\d+(–\d+)? 月/g, 'M').trim();
let bad = 0;
if (kind === 'n') {
  // 本命六類不重貼十二宮的句子：六類的每一句都不能出現在宮位的文字裡
  const { readFileSync } = await import('fs');
  const pal = readFileSync(new URL('../../data/natal-ziwei.json', import.meta.url), 'utf8');
  for (const [date, time, pl, gender] of births) {
    const s = await sys('ziwei', { date, time, place: { ...place(pl) }, gender });
    for (const c of s.natalCats()) for (const p of c.paras) for (const sen of p.split(/[。；]/)) { const k = sen.replace(/^.*?：/, '').trim(); if (k.length >= 10 && pal.includes(k)) { bad++; console.log(`${date} 本命${c.key}重貼宮位的句子：${k}`); } }
  }
  if (bad) { console.log(`本命六類有 ${bad} 句跟十二宮重複`); process.exitCode = 1; } else console.log('通過：本命六類沒有重貼十二宮的句子');
  process.exit();
}
if (kind === 'l') {
  // 感情的單身、有伴兩句：十年流年、一年十二個流月、一生的大運/大限，相鄰兩期不同，十期裡同一句最多 3 次
  for (const [date, time, pl, gender] of births) {
    const s = await sys(id, { date, time, place: { ...place(pl) }, gender });
    const ds = s.decades?.() || [];
    const sets = { 十年流年: Array.from({ length: 10 }, (_, i) => s.year(2026 + i)), 十二個流月: s.year(2026).periods.map((p) => s.detail(p)), 大運大限: id === 'astro' ? [] : ds.map((_, k) => s.decade(k)) };
    for (const [nm, pages] of Object.entries(sets)) for (const f of ['single', 'partner']) {
      const xs = pages.map((P) => (P.cats || []).find((c) => c.key === '感情')?.[f] || '');
      for (let i = 1; i < xs.length; i++) if (xs[i] && xs[i] === xs[i - 1]) { bad++; console.log(`${date} ${nm} 相鄰兩期${f === 'single' ? '單身' : '有伴'}同句：${xs[i]}`); }
      for (let i = 0; i + 10 <= Math.max(10, xs.length); i++) { const win = xs.slice(i, i + 10), cnt = new Map(); for (const x of win) if (x) cnt.set(x, (cnt.get(x) || 0) + 1); for (const [x, v] of cnt) if (v > 3) { bad++; console.log(`${date} ${nm} ${f === 'single' ? '單身' : '有伴'}出現 ${v} 次：${x}`); } }
    }
  }
  if (bad) { console.log(`${id}：單身、有伴有 ${bad} 處重複`); process.exitCode = 1; } else console.log(`通過：${id} 單身、有伴相鄰兩期不同，十期最多 3 次`);
  process.exit();
}
for (const [date, time, pl, gender] of births) {
  const s = await sys(id, { date, time, place: { ...place(pl) }, gender });
  const pages = kind === 'm' ? s.year(2026).periods.map((p) => s.detail(p)) : Array.from({ length: 10 }, (_, i) => s.year(2026 + i));
  const cnt = new Map();
  for (const P of pages) {
    const seen = new Set();
    for (const c of (P.cats || []).filter((x) => !ONLY || ONLY.includes(x.key))) for (const p of c.paras || []) for (const sen of String(p).split(/(?<=。)/)) {
      const k = c.key + '|' + norm(sen); if (norm(sen).length < 12 || seen.has(k)) continue; seen.add(k); cnt.set(k, (cnt.get(k) || 0) + 1);
    }
  }
  // 相鄰兩年同一類：課題不能相同，相同的內文句最多一句
  if (kind === 'y') for (let i = 1; i < pages.length; i++) for (const c of (pages[i].cats || []).filter((x) => !ONLY || ONLY.includes(x.key))) {
    const c0 = (pages[i - 1].cats || []).find((x) => x.key === c.key); if (!c0) continue;
    const sens = (cc) => (cc.paras || []).flatMap((p) => String(p).split(/(?<=。)/)).map(norm).filter((x) => x.length >= 12 && !x.includes('M'));  // 時間點的月份句另外算
    const tmOf = (cc) => (String((cc.paras || [])[0] || '').split('。')[0].match(/(?:課題是|功課是|要做的是|重點是)(.+)$/) || [])[1] || '';
    const a = sens(c0), b = sens(c), same = b.filter((x) => a.includes(x)), t0 = tmOf(c0), t1 = tmOf(c);
    if (t1 && t0 === t1) { bad++; console.log(`${date} ${2025 + i}→${2026 + i} ${c.key} 課題相同：${t1}`); }
    if (same.length > 1) { bad++; console.log(`${date} ${2025 + i}→${2026 + i} ${c.key} 相同的內文 ${same.length} 句：${same[0].slice(0, 40)}`); }
  }
  for (const [k, v] of cnt) if (v > MAX) { bad++; console.log(`${date} ${kind === 'm' ? '12 個月' : '十年'}出現 ${v} 次：${k.slice(0, 70)}`); }
}
if (bad) { console.log(`${id}：有 ${bad} 句重複太多次`); process.exitCode = 1; } else console.log(`通過：${id} ${kind === 'm' ? '流月' : '流年'}同一句最多出現 ${MAX} 次`);
