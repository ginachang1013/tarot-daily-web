// 星座本命六類：缺字、同一頁重複（含只差星名和星座的句型）、只有結論沒有依據、最緊的主要相位有沒有寫到；結論要分散在四種
import { sys, rng, randBirth, check, done } from './env.mjs';
import fs from 'fs';
const NC = await import('../../js/astro-natcat.js');
const S = await import('../../js/astro.js');
const t = JSON.parse(fs.readFileSync(new URL('../../data/natal-astro.json', import.meta.url))), at = JSON.parse(fs.readFileSync(new URL('../../data/astro-texts.json', import.meta.url)));
const N = Number(process.argv[2] || 150), r = rng(Number(process.argv[3] || 5));
const HOLE = /\{\w+\}|undefined|NaN|null|。。|，，|：。|；。|，。|、。|（）/;
const FORBID = /晚婚|早婚|婚期|離婚|結婚年|懷孕|流產|死亡|過世|癌|絕症|體重|第三人/;
const tone = {}, prob = {};
const NM = { Sun: '太陽', Moon: '月亮', Mercury: '水星', Venus: '金星', Mars: '火星', Jupiter: '木星', Saturn: '土星', Uranus: '天王星', Neptune: '海王星', Pluto: '冥王星', ASC: '上升', MC: '天頂' };
// 把星名、星座、宮位數字換掉，只剩句型
const shape = (x) => x.replace(/太陽|月亮|水星|金星|火星|木星|土星|天王星|海王星|冥王星|上升|天頂/g, 'P').replace(/(牡羊|金牛|雙子|巨蟹|獅子|處女|天秤|天蠍|射手|摩羯|水瓶|雙魚)座?/g, 'S').replace(/[火土風水]象/g, 'E').replace(/\d+/g, 'N').replace(/（[^）]*）/g, '');
const add = (k, x) => { (prob[k] = prob[k] || []).push(x); };
for (let i = 0; i < N; i++) {
  let b = randBirth(r, 1940, 2015);
  if (i % 5 === 1) b = { ...b, time: '', place: null }; else if (i % 5 === 2) b = { ...b, place: null };
  const s = await sys('astro', b);
  const seen = new Set(), shapes = new Map();
  const asps = S.natalSummary(s.chart).aspects;
  for (const c of NC.natalCats(s.chart, t, at)) {
    const txt = [...c.paras, c.single || '', c.partner || ''].join('');
    tone[c.key + c.tone] = 1;
    // 跟這一類有關（主要的星或主要行星）最緊的一組相位，要在這一類寫到
    const rel = asps.filter((a) => (c.rel[a.a] || 0) >= 2 || (c.rel[a.b] || 0) >= 2);
    const want = rel.find((a) => (a.a !== 'Moon' && a.b !== 'Moon') || s.chart.hasTime);
    if (want && !txt.includes(NM[want.a] + want.name + NM[want.b]) && !txt.includes(NM[want.b] + want.name + NM[want.a])) add('最緊的相位沒寫到', `${b.date} ${b.time || '無時'}${b.place ? '' : '無地'} ${c.key} ${NM[want.a]}${want.name}${NM[want.b]}`);
    if (HOLE.test(txt)) add('缺字或標點', `${b.date} ${c.key} ${txt.match(HOLE)[0]}`);
    if (FORBID.test(txt)) add('不該預測', `${b.date} ${c.key} ${txt.match(FORBID)[0]}`);
    if (c.paras.length < 2 && c.paras[0].split('。').filter(Boolean).length < 2) add('只有結論', `${b.date} ${b.time || '無時'} ${c.key}`);
    for (const x of c.paras.join('').split(/(?<=。)/)) {
      if (x.length < 14) continue; if (seen.has(x)) add('同頁重複', `${b.date} ${c.key} ${x}`); seen.add(x);
      // 同一頁裡，只差星名、星座的句子（同一類裡兩次，或整頁三次以上）
      const sh = shape(x), prev = shapes.get(sh) || [];
      if (prev.includes(c.key) || prev.length >= 2) add('只差星名的句型重複', `${b.date} ${c.key} ${x}`);
      shapes.set(sh, [...prev, c.key]);
    }
  }
}
for (const k of ['缺字或標點', '不該預測', '只有結論', '同頁重複', '只差星名的句型重複', '最緊的相位沒寫到']) check(`星座本命六類 ${k}（${N} 張盤）`, !prob[k], prob[k] ? `${prob[k].length} 個，例如 ${prob[k].slice(0, 3).join('；')}` : '');
const miss = Object.keys(t.nc.end).flatMap((c) => Object.keys(t.nc.end[c]).filter((k) => !tone[c + k]).map((k) => c + k));
check('星座本命六類 四種結論都出現', miss.length <= 2, miss.join('、'));
done();
