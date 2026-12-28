// 星座本命行星段：缺字、同頁重複；入廟落陷和逆行都有寫到、術語只解釋一次
import { sys, rng, randBirth, check, done, El_ } from './env.mjs';
const F = await import('../../js/views/fortune.js');
const S = await import('../../js/astro.js');
const { dignity } = await import('../../js/astro-natcat.js');
const N = Number(process.argv[2] || 100), r = rng(Number(process.argv[3] || 7));
const HOLE = /\{\w+\}|undefined|NaN|null|。。|，，|：。|，。|（）/;
const prob = {}, add = (k, x) => { (prob[k] = prob[k] || []).push(x); };
for (let i = 0; i < N; i++) {
  let b = randBirth(r, 1940, 2015);
  if (i % 4 === 1) b = { ...b, time: '', place: null };
  const s = await sys('astro', b);
  const root = new El_('div'); await F.render(root, ['astro'], '/fortune/natal/astro'); await new Promise((q) => setTimeout(q, 20));
  const txt = root.textContent, sec = txt.slice(txt.indexOf('三大星座與天頂'), txt.indexOf('元素與模式'));
  if (HOLE.test(sec)) add('缺字或標點', `${b.date} ${sec.match(HOLE)[0]}`);
  const seen = new Set();
  for (const x of sec.split(/(?<=。)/)) { if (x.length < 16) continue; if (seen.has(x)) add('同頁重複', `${b.date} ${x}`); seen.add(x); }
  for (const t of ['也就是在自己守護的星座', '也就是在很能發揮的星座', '也就是在跟本性相反的星座', '也就是在不太能發揮的星座', '從地球看']) if (sec.split(t).length > 2) add('術語解釋兩次', `${b.date} ${t}`);
  for (const p of s.chart.bodies) {
    if (p.key === 'Moon' && !s.chart.hasTime) continue;
    const d = dignity(p.key, p.lon), sign = S.SIGNS[S.signOf(p.lon)];
    if (d && !['Uranus', 'Neptune', 'Pluto'].includes(p.key) && !sec.includes(`${p.zh}在${sign}座是`) && !sec.includes(`${p.zh}在自己守護`) && !sec.includes(`${p.zh}也守護`)) add('入廟落陷沒寫', `${b.date} ${p.zh}${sign}`);
    if (p.retro && !sec.includes(`出生時${p.zh}逆行`)) add('逆行沒寫', `${b.date} ${p.zh}`);
  }
}
for (const k of ['缺字或標點', '同頁重複', '術語解釋兩次', '入廟落陷沒寫', '逆行沒寫']) check(`星座本命行星段 ${k}（${N} 張盤）`, !prob[k], prob[k] ? `${prob[k].length} 個，例如 ${prob[k].slice(0, 3).join('；')}` : '');
done();
