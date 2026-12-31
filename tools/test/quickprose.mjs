// 塔羅快速解讀的重點和牌的組合：隨機牌陣不能有缺字、單獨引用關鍵字、重複句子，前後說法不能打架
import { readFileSync } from 'fs';
import { check, done, rng } from './env.mjs';
const Q = await import('../../js/quick.js');
const { PHRASES, BOTTOM, COURTS } = await import('../../js/quick-phrases.js');
const { loadCatalog, SPREADS } = await import('../../js/cards.js');
await loadCatalog();
const meanings = await Q.loadTopicMeanings();
const cards = JSON.parse(readFileSync(new URL('../../data/cards.json', import.meta.url), 'utf8'));
const N = Number(process.argv[2] || 4000), r = rng(77);
const pick = (xs) => xs[Math.floor(r() * xs.length)];

const flat = cards.flatMap((c) => [0, 1].flatMap((o) => PHRASES[c.id]?.[o]?.slice(1) || []));
check('78 張牌正逆位都有短句和底牌句', cards.every((c) => [0, 1].every((o) => { const p = PHRASES[c.id]?.[o]; return p?.length === 3 && [-1, 0, 1].includes(p[0]) && p.slice(1).every((t) => t && !/[。「」]/.test(t)); }) && BOTTOM[c.id]));
check('短句沒有兩張牌共用', new Set(flat).size === flat.length && new Set(Object.values(BOTTOM)).size === 78);
check('16 張宮廷牌都有對應的人', cards.filter((c) => c.arcana === 'minor' && c.number > 10).every((c) => COURTS[c.id]?.length === 2));

const names = {
  月份: (n) => Array.from({ length: n }, (_, i) => `${i + 1}月`), 沒命名: (n) => Array(n).fill(''),
  自訂: (n) => ['我的想法', '對方的想法', '工作', '金錢', '相處', '朋友', '建議', '家庭', '興趣', '學習', '身體', '旅行'].slice(0, n),
  混合: (n) => ['現在', '阻礙', '9月', '學習', '優點', '缺點', '未來', '家庭', '指引', '結果', '環境', '目標'].slice(0, n),
};
const kws = new Set(cards.flatMap((c) => [...c.uprightKeywords, ...c.reversedKeywords]));
const lcs = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) while (b.includes(a.slice(i, i + m + 1)) && i + m < a.length) m++; return m; };
const bad = { 缺字: [], 關鍵字: [], 重複: [], 照抄: [], 打架: [], 標點: [], 想一想: [], 太長: [] };
const len = {};
for (let k = 0; k < N; k++) {
  const spread = k % 6 === 0 ? pick(SPREADS) : null, kind = pick(Object.keys(names));
  const n = spread ? spread.positions.length : pick([1, 2, 3, 3, 4, 4, 5, 7, 10, 12]);
  const pos = spread ? spread.positions.map((p) => p.name) : names[kind](n);
  const mode = k % 4, deck = cards.map((c) => c.id).sort(() => r() - 0.5);
  const list = pos.map((positionName, i) => ({ positionIndex: i, role: 'main', deckID: 'rws', cardID: deck[i], isReversed: mode === 0 ? false : mode === 1 ? true : r() < 0.5, positionName }));
  if (r() < 0.5) list.push({ positionIndex: 99, role: 'bottom', deckID: 'rws', cardID: deck[n], isReversed: false });
  const topic = pick([...Q.TOPICS, '']), question = pick(['', '接下來要注意什麼', '這個計畫會順利嗎？']);
  const res = Q.quickReading({ question, cards: list }, { topic, by: 'tag', meanings });
  const kp = res.keyPoint, combo = (res.markdown.split(/## (?:牌的組合|這張牌的特質)\n/)[1] || '').trim();
  const each = res.markdown.split('## 每張牌\n')[1].split('\n## ')[0], all = `${kp}${combo}`;
  const add = (t, why) => bad[t].push(`${pos.join('/')}｜${why}`);
  if (/undefined|null|NaN|\[object/.test(all) || !kp) add('缺字', all);
  for (const [, q] of all.matchAll(/「([^」]+)」/g)) if (kws.has(q) && !pos.includes(q)) add('關鍵字', q);
  const ss = all.split('。').filter(Boolean);
  if (new Set(ss).size !== ss.length) add('重複', all);
  if (n > 1) for (const p of all.split(/[，。；：]/)) if (p.length >= 8 && each.includes(p)) add('照抄', p);
  for (const line of each.split('\n')) { const body = line.split('**：')[1] || ''; for (const s of kp.split('。')) if (lcs(s, body) >= 9) add('照抄', `${s}｜${body}`); }
  if (/[，；。：]{2}|第兩張|^[，；]|。。|，$/.test(all) || !/。$/.test(kp)) add('標點', all);
  if (/想一想\n|想一想$/.test(res.markdown) || res.markdown.includes('## 想一想')) add('想一想', '');
  if (kp.length > 420) add('太長', String(kp.length));
  const T = list.filter((x) => x.role === 'main').map((x) => PHRASES[x.cardID][x.isReversed ? 1 : 0][0]);
  const hard = T.filter((t) => t < 0).length, good = T.filter((t) => t > 0).length;
  if (/照現在的|走得比較順，照|錢的事比較穩|跟人相處比較順|狀態比較好|狀態不錯/.test(kp) && n > 1 && good <= hard) add('打架', kp);
  if (/不急著|不用急。/.test(kp.split('。')[0]) && n > 1 && hard <= good) add('打架', kp);
  if (/「可以」/.test(kp) && good <= hard) add('打架', kp);
  if (/「還不是時候」/.test(kp) && hard <= good) add('打架', kp);
  if (/後面會慢慢好轉/.test(kp) && /最後[一二兩三四]張比較吃力/.test(kp)) add('打架', kp);
  if (/全部都是正位，能量|能量流動/.test(combo)) add('打架', combo);
  (len[n] ||= []).push(kp.length);
}
for (const [t, xs] of Object.entries(bad)) check(`隨機 ${N} 組：沒有${t}`, !xs.length, xs.length ? `${xs.length} 組，例：${[...new Set(xs)].slice(0, 4).join('\n   ')}` : '');
console.log(`重點平均字數：${Object.entries(len).map(([n, xs]) => `${n} 張 ${Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)}`).join('、')}`);
done();
