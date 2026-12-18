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
