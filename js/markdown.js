// 簡單的 Markdown 排版：標題、清單、粗體、斜體、分隔線、引言。先跳脫 HTML，不會執行任何貼進來的程式碼。
import { escapeHTML } from './util.js';

function inline(text) {
  let s = escapeHTML(text);
  // **粗體**：緊貼中文標點也要能變粗，所以自己處理，不靠標準規則
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+?)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/`([^`]+?)`/g, '<code>$1</code>');
  return s;
}

export function renderMarkdown(src) {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [];
  let list = null; // { type: 'ul'|'ol', items: [] }
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.type}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.type}>`); list = null; } };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const t = line.trim();
    if (!t) { flushPara(); flushList(); continue; }
    if (/^```/.test(t)) continue;
    let m;
    if ((m = t.match(/^(#{1,6})\s+(.*)$/))) {
      flushPara(); flushList();
      const level = Math.min(Math.max(m[1].length, 2), 3);
      out.push(`<h${level} class="serif">${inline(m[2])}</h${level}>`);
    } else if (/^([-*_])\1{2,}$/.test(t.replace(/\s/g, ''))) {
      flushPara(); flushList();
      out.push('<hr>');
    } else if ((m = t.match(/^[-*•+]\s+(.*)$/))) {
      flushPara();
      if (!list || list.type !== 'ul') { flushList(); list = { type: 'ul', items: [] }; }
      list.items.push(m[1]);
    } else if ((m = t.match(/^\d+[.)、]\s*(.*)$/))) {
      flushPara();
      if (!list || list.type !== 'ol') { flushList(); list = { type: 'ol', items: [] }; }
      list.items.push(m[1]);
    } else if ((m = t.match(/^>\s?(.*)$/))) {
      flushPara(); flushList();
      out.push(`<blockquote>${inline(m[1])}</blockquote>`);
    } else {
      flushList();
      para.push(t);
    }
  }
  flushPara(); flushList();
  return out.join('');
}

/** 解析裡的「## 重點」段落拆出來放在重點框；回傳 { keyPoint, rest } */
export function splitKeyPoint(analysis) {
  const lines = String(analysis || '').replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((l) => /^#{1,3}\s*重點\s*$/.test(l.trim()));
  if (start < 0) return { keyPoint: '', rest: lines.join('\n').trim() };
  let end = start + 1;
  while (end < lines.length && !/^#{1,3}\s/.test(lines[end].trim())) end++;
  const keyPoint = lines.slice(start + 1, end).join('\n').trim();
  const rest = [...lines.slice(0, start), ...lines.slice(end)].join('\n').trim();
  return { keyPoint, rest };
}

// ---- 貼上的 AI 回覆：認出四段標題 ----
// 從 AI app 複製時，「## 」常常會不見，或變成粗體、【】、編號、加冒號、標題後面直接接內文。
// 只在顯示時整理成「## 標題」，存的原文不動。認不出來就原樣顯示。
const SECTIONS = [
  ['重點', '重点', '重點整理', '重點摘要', '重點結論', '本次重點'],
  ['整體解析', '整体解析', '整體解讀', '整體分析', '綜合解析', '綜合解讀', '綜合分析'],
  ['牌義', '牌义', '牌義解析', '牌義分析', '牌義解讀', '各牌牌義', '逐張牌義'],
  ['建議', '建议', '具體建議', '行動建議'],
];
const TITLE_KEY = new Map(SECTIONS.flatMap((names, key) => names.map((n) => [n, key])));
const TITLES = [...TITLE_KEY.keys()].sort((a, b) => b.length - a.length).join('|');
const INVISIBLE = /[\u200B-\u200F\u2060\uFEFF\uFE0E\uFE0F\u20E3]/g;
const LEAD = '^[^\\p{L}\\p{N}]*(?:第?[一二三四1-4①-④]\\s*(?:段|部分)?\\s*[、.．:：)）]?\\s*)?[^\\p{L}\\p{N}]*';
const WHOLE = new RegExp(`${LEAD}(${TITLES})[^\\p{L}\\p{N}]*$`, 'u'); // 整行只有標題
// 標題後面接內文：要有冒號，或標題本身包在【】裡、粗體後面空一格
const INLINE = new RegExp(`${LEAD}(${TITLES})(?:\\s*(?:\\*\\*|__|[】\\]])?\\s*[：:｜|]\\s*(?:\\*\\*|__)?|\\s*[】\\]](?:\\*\\*|__)?|(?:\\*\\*|__)\\s+)\\s*(\\S.*)$`, 'u');
const CARD_LINE = /^[^：:]{0,24}[（(](?:正位|逆位)[）)]\**\s*(?:[：:]|$)/; // 「建議」也可能是牌陣的位置名稱

export function tidySections(src) {
  const lines = String(src || '').replace(/\r\n?|[\u2028\u2029]/g, '\n').split('\n');
  const nextText = (i) => lines.slice(i + 1).find((l) => l.trim())?.trim() || '';
  const found = [[], [], [], []]; // 每一段可能的標題行
  lines.forEach((raw, i) => {
    const t = raw.replace(INVISIBLE, '').trim();
    if (!t || t.length > 2000) return;
    let m = t.match(WHOLE);
    if (m) {
      const hash = /^[#＃]/.test(t);
      if (!hash && TITLE_KEY.get(m[1]) === 3 && CARD_LINE.test(nextText(i))) return;
      found[TITLE_KEY.get(m[1])].push({ i, name: m[1], body: '', rank: hash ? 0 : 1 });
    } else if ((m = t.match(INLINE)) && !(TITLE_KEY.get(m[1]) === 3 && CARD_LINE.test(m[2]))) {
      found[TITLE_KEY.get(m[1])].push({ i, name: m[1], body: m[2], rank: /^[#＃]/.test(t) ? 0 : 2 });
    }
  });
  // 本來就有 # 的標題都算；沒有 # 的每段只挑一個（建議挑最後一個，其他挑第一個）；標題後面直接接內文的比較容易認錯，要照四段的順序才算
  const hashed = found.flatMap((list) => list.filter((c) => c.rank === 0));
  const picked = found.map((list, key) => {
    if (list.some((c) => c.rank === 0)) return null;
    const best = list.filter((c) => c.rank === Math.min(...list.map((x) => x.rank)));
    return best.length ? { ...best[key === 3 ? best.length - 1 : 0], key } : null;
  }).filter(Boolean);
  const inOrder = picked.filter((c) => c.rank === 1 || picked.every((o) => o.rank > c.rank || o === c || (o.key < c.key) === (o.i < c.i)));
  const keys = new Set([...hashed, ...inOrder].map((c) => TITLE_KEY.get(c.name)));
  // 只出現一個標題時可能只是普通句子；沒有單獨成行的標題時要更確定才算
  const sure = keys.size >= 3 || (keys.size === 2 && (keys.has(0) || inOrder.every((c) => c.rank === 1)));
  const heads = new Map([...hashed, ...(sure ? inOrder : [])].map((c) => [c.i, c]));
  if (!heads.size) return lines.join('\n');

  const out = [];
  let key = -1;
  lines.forEach((raw, i) => {
    const c = heads.get(i);
    if (c) {
      key = TITLE_KEY.get(c.name);
      out.push(`## ${SECTIONS[key].indexOf(c.name) < 2 || key === 0 ? SECTIONS[key][0] : c.name}`);
      if (c.body) out.push(...(key === 2 ? cardPerLine(c.body) : [c.body]));
      return;
    }
    if (/^#{1,3}\s/.test(raw.trim())) key = -1;
    out.push(...(key === 2 ? cardPerLine(raw) : [raw]));
  });
  return out.join('\n');
}

/** 牌義一張牌一行：複製後好幾張黏成一行時，在下一張牌的「位置・牌名（正位）：」前面換行 */
function cardPerLine(line) {
  const mark = line.match(/^\s*[-*•]\s+/)?.[0] || '';
  return line.replace(/([。！？!?…])\s*(?=(?:\*\*)?[^。！？!?…，,；;：:（）()\n]{1,24}[（(](?:正位|逆位|[^（）()：:]{0,12}[卡牌])[）)](?:\*\*)?\s*[：:])/g, `$1\n${mark}`).split('\n');
}
