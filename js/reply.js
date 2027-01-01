// 讀 AI 回覆最後面的【塔羅日記】資料區塊，和產生要貼給 AI 的提示詞。
// 資料區塊的格式跟原生版一樣；提示詞本身就帶著完整格式，沒有設定專案的一般 AI 也能照著回。
import { matchCardName, card, cardName, RWS, OTHER } from './cards.js';

export const MARKER = '【塔羅日記】';
const EMPTY = new Set(['無', '没有', '沒有', 'none', 'n/a', 'na', '-', '—', 'x', '']);

/** 解析本文的寫法。app 會把「## 重點」那段放進詳情頁最上面的重點框 */
export const ANALYSIS_FORMAT = `請用繁體中文、以塔羅老師的角度解析，分成下面四段，段落標題照寫：

## 重點
兩三句話講這次最重要的結論。

## 整體解析
把所有牌放在一起看，說明牌和牌之間的關係，以及整體的走向。

## 牌義
每張牌一行，寫成「位置・牌名（正位或逆位）：解讀」，沒有位置就省略「位置・」。
底牌寫成「底牌・牌名（正位）：解讀」。神諭卡等其他牌卡寫成「牌名（牌組名稱）：解讀」。
如果問題有好幾個選項（例如二擇一），先寫一行粗體的選項名稱，再列那個選項的牌。

## 建議
具體可以怎麼做。`;

/** 我抽牌的習慣：一般 AI 沒有專案設定時也要知道 */
export const READING_RULES = `關於我的抽牌方式：
- 一個問題通常抽 1 到 3 張塔羅牌，有時另外看一張「底牌」。底牌一律當正位解讀。
- 我有時會一起用神諭卡（例如靈魂之聲神諭卡、月亮女神牌），這些不是塔羅牌，請分開看，不要當成塔羅牌。`;

export const FORMAT_INSTRUCTIONS = `${ANALYSIS_FORMAT}

解析寫完之後，請在整則回覆的最後面，另外附上一段給「塔羅日記」app 讀取的資料區塊。格式固定如下，一個欄位一行，欄位名稱不要改：

${MARKER}
問題：我問的問題原文（照片上有寫就照抄）
牌：
1. 牌名｜正位或逆位｜位置或月份（沒有位置就省略最後這段）
2. 牌名｜正位或逆位
底牌：牌名｜正位（底牌一律算正位；沒有底牌就寫「無」）
其他牌卡：牌組名稱｜牌名｜牌名下的小字（沒有小字就省略最後這段；沒有其他牌卡就寫「無」；有多張就用頓號分開）
標題：12 個字以內的短標題
摘要：50 個字以內，一句話講這次解析的重點
標籤：1 到 3 個，用頓號分開，優先從 感情、工作、自我、人際、財務、健康 裡選

注意事項：
- 「牌」只列為這個問題抽的塔羅牌，用常見的中文牌名，例如 權杖一、寶劍騎士、女祭司。
- 神諭卡、月亮女神牌這類不是塔羅的牌，寫在「其他牌卡」。
- 資料區塊用純文字，不要加粗、不要放進程式碼框。
- 這個區塊後面不要再接其他文字。`;

/** 加進 AI 專案指示的文字（ChatGPT 的專案、Claude 的專案、Gemini 的 Gem 都可以） */
export const PROJECT_INSTRUCTIONS = `【回覆格式】每次幫我解析完一個問題（一組牌）之後，照下面的格式回覆。

${READING_RULES}

${FORMAT_INSTRUCTIONS}`;

export function physicalPrompt(question) {
  const q = (question || '').trim();
  return `這是我剛抽的牌（見照片）。${q ? `我的問題：${q}` : '問題寫在照片上。'}
請先辨認照片裡每張牌的牌名和正逆位，再幫我解析。如果有牌看不清楚，請在解析最前面說明，資料區塊照你最可能的判斷填寫，我之後可以在 app 裡修改。

${READING_RULES}

${FORMAT_INSTRUCTIONS}`;
}

/** app 抽牌：牌已經確定，直接列給 AI。cards 是紀錄裡的牌（含 role） */
export function appDrawPrompt(question, cards) {
  const lines = ['我用塔羅日記 app 抽了牌，請幫我解析。', ''];
  const q = (question || '').trim();
  lines.push(`問題：${q || '（沒有特定問題，請當作今日指引）'}`);
  lines.push('抽到的牌（依抽牌順序）：');
  const main = cards.filter((c) => c.role === 'main').sort((a, b) => a.positionIndex - b.positionIndex);
  for (const c of main) lines.push(`${c.positionIndex}. ${cardName(c)}｜${c.isReversed ? '逆位' : '正位'}${c.positionName ? `｜${c.positionName}` : ''}`);
  const bottom = cards.find((c) => c.role === 'bottom');
  if (bottom) lines.push(`底牌：${cardName(bottom)}｜正位（底牌一律當正位解讀）`);
  lines.push('', '這些牌已經確定，請照上面的牌和正逆位解析，資料區塊也照抄。', '', FORMAT_INSTRUCTIONS);
  return lines.join('\n');
}

const ALIASES = [
  ['其他牌卡', 'others'], ['其他牌', 'others'], ['其它牌卡', 'others'], ['神諭卡', 'others'],
  ['抽到的牌', 'cards'], ['塔羅牌', 'cards'],
  ['底牌', 'bottom'], ['問題', 'question'], ['標題', 'title'], ['摘要', 'summary'], ['標籤', 'tags'],
  ['牌', 'cards'],
];

function stripDecoration(raw) {
  let line = raw.trim().replaceAll('**', '').replaceAll('__', '');
  for (const p of ['- ', '* ', '• ', '> ']) if (line.startsWith(p)) line = line.slice(p.length).trim();
  return line;
}

function splitField(line) {
  for (const [alias, field] of ALIASES) {
    if (!line.startsWith(alias)) continue;
    const rest = line.slice(alias.length).trimStart();
    if (rest[0] === '：' || rest[0] === ':') return [field, rest.slice(1).trim()];
  }
  return null;
}

const expandInline = (lines) => lines.flatMap((l) => l.split(/[、；;]/).map((s) => s.trim()).filter(Boolean));
const removeListPrefix = (l) => l.replace(/^\s*(\d+|[一二三四五六七八九十]+)\s*[.、)）:：]\s*/, '').trim();
const splitParts = (l) => l.split(/[｜|]/).map((s) => s.trim()).filter(Boolean);

function orientation(text) {
  const c = text.toLowerCase().replace(/^[ （）()[\]【】]+|[ （）()[\]【】]+$/g, '');
  if (['逆位', '逆', 'reversed', 'reverse', 'rx', 'r'].includes(c)) return true;
  if (['正位', '正', 'upright', 'up'].includes(c)) return false;
  return null;
}

function parseCardLine(raw) {
  const parts = splitParts(removeListPrefix(raw));
  let name = parts[0];
  if (!name || EMPTY.has(name.toLowerCase())) return null;
  let isReversed = false;
  const extras = [];
  for (const p of parts.slice(1)) {
    const o = orientation(p);
    if (o !== null) isReversed = o; else extras.push(p);
  }
  const m = name.match(/[\s（(\[【]*(逆位|正位|逆|正|reversed|upright)[\s）)\]】]*$/i);
  if (m) {
    const token = m[0];
    const hasSep = ' （([【'.includes(token[0]);
    if (hasSep || token.includes('位') || /re|up/i.test(token)) {
      const o = orientation(token);
      if (o !== null) isReversed = o;
      name = name.slice(0, m.index).trim();
    }
  }
  if (!name) return null;
  return { name, isReversed, extras };
}

function single(lines) {
  if (!lines) return null;
  const j = lines.join(' ').trim();
  return EMPTY.has(j.toLowerCase()) ? null : j;
}

function cleanAnalysis(text) {
  const lines = text.split(/\r?\n/);
  while (lines.length) {
    const t = lines[lines.length - 1].trim();
    if (!t || t.startsWith('```') || /^[-—_*=#>]+$/.test(t)) lines.pop(); else break;
  }
  return lines.join('\n').trim();
}

const fieldsIn = (text) => new Set(text.split('\n').map((l) => splitField(stripDecoration(l))?.[0]).filter(Boolean));

/** 資料區塊從哪裡開始、欄位從哪裡讀。括號被換掉、或標記那行漏掉時，看後面有沒有那些欄位來認 */
function findDataBlock(text) {
  const marks = [...text.matchAll(/【\s*塔羅日記\s*】|^[ \t#>*_`]*[[［〔「]?\s*塔羅日記\s*[\]］〕」]?[ \t*_`：:]*$/gm)]
    .map((m) => ({ start: m.index, end: m.index + m[0].length }));
  const real = marks.filter((m) => fieldsIn(unfoldBlock(text.slice(m.end))).size >= 2);
  if (real.length) return real[real.length - 1];
  const exact = text.lastIndexOf(MARKER);
  if (exact >= 0) return { start: exact, end: exact + MARKER.length };
  // 沒有標記：從最後一個「問題：」起，後面要有牌，再加標題、摘要、標籤裡的兩個
  const heads = [...text.matchAll(/^[ \t>*_-]*問題[*_]*[：:]/gm)];
  const last = heads[heads.length - 1];
  if (!last) return null;
  const f = fieldsIn(text.slice(last.index));
  return f.has('cards') && ['title', 'summary', 'tags'].filter((k) => f.has(k)).length >= 2 ? { start: last.index, end: last.index } : null;
}

/** 複製後整個區塊黏成一兩行時，在欄位名稱和牌的編號前面換行 */
function unfoldBlock(block) {
  if (block.split('\n').filter((l) => l.trim()).length > 2) return block;
  return block.replace(/\s+(?=(?:問題|牌|底牌|其他牌卡|標題|摘要|標籤)[：:])/g, '\n').replace(/\s+(?=\d{1,2}[.、]\s*[^\s｜|]+\s*[｜|])/g, '\n');
}

const tarotCard = (c, isReversed) => ({ deckID: RWS, deckName: '', cardID: c.id, customName: '', subtitle: '', isReversed });
const customCard = (deck, name, isReversed = false, subtitle = '') => ({ deckID: OTHER, deckName: deck, cardID: '', customName: name, subtitle, isReversed });

/**
 * 寬鬆地讀：欄位順序不拘、全形半形冒號都行、欄位可以缺。讀不懂就跳過，至少 analysis 一定有。
 * 回傳 { analysis, hasDataBlock, question, cards:[{card,label}], bottom, others, title, summary, tags, unrecognized }
 */
export function parseReply(text) {
  const reply = { analysis: '', hasDataBlock: false, question: null, cards: [], bottom: null, others: [], title: null, summary: null, tags: [], unrecognized: [] };
  text = String(text || '').replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\u200B-\u200F\u2060\uFEFF]/g, '');
  const at = findDataBlock(text);
  if (!at) { reply.analysis = text.trim(); return reply; }
  reply.hasDataBlock = true;
  reply.analysis = cleanAnalysis(text.slice(0, at.start));

  let current = null;
  const got = {};
  for (const rawLine of unfoldBlock(text.slice(at.end)).split('\n')) {
    const line = stripDecoration(rawLine);
    if (!line || line.startsWith('```')) continue;
    const f = splitField(line);
    if (f) {
      current = f[0];
      if (f[1]) (got[current] ||= []).push(f[1]);
    } else if (current) {
      (got[current] ||= []).push(line);
    }
  }
  reply.question = single(got.question);
  reply.title = single(got.title);
  reply.summary = single(got.summary);
  const seen = new Set();
  reply.tags = (got.tags || []).slice(0, 1).join('、').split(/[、,，/／ #＃]/).map((s) => s.trim())
    .filter((s) => !EMPTY.has(s.toLowerCase()) && !seen.has(s) && seen.add(s)).slice(0, 5);

  for (const line of expandInline(got.cards || [])) {
    const p = parseCardLine(line);
    if (!p) continue;
    const c = matchCardName(p.name);
    if (!c) reply.unrecognized.push(p.name);
    reply.cards.push({ card: c ? tarotCard(c, p.isReversed) : customCard('', p.name, p.isReversed), label: p.extras[0] || '' });
  }
  const bl = got.bottom?.[0];
  const bp = bl ? parseCardLine(bl) : null;
  if (bp) {
    const c = matchCardName(bp.name);
    if (!c) reply.unrecognized.push(bp.name);
    // 底牌一律正位，回覆寫成逆位也當正位
    reply.bottom = c ? tarotCard(c, false) : customCard('', bp.name, false);
  }
  for (const line of expandInline(got.others || [])) {
    const parts = splitParts(removeListPrefix(line));
    if (!parts[0] || EMPTY.has(parts[0].toLowerCase())) continue;
    reply.others.push(parts.length >= 2 ? customCard(parts[0], parts[1], false, parts[2] || '') : customCard('', parts[0]));
  }
  return reply;
}

export { card };
