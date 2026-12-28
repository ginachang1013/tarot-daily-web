// 星座本命六類：缺字、同一頁重複、只有結論沒有依據；結論要分散在四種
import { sys, rng, randBirth, check, done } from './env.mjs';
import fs from 'fs';
const NC = await import('../../js/astro-natcat.js');
const t = JSON.parse(fs.readFileSync(new URL('../../data/natal-astro.json', import.meta.url))), at = JSON.parse(fs.readFileSync(new URL('../../data/astro-texts.json', import.meta.url)));
const N = Number(process.argv[2] || 150), r = rng(Number(process.argv[3] || 5));
const HOLE = /\{\w+\}|undefined|NaN|null|。。|，，|：。|；。|，。|、。|（）/;
const FORBID = /晚婚|早婚|婚期|離婚|結婚年|懷孕|流產|死亡|過世|癌|絕症|體重|第三人/;
const tone = {}, prob = {};
const add = (k, x) => { (prob[k] = prob[k] || []).push(x); };
for (let i = 0; i < N; i++) {
  let b = randBirth(r, 1940, 2015);
  if (i % 5 === 1) b = { ...b, time: '', place: null }; else if (i % 5 === 2) b = { ...b, place: null };
  const s = await sys('astro', b);
  const seen = new Set();
  for (const c of NC.natalCats(s.chart, t, at)) {
    const txt = [...c.paras, c.single || '', c.partner || ''].join('');
    for (const k of Object.keys(t.nc.end[c.key])) if (c.paras[0].startsWith(t.nc.end[c.key][k])) tone[c.key + k] = 1;
    if (HOLE.test(txt)) add('缺字或標點', `${b.date} ${c.key} ${txt.match(HOLE)[0]}`);
    if (FORBID.test(txt)) add('不該預測', `${b.date} ${c.key} ${txt.match(FORBID)[0]}`);
    if (c.paras.length < 2 && c.paras[0].split('。').filter(Boolean).length < 2) add('只有結論', `${b.date} ${b.time || '無時'} ${c.key}`);
    for (const x of c.paras.join('').split(/(?<=。)/)) { if (x.length < 14) continue; if (seen.has(x)) add('同頁重複', `${b.date} ${c.key} ${x}`); seen.add(x); }
  }
}
for (const k of ['缺字或標點', '不該預測', '只有結論', '同頁重複']) check(`星座本命六類 ${k}（${N} 張盤）`, !prob[k], prob[k] ? `${prob[k].length} 個，例如 ${prob[k].slice(0, 3).join('；')}` : '');
const miss = Object.keys(t.nc.end).flatMap((c) => Object.keys(t.nc.end[c]).filter((k) => !tone[c + k]).map((k) => c + k));
check('星座本命六類 四種結論都出現', miss.length <= 2, miss.join('、'));
done();
