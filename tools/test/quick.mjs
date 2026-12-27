// 塔羅快速解讀：是非題先講整體傾向；問題的字詞分類；名詞頁最上面五個都要存在
import { readFileSync } from 'fs';
import { check, done } from './env.mjs';
const Q = await import('../../js/quick.js');
const { loadCatalog } = await import('../../js/cards.js');
await loadCatalog();
const all = JSON.parse(readFileSync(new URL('../../data/cards.json', import.meta.url), 'utf8'));
const list = (Array.isArray(all) ? all : all.cards).map((c) => c.id);
const make = (question, revs) => Q.quickReading({ question, cards: revs.map((r, i) => ({ positionIndex: i, role: 'main', deckID: 'rws', cardID: list[(i * 17 + 5) % list.length], isReversed: !!r })) });
const kp = (q, revs) => make(q, revs)?.keyPoint || '';
check('是非題三張逆位，第一句是還不是時候', kp('下週的簡報會順利嗎？', [1, 1, 1]).startsWith('整體偏向「還不是時候」：3 張都是逆位'), kp('下週的簡報會順利嗎？', [1, 1, 1]));
check('是非題偏正位，第一句是可以', kp('可以換工作嗎', [0, 0, 1]).startsWith('整體偏向「可以」：正位 2 張、逆位 1 張'), kp('可以換工作嗎', [0, 0, 1]));
check('是非題正逆各半', kp('可以換工作嗎？', [0, 1]).startsWith('正逆位各半'), kp('可以換工作嗎？', [0, 1]));
check('是非題單張', kp('可以換工作嗎？', [1]).startsWith('整體偏向「還不是時候」：抽到逆位'), kp('可以換工作嗎？', [1]));
check('不是是非題就不講傾向', !/整體偏向|各半/.test(kp('怎麼準備簡報', [1, 1, 1])), kp('怎麼準備簡報', [1, 1, 1]));
check('傾向只出現一次', !/是非題的傾向/.test(make('會順利嗎？', [1, 0, 1]).markdown));
for (const [q, t] of [['下週的簡報會順利嗎？', '工作'], ['明天開會要注意什麼', '工作'], ['這個提案會過嗎', '工作'], ['他喜歡我嗎', '感情'], ['今年適合投資嗎', '財務']]) check(`分類：${q}`, Q.questionTopic({ question: q }).topic === t, Q.questionTopic({ question: q }).topic);
const src = readFileSync(new URL('../../js/views/fortune.js', import.meta.url), 'utf8');
for (const id of ['bazi', 'ziwei']) {
  const first = src.match(new RegExp(`FIRST_TERMS = .*?${id}: \\[(.+?)\\]`))[1].match(/\w+/g);
  const keys = JSON.parse(readFileSync(new URL(`../../data/natal-${id}.json`, import.meta.url), 'utf8')).glossary.map((e) => e.key);
  check(`${id} 名詞頁最上面五個都存在`, first.length === 5 && first.every((k) => keys.includes(k)), first.join('、'));
}
done();
