// 貼上的 AI 回覆：複製時標題常見的變形都要排成四段；沒有標題的回覆原樣顯示；資料區塊被改寫也讀得到。
import './env.mjs';
const { loadCatalog } = await import('../../js/cards.js');
const { tidySections, splitKeyPoint, renderMarkdown } = await import('../../js/markdown.js');
const { parseReply } = await import('../../js/reply.js');
const { zoomAt, settle, MAX_ZOOM } = await import('../../js/viewer.js');
await loadCatalog();
let bad = 0, n = 0;
const ok = (name, cond, got) => { n++; if (!cond) { bad++; console.log(`沒過：${name}`, got === undefined ? '' : JSON.stringify(got)); } };

const KEY = '這次的重點是先把步調放慢，建議你不要急著決定。';
const ALL = '三張牌放在一起看，走向是先卡住再鬆開。';
const C = ['過去・愚者（正位）：當時是憑感覺開始的。', '現在・戀人（逆位）：眼前有兩個選項在拉扯。', '建議・寶劍八（正位）：先承認自己被困住。', '底牌・星星（正位）：心裡還是抱著希望。', '靜心（靈魂之聲神諭卡）：先安靜下來。'];
const DO = '這週先列出兩個選項的代價。';
const build = (t, { gap = '\n', cards = C.join('\n') } = {}) => [[t[0], KEY], [t[1], ALL], [t[2], cards], [t[3], DO]].map(([a, b]) => a + gap + b).join(gap.includes('\n') ? '\n\n' : '\n');
const T = ['重點', '整體解析', '牌義', '建議'];
const wrap = (f) => T.map(f);
const good = (name, src) => {
  const tidy = tidySections(src), { keyPoint, rest } = splitKeyPoint(tidy);
  ok(name + '：重點框', keyPoint === KEY, keyPoint);
  const heads = [...renderMarkdown(rest).matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]);
  ok(name + '：其他三段', heads.join() === '整體解析,牌義,建議', heads);
  ok(name + '：一張牌一行', C.every((c) => rest.split('\n').some((l) => l.replace(/^[-*•]\s+/, '').replaceAll('**', '') === c)), rest);
  ok(name + '：再整理一次不變', tidySections(tidy) === tidy);
};
good('原本格式', build(wrap((t) => `## ${t}`)));
good('# 不見', build(wrap((t) => t)));
good('# 不見、沒有空行', build(wrap((t) => t)).replaceAll('\n\n', '\n'));
good('粗體', build(wrap((t) => `**${t}**`)));
good('粗體加冒號', build(wrap((t) => `**${t}：**`)));
good('## 加粗體', build(wrap((t) => `## **${t}**`)));
good('#### 層級', build(wrap((t) => `#### ${t}`)));
good('# 後面沒空格', build(wrap((t) => `##${t}`)));
good('冒號', build(wrap((t) => `${t}：`)));
good('【】', build(wrap((t) => `【${t}】`)));
good('中文編號', build(T.map((t, i) => `${'一二三四'[i]}、${t}`)));
good('數字編號', build(T.map((t, i) => `${i + 1}. ${t}`)));
good('數字圖示', build(T.map((t, i) => `${i + 1}\uFE0F\u20E3 ${t}`)));
good('圖示', build(T.map((t, i) => `${['🔮', '🌙', '🃏', '✨'][i]} ${t}`)));
good('看不見的字', build(wrap((t) => `\u200B${t}\u200B`)));
good('Windows 換行', build(wrap((t) => t)).replaceAll('\n', '\r\n'));
good('U+2028 換行', build(wrap((t) => t)).replaceAll('\n', '\u2028'));
good('同一行：冒號', build(wrap((t) => t), { gap: '：' }));
good('同一行：粗體冒號', build(wrap((t) => `**${t}**`), { gap: '：' }));
good('同一行：冒號在粗體裡', build(wrap((t) => `**${t}：**`), { gap: '' }));
good('同一行：【】', build(wrap((t) => `【${t}】`), { gap: '' }));
good('牌義黏成一行', build(wrap((t) => t), { cards: C.join(' ') }));
good('牌義黏成一行、沒有空格', build(wrap((t) => `## ${t}`), { cards: C.join('') }));
good('牌義是清單', build(wrap((t) => t), { cards: C.map((c) => `- ${c}`).join('\n') }));
good('牌名粗體', build(wrap((t) => t), { cards: C.map((c) => c.replace(/^(.*?）)：/, '**$1**：')).join('\n') }));

const swap = tidySections(`重點\n${KEY}\n\n牌義\n${C[0]}\n\n整體解析\n${ALL}\n\n建議\n${DO}`);
ok('牌義寫在整體解析前面', swap.split('\n').filter((l) => l.startsWith('## ')).join() === '## 重點,## 牌義,## 整體解析,## 建議', swap);

// 位置名稱叫「建議」的牌不能當成建議那段
const pos = `重點\n${KEY}\n\n牌義\n過去：愚者（正位）：衝。\n建議：寶劍八（正位）：困住。\n\n建議\n${DO}`;
ok('位置「建議」不是標題', tidySections(pos).split('\n').filter((l) => l === '## 建議').length === 1 && tidySections(pos).endsWith(`## 建議\n${DO}`), tidySections(pos));

for (const [name, t] of Object.entries({
  句子裡有重點: `${KEY}\n重點是你怎麼看這件事。\n建議你先休息，再談整體解析。\n「重點」在於放手。\n**重點**在於放手。`,
  只有一行建議: '愚者（正位）代表開始。\n建議：多休息。\n之後再看。',
  沒有標題: '愚者代表開始。\n\n戀人逆位代表拉扯。\n\n🔹 能量提醒：\n先等等。',
  自己的標題: '### 核心牌組解析\n愚者代表開始。\n\n### 總結\n先等等。',
  空的: '',
})) ok(`原樣：${name}`, tidySections(t) === t, tidySections(t));

// 資料區塊
const F = ['問題：要不要換跑道？', '牌：', '1. 愚者｜正位｜過去', '2. 戀人｜逆位｜現在', '底牌：星星｜正位', '其他牌卡：無', '標題：換跑道', '摘要：先放慢', '標籤：工作、自我'];
const body = build(wrap((t) => t));
const read = (name, text) => {
  const p = parseReply(text);
  ok(`區塊：${name}`, p.hasDataBlock && p.analysis === body && p.cards.map((c) => c.card.cardID + c.card.isReversed + c.label).join() === 'major-00false過去,major-06true現在' && !!p.bottom?.cardID && p.title === '換跑道' && p.summary === '先放慢' && p.tags.join() === '工作,自我' && p.question === '要不要換跑道？', p);
};
for (const [name, mark] of [['原本', '【塔羅日記】'], ['標題', '## 【塔羅日記】'], ['粗體', '**【塔羅日記】**'], ['方括號', '[塔羅日記]'], ['括號不見', '塔羅日記'], ['多空格', '【 塔羅日記 】']]) read(name, `${body}\n\n${mark}\n${F.join('\n')}`);
read('標記漏掉', `${body}\n\n${F.join('\n')}`);
read('程式碼框', `${body}\n\n\`\`\`\n【塔羅日記】\n${F.join('\n')}\n\`\`\``);
read('黏成一行', `${body}\n\n【塔羅日記】 ${F.join(' ')}`);
ok('後面又提到標記', parseReply(`${body}\n\n【塔羅日記】\n${F.join('\n')}\n\n可以整段貼回【塔羅日記】。`).cards.length === 2);
ok('沒有區塊', !parseReply(body).hasDataBlock && parseReply(body).analysis === body);
ok('解析裡寫了問題', !parseReply('問題：要不要換？\n牌：愚者\n我覺得先等等。').hasDataBlock);

// 看圖畫面的縮放：手指下的那一點不動、不會拖出畫面
const b = { w: 360, h: 620, cx: 195, cy: 400, W: 390, H: 800 };
const z = zoomAt({ s: 1, x: 0, y: 0 }, 3, 50, -80);
ok('縮放中心不動', Math.abs(50 - z.x - 50 * 3) < 1e-9 && Math.abs(-80 - z.y + 80 * 3) < 1e-9, z);
ok('縮太小會還原', JSON.stringify(settle({ s: 0.7, x: 40, y: 9 }, b)) === '{"s":1,"x":0,"y":0}');
ok('放太大會停住', settle({ s: 9, x: 0, y: 0 }, b).s === MAX_ZOOM);
const far = settle({ s: 2, x: 9999, y: -9999 }, b);
ok('不會拖出畫面', b.cx + far.x - b.w === 0 && b.cy + far.y + b.h === b.H, far);

console.log(bad ? `${n} 項裡有 ${bad} 項沒過` : `通過：貼上回覆與看圖縮放 ${n} 項`);
process.exitCode = bad ? 1 : 0;
