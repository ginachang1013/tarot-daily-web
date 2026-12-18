// 讀 Claude 回覆最後面的【塔羅日記】資料區塊，和產生要貼給 Claude 的提示詞。
// 移植自原生版 ClaudeReplyParser / PromptBuilder；兩邊格式一樣，Claude 專案裡的回覆格式不用改。
import { matchCardName, card, cardName, RWS, OTHER } from './cards.js';

export const MARKER = '【塔羅日記】';
const EMPTY = new Set(['無', '没有', '沒有', 'none', 'n/a', 'na', '-', '—', 'x', '']);

export const FORMAT_INSTRUCTIONS = `解析寫完之後，請在整則回覆的最後面，另外附上一段給「塔羅日記」app 讀取的資料區塊。格式固定如下，一個欄位一行，欄位名稱不要改：

${MARKER}
問題：我問的問題原文（照片上有寫就照抄）
牌：
1. 牌名｜正位或逆位｜位置或月份（沒有位置就省略最後這段）
2. 牌名｜正位或逆位
底牌：牌名｜正位或逆位（沒有底牌就寫「無」）
其他牌卡：牌組名稱｜牌名｜牌名下的小字（沒有小字就省略最後這段；沒有其他牌卡就寫「無」；有多張就用頓號分開）
標題：12 個字以內的短標題
摘要：50 個字以內，一句話講這次解析的重點
標籤：1 到 3 個，用頓號分開，優先從 感情、工作、自我、人際、財務、健康 裡選

注意事項：
- 「牌」只列為這個問題抽的塔羅牌，用常見的中文牌名，例如 權杖一、寶劍騎士、女祭司。
- 神諭卡、月亮女神牌這類不是塔羅的牌，寫在「其他牌卡」。
- 這個區塊後面不要再接其他文字。`;

export const PROJECT_INSTRUCTIONS = `【回覆格式】每次幫我解析完一個問題（一組牌）之後：

${FORMAT_INSTRUCTIONS}`;

export function physicalPrompt(question) {
  const q = (question || '').trim();
  return `這是我剛抽的牌（見照片）。${q ? `我的問題：${q}` : '問題寫在照片上。'}
請先辨認每張牌和正逆位，再幫我解析。

${FORMAT_INSTRUCTIONS}`;
}

/** app 抽牌：牌已經確定，直接列給 Claude。cards 是紀錄裡的牌（含 role） */
export function appDrawPrompt(question, cards) {
  const lines = ['我用塔羅日記 app 抽了牌，請幫我解析。', ''];
  const q = (question || '').trim();
  lines.push(`問題：${q || '（沒有特定問題，請當作今日指引）'}`);
  lines.push('抽到的牌（依抽牌順序）：');
  const main = cards.filter((c) => c.role === 'main').sort((a, b) => a.positionIndex - b.positionIndex);
  for (const c of main) lines.push(`${c.positionIndex}. ${cardName(c)}｜${c.isReversed ? '逆位' : '正位'}${c.positionName ? `｜${c.positionName}` : ''}`);
  const bottom = cards.find((c) => c.role === 'bottom');
  if (bottom) lines.push(`底牌：${cardName(bottom)}｜${bottom.isReversed ? '逆位' : '正位'}`);
  lines.push('', FORMAT_INSTRUCTIONS);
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
    if (!t || t.startsWith('```') || /^[-—_*=]+$/.test(t)) lines.pop(); else break;
  }
  return lines.join('\n').trim();
}

const tarotCard = (c, isReversed) => ({ deckID: RWS, deckName: '', cardID: c.id, customName: '', subtitle: '', isReversed });
const customCard = (deck, name, isReversed = false, subtitle = '') => ({ deckID: OTHER, deckName: deck, cardID: '', customName: name, subtitle, isReversed });

/**
 * 寬鬆地讀：欄位順序不拘、全形半形冒號都行、欄位可以缺。讀不懂就跳過，至少 analysis 一定有。
 * 回傳 { analysis, hasDataBlock, question, cards:[{card,label}], bottom, others, title, summary, tags, unrecognized }
 */
export function parseReply(text) {
  const reply = { analysis: '', hasDataBlock: false, question: null, cards: [], bottom: null, others: [], title: null, summary: null, tags: [], unrecognized: [] };
  const idx = text.lastIndexOf(MARKER);
  if (idx < 0) { reply.analysis = text.trim(); return reply; }
  reply.hasDataBlock = true;
  reply.analysis = cleanAnalysis(text.slice(0, idx));

  let current = null;
  const got = {};
  for (const rawLine of text.slice(idx + MARKER.length).split(/\r?\n/)) {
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
    reply.bottom = c ? tarotCard(c, bp.isReversed) : customCard('', bp.name, bp.isReversed);
  }
  for (const line of expandInline(got.others || [])) {
    const parts = splitParts(removeListPrefix(line));
    if (!parts[0] || EMPTY.has(parts[0].toLowerCase())) continue;
    reply.others.push(parts.length >= 2 ? customCard(parts[0], parts[1], false, parts[2] || '') : customCard('', parts[0]));
  }
  return reply;
}

export { card };
