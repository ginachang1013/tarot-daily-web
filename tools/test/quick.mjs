// 塔羅快速解讀：是非題先講整體傾向；問題的字詞分類；名詞頁最上面五個都要存在
import { readFileSync } from 'fs';
import { check, done } from './env.mjs';
const Q = await import('../../js/quick.js');
const { loadCatalog } = await import('../../js/cards.js');
await loadCatalog();
const T = (names) => names.map((t) => { const rev = t.endsWith('-'); return { id: rev ? t.slice(0, -1) : t, rev }; });
const make = (question, names) => Q.quickReading({ question, cards: T(names).map((x, i) => ({ positionIndex: i, role: 'main', deckID: 'rws', cardID: x.id, isReversed: x.rev })) });
const kp = (q, names) => make(q, names)?.keyPoint || '';
const NO = '整體偏向「還不是時候」', YES = '整體偏向「可以」';
// 傾向看牌說的事，不是只數正逆位：辛苦的牌正位不能說可以，辛苦的牌逆位可以是鬆一口氣
for (const id of ['swords-10', 'swords-09', 'swords-03', 'major-15', 'major-16', 'pentacles-05']) check(`是非題單張正位的辛苦牌：${id}`, kp('可以換工作嗎？', [id]).startsWith(NO), kp('可以換工作嗎？', [id]));
for (const id of ['swords-10-', 'swords-09-', 'major-15-', 'major-19']) check(`是非題單張順的牌：${id}`, kp('可以換工作嗎？', [id]).startsWith(YES), kp('可以換工作嗎？', [id]));
check('是非題三張都吃力', kp('下週的簡報會順利嗎？', ['swords-10', 'major-16', 'cups-10-']).startsWith(NO));
check('是非題順的牌比較多', kp('可以換工作嗎', ['major-19', 'swords-10-', 'swords-08']).startsWith(YES));
check('是非題順和吃力各半', kp('可以換工作嗎？', ['major-19', 'major-16']).startsWith('答案還沒定下來'));
check('不是是非題就不講傾向', !/整體偏向|還沒定下來/.test(kp('怎麼準備簡報', ['swords-10', 'major-16', 'cups-10-'])));
check('傾向只出現一次', !/是非題的傾向/.test(make('會順利嗎？', ['swords-10', 'major-19', 'cups-10-']).markdown));
for (const [q, t] of [['下週的簡報會順利嗎？', '工作'], ['明天開會要注意什麼', '工作'], ['這個提案會過嗎', '工作'], ['他喜歡我嗎', '感情'], ['今年適合投資嗎', '財務']]) check(`分類：${q}`, Q.questionTopic({ question: q }).topic === t, Q.questionTopic({ question: q }).topic);
const src = readFileSync(new URL('../../js/views/fortune.js', import.meta.url), 'utf8');
for (const id of ['bazi', 'ziwei']) {
  const first = src.match(new RegExp(`FIRST_TERMS = .*?${id}: \\[(.+?)\\]`))[1].match(/\w+/g);
  const keys = JSON.parse(readFileSync(new URL(`../../data/natal-${id}.json`, import.meta.url), 'utf8')).glossary.map((e) => e.key);
  check(`${id} 名詞頁最上面五個都存在`, first.length === 5 && first.every((k) => keys.includes(k)), first.join('、'));
}
done();
