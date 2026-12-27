// 快速解讀：只用內建 78 張牌義，依位置和正逆位在手機上組出一段解讀（不連網、不用 AI）
// 跟 AI 的解析分開，不存進紀錄，每次打開時重新組出來
import { card, OTHER, SPREADS } from './cards.js';
import { h } from './util.js';
import { renderMarkdown, splitKeyPoint } from './markdown.js';

const ELEMENT = { fire: '火', water: '水', air: '風', earth: '土' };
const ELEMENT_FOCUS = {
  fire: '重點在行動、熱情與企圖心',
  water: '重點在情感、關係與直覺',
  air: '重點在思考、溝通與判斷',
  earth: '重點在現實、金錢與身體',
};
const SUIT_ZH = { wands: '權杖', cups: '聖杯', swords: '寶劍', pentacles: '錢幣' };
const NUMBER_MEANING = { 1: '起點', 2: '平衡與選擇', 3: '成長與合作', 4: '穩定', 5: '變動與衝突', 6: '和諧與調整', 7: '評估與考驗', 8: '推進', 9: '接近完成', 10: '循環的結束' };

// 常見位置名稱的意思（內建牌陣的位置會自動加進來）
const POSITION_MEANING = {
  過去: '造成現況的背景與原因',
  現在: '目前的狀態與正在發生的事',
  現況: '目前的狀態與正在發生的事',
  未來: '照目前方向發展可能的走向',
  指引: '此刻最需要留意的訊息',
  建議: '可以怎麼做',
  結果: '照這樣走下去的結果',
  阻礙: '橫在面前的挑戰或助力',
  優點: '有利的地方',
  缺點: '要留意的地方',
};

function positionMeaning(name) {
  if (!name) return '';
  if (POSITION_MEANING[name]) return POSITION_MEANING[name];
  for (const s of SPREADS) for (const p of s.positions) if (p.name === name && p.meaning) return p.meaning;
  return '';
}

// ---- 問題分類：先看紀錄的標籤，沒有就看問題裡的關鍵字 ----
export const TOPICS = ['感情', '工作', '財務', '人際', '健康', '自我'];
const TAG_TOPIC = { 感情: '感情', 愛情: '感情', 工作: '工作', 事業: '工作', 學業: '工作', 考試: '工作', 財務: '財務', 金錢: '財務', 人際: '人際', 家庭: '人際', 健康: '健康', 自我: '自我', 興趣: '自我', 生活: '自我', 運動: '健康' };
const TOPIC_WORDS = {
  感情: ['感情', '戀', '愛情', '喜歡', '對象', '曖昧', '復合', '交往', '男友', '女友', '男朋友', '女朋友', '伴侶', '婚', '分手', '桃花', '告白', '約會', '另一半'],
  工作: ['工作', '轉職', '換工作', '求職', '面試', '職', '公司', '老闆', '主管', '升遷', '創業', '專案', '事業', '學業', '考試', '課程', '上課', '論文', '證照', '報告', '簡報', '開會', '會議', '提案'],
  財務: ['錢', '財', '投資', '股票', '收入', '存款', '買房', '理財', '薪水', '加薪', '花費', '預算', '債'],
  人際: ['朋友', '家人', '同事', '人際', '誤會', '吵架', '室友', '家庭', '父母', '媽', '爸', '兄弟', '姊妹', '小孩'],
  健康: ['健康', '身體', '睡', '累', '運動', '跑步', '減重', '作息', '壓力', '休息'],
  自我: ['自己', '自我', '內心', '成長', '方向', '習慣', '興趣', '心情', '人生'],
};

/** 回傳 { topic, by }，by 是 'tag'、'question' 或 ''（判斷不出來） */
export function questionTopic({ tags = [], question = '' } = {}) {
  for (const t of tags || []) if (TAG_TOPIC[t]) return { topic: TAG_TOPIC[t], by: 'tag' };
  const q = String(question || '');
  let best = '', score = 0;
  for (const t of TOPICS) {
    const n = TOPIC_WORDS[t].filter((w) => q.includes(w)).length;
    if (n > score) { best = t; score = n; }
  }
  return best ? { topic: best, by: 'question' } : { topic: '', by: '' };
}

const kw = (c, rev) => (rev ? c.reversedKeywords : c.uprightKeywords) || [];
const orient = (rev) => (rev ? '逆位' : '正位');
const isCourt = (c) => c.arcana === 'minor' && c.number > 10;

// 各類別的牌義（data/topic-meanings.json，{ 牌ID: { 類別: [正位, 逆位] } }），沒有這個檔就用通用牌義
let topicData = null;
export async function loadTopicMeanings() {
  if (topicData) return topicData;
  try {
    const res = await fetch('data/topic-meanings.json');
    topicData = res.ok ? await res.json() : {};
  } catch { topicData = {}; }
  return topicData;
}

/** 依標籤或問題判斷類別，再組出快速解讀 */
export async function quickReadingFor(reading, tags = []) {
  const t = questionTopic({ tags, question: reading?.question });
  return quickReading(reading, { ...t, meanings: t.topic ? await loadTopicMeanings() : {} });
}

/**
 * 依紀錄裡的牌組出快速解讀。
 * @param {{question?: string, cards: Array}} reading 紀錄的 reading（cards 用存檔格式）
 * @returns {{markdown: string, keyPoint: string} | null} 沒有可解讀的塔羅牌時回傳 null
 */
export function quickReading(reading, { topic = '', by = '', meanings = {} } = {}) {
  const all = (reading?.cards || []).slice().sort((a, b) => (a.positionIndex ?? 0) - (b.positionIndex ?? 0));
  const tarot = (role) => all.filter((x) => x.role === role && x.deckID !== OTHER && card(x.cardID)).map((x) => ({ ...x, c: card(x.cardID) }));
  const main = tarot('main');
  const jumpers = tarot('jumper');
  const bottom = tarot('bottom')[0] || null;
  const others = all.filter((x) => x.deckID === OTHER || (x.role !== 'bottom' && !card(x.cardID)));
  if (!main.length && !bottom && !jumpers.length) return null;

  const question = String(reading.question || '').trim();
  const topical = (x, rev) => meanings?.[x.cardID]?.[topic]?.[rev ? 1 : 0] || '';
  const meaningOf = (x, rev) => topical(x, rev) || (rev ? x.c.reversed : x.c.upright);
  const single = main.length === 1;
  const label = (x, i) => x.positionName || (single ? '指引' : `第 ${i + 1} 張`);

  // ---- 重點 ----
  // 是非題先講整體傾向，再講牌
  const lean = /嗎[？?]?\s*$/.test(question) && main.length ? yesNoLean(main) : null;
  let keyPoint = '';
  if (main.length === 0) {
    keyPoint = '這次只有底牌或跳牌，可以把它當成整件事的基調來看。';
  } else if (single) {
    const x = main[0];
    keyPoint = `${lean ? lean.text : ''}${x.c.nameZh}${orient(x.isReversed)}帶出「${kw(x.c, x.isReversed).slice(0, 2).join('、')}」的主題：${meaningOf(x, x.isReversed)}`;
  } else {
    const first = main[0], last = main[main.length - 1];
    const from = kw(first.c, first.isReversed)[0] || first.c.nameZh;
    const to = kw(last.c, last.isReversed)[0] || last.c.nameZh;
    const story = `這組牌從「${from}」走到「${to}」。`;
    const ending = last.isReversed
      ? '最後一張是逆位，先處理卡住的地方，再往前走。'
      : '最後一張是正位，照目前的方向調整，事情有機會往好的地方發展。';
    // 傾向已經講過同一個方向，就不再重複最後一張的建議
    keyPoint = lean ? `${lean.text}${story}${lean.dir === (last.isReversed ? -1 : 1) ? '' : ending}` : story + ending;
  }

  // ---- 每張牌 ----
  const lines = main.map((x, i) => {
    const name = label(x, i);
    const pm = x.positionMeaning || positionMeaning(name);
    // 單張時牌義已經寫在重點裡，這裡改列關鍵字
    const body = single ? `關鍵字：${kw(x.c, x.isReversed).join('、')}。` : meaningOf(x, x.isReversed);
    return `- **${name}・${x.c.nameZh}（${orient(x.isReversed)}）**：${pm ? `這個位置看的是${pm}。` : ''}${body}`;
  });
  for (const x of jumpers) {
    lines.push(`- **跳牌・${x.c.nameZh}（${orient(x.isReversed)}）**：洗牌時自己跳出來的牌，通常是額外的提醒。${meaningOf(x, x.isReversed)}`);
  }
  if (bottom) {
    // 底牌一律正位
    lines.push(`- **底牌・${bottom.c.nameZh}**：底牌是這件事底下的基調，或你心裡真正在意的事。${meaningOf(bottom, false)}`);
  }

  // ---- 牌的組合 ----
  const combo = main.length >= 2 ? relations(main) : single ? singleNotes(main[0]) : [];

  // ---- 想一想 ----
  const reflect = reflections(question, main);

  const hasTopical = topic && [...main, ...jumpers, bottom].some((x) => x && topical(x, false));
  const topicLine = topic
    ? `問題類別：${topic}（${by === 'tag' ? '依標籤' : '依問題的字詞判斷'}）。${hasTopical ? `牌義用${topic}方面的解讀。` : ''}分類不對的話，在紀錄裡改標籤就會跟著換。`
    : '這題沒有判斷出類別，牌義用通用的解讀。在紀錄加上感情、工作、財務、人際、健康或自我的標籤，就會換成那一類的解讀。';
  const md = [
    '## 重點', keyPoint, '',
    '## 每張牌', ...lines, '',
    combo.length ? [single ? '## 這張牌的特質' : '## 牌的組合', combo.join(''), ''] : [],
    others.length ? ['## 其他牌卡', `另外抽了${others.map((x) => `「${x.customName || x.cardID || '未命名'}」${x.deckName ? `（${x.deckName}）` : ''}`).join('、')}。這類牌卡沒有內建牌義，可以搭配牌卡的說明書一起看。`, ''] : [],
    '## 想一想', ...reflect.map((q, i) => `${i + 1}. ${q}`),
  ].flat();
  return { keyPoint, topic, topicLine, markdown: md.join('\n').trim() };
}

function singleNotes(x) {
  const out = [];
  if (x.c.arcana === 'major') out.push('這是一張大牌，代表這件事牽涉較大的人生課題，值得多花點時間想一想。');
  else if (x.c.element) out.push(`${SUIT_ZH[x.c.suit]}屬${ELEMENT[x.c.element]}元素，${ELEMENT_FOCUS[x.c.element]}。`);
  if (isCourt(x.c)) out.push('這是一張宮廷牌，可能指向某個人，或你在這件事裡扮演的角色。');
  else if (x.c.arcana === 'minor' && NUMBER_MEANING[x.c.number]) out.push(`數字 ${x.c.number} 代表${NUMBER_MEANING[x.c.number]}。`);
  return out;
}

function relations(cards) {
  const out = [];
  const minors = cards.filter((x) => x.c.arcana === 'minor');
  const majorCount = cards.length - minors.length;
  const els = minors.map((x) => x.c.element).filter(Boolean);

  // 相鄰小牌的元素相生相剋：火風、水土相生；火水、風土相剋
  const rel = (a, b) => {
    if (a === b) return 'same';
    const k = [a, b].sort().join('-');
    if (k === 'air-fire' || k === 'earth-water') return 'support';
    if (k === 'fire-water' || k === 'air-earth') return 'conflict';
    return 'neutral';
  };
  for (let i = 0; i + 1 < cards.length; i++) {
    const a = cards[i], b = cards[i + 1];
    if (a.c.arcana !== 'minor' || b.c.arcana !== 'minor') continue;
    const la = a.positionName || `第 ${i + 1} 張`, lb = b.positionName || `第 ${i + 2} 張`;
    const pair = `${SUIT_ZH[a.c.suit]}（${ELEMENT[a.c.element]}）和${SUIT_ZH[b.c.suit]}（${ELEMENT[b.c.element]}）`;
    const r = rel(a.c.element, b.c.element);
    if (r === 'support') out.push(`${pair}相生，「${la}」能為「${lb}」帶來助力。`);
    if (r === 'conflict') out.push(`${pair}相剋，「${la}」和「${lb}」的力量可能互相拉扯。`);
  }
  if (els.length >= 3) {
    const dom = Object.keys(ELEMENT).find((e) => els.filter((x) => x === e).length * 2 > els.length);
    if (dom) out.push(`${ELEMENT[dom]}元素佔多數，${ELEMENT_FOCUS[dom]}。`);
  }

  if (majorCount === 0) out.push('都是小牌，這件事偏日常與執行層面，比較能靠自己調整。');
  else if (majorCount === cards.length) out.push('全部都是大牌，這件事牽涉較大的人生課題。');
  else if (majorCount * 2 >= cards.length) out.push('大牌佔一半以上，這件事牽涉較大的課題，或有不太受你掌控的力量。');

  const rev = cards.filter((x) => x.isReversed).length;
  if (cards.length >= 3 && rev * 2 > cards.length) out.push('逆位牌偏多，能量可能受阻，或需要先往內整理。');
  else if (rev === 0) out.push('全部都是正位，能量流動得比較順。');

  const nums = minors.filter((x) => !isCourt(x.c)).map((x) => x.c.number);
  for (const n of [...new Set(nums)].filter((n) => nums.filter((m) => m === n).length >= 2)) {
    out.push(`數字 ${n} 重複出現（${NUMBER_MEANING[n]}），這個主題值得特別留意。`);
  }
  const courts = minors.filter((x) => isCourt(x.c)).length;
  if (courts >= 2) out.push(`有 ${courts} 張宮廷牌，可能牽涉身邊的人，或你在這件事裡扮演的不同角色。`);
  return out;
}

function yesNoLean(cards) {
  const up = cards.filter((x) => !x.isReversed).length;
  const down = cards.length - up;
  const n = cards.length;
  const count = (rev, k) => (n === 1 ? `抽到${orient(rev)}` : k === n ? `${n} 張都是${orient(rev)}` : `${orient(rev)} ${k} 張、${orient(!rev)} ${n - k} 張`);
  if (up > down) return { dir: 1, text: `整體偏向「可以」：${count(false, up)}，但還是要看每張牌提醒的條件。` };
  if (down > up) return { dir: -1, text: `整體偏向「還不是時候」：${count(true, down)}，先處理牌裡提到的卡點，再往前走。` };
  return { dir: 0, text: '正逆位各半，答案還沒定下來，取決於你接下來怎麼做。' };
}

function reflections(question, cards) {
  const qs = [];
  const firstRev = cards.find((x) => x.isReversed);
  if (firstRev && firstRev.c.reversedKeywords?.[0]) qs.push(`${firstRev.c.nameZh}逆位提到「${firstRev.c.reversedKeywords[0]}」，這在你身上是怎麼出現的？`);
  if (cards.length > 1) {
    const last = cards[cards.length - 1];
    qs.push(`如果「${last.positionName || '最後一張'}」的走向成真，你最想先做哪一件事？`);
  } else if (cards.length === 1) {
    const k = kw(cards[0].c, cards[0].isReversed)[0] || cards[0].c.nameZh;
    qs.push(`最近的生活裡，哪裡可以看見「${k}」？`);
  }
  qs.push(question ? '問這個問題時，你最在意的是什麼？' : '此刻你最想照顧的是哪一部分的自己？');
  return qs.slice(0, 3);
}

/** 把快速解讀畫成畫面元素（紀錄頁的分頁和抽牌後的視窗共用） */
export function quickView(result) {
  if (!result) return [h('p', { class: 'muted' }, '這次沒有塔羅牌，快速解讀只看內建的 78 張塔羅牌。')];
  const { keyPoint, rest } = splitKeyPoint(result.markdown);
  return [
    h('div', { class: 'keypoint md', style: { marginTop: '6px' }, html: renderMarkdown(keyPoint) }),
    h('p', { class: 'muted small', style: { margin: '0 2px 6px' } }, result.topicLine),
    h('div', { class: 'md quick', html: renderMarkdown(rest) }),
    h('p', { class: 'muted small', style: { marginTop: '10px' } }, '快速解讀是用內建牌義依位置和正逆位組出來的，不會看懂整個問題的細節；想深入討論，可以用「複製提示詞」問你的 AI。'),
  ];
}
