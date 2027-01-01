// 紀錄詳情：照片 → 牌（標籤在上）→ 重點框 → 解析／我的補充／後來 分頁
import { getEntry, getPhotos, saveEntry, deleteEntry, onChange, allEntries } from '../db.js';
import { getLens, loadSystem } from '../systems.js';
import { openPeriodSheet } from './period-sheet.js';
import { cardThumb, cardName, card, OTHER, hasCardImage, zoomCard } from '../cards.js';
import { h, fmtDateTime, openSheet, confirmSheet, toast, fill } from '../util.js';
import { lightbox } from '../viewer.js';
import { displayDate, heading, sortedCards, cardLabel, outcomeText, isYearly, yearlyByText, SOURCE_LABEL } from '../model.js';
import { renderMarkdown, splitKeyPoint, tidySections } from '../markdown.js';
import { go, back } from '../nav.js';
import { quickReadingFor, quickView } from '../quick.js';

let lastTab = 'analysis';

export async function render(root, [id]) {
  let entry = await getEntry(id);
  if (!entry) {
    root.append(navbar(null), h('div', { class: 'empty' }, '找不到這則紀錄，可能已經刪除了。'));
    return;
  }
  const urls = [];
  const page = h('div');
  root.append(page);

  async function draw() {
    urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    const photos = await getPhotos(entry);
    const r = entry.reading;
    const d = displayDate(entry);
    const parts = [navbar(entry, { onMenu: openMenu })];

    if (photos.length) {
      const imgs = photos.map((b) => { const u = URL.createObjectURL(b); urls.push(u); return h('img', { src: u, alt: '占卜照片', onclick: () => lightbox(u, { alt: '占卜照片' }) }); });
      parts.push(h('div', { class: 'photos' + (photos.length === 1 ? ' one' : '') }, ...imgs));
    }

    // 運勢層：這則紀錄當時屬於哪一段（流月／西曆月）
    let lensTag = null;
    if (getLens() !== 'none') {
      try {
        const sys = await loadSystem(getLens());
        const tg = sys?.tag(d);
        if (tg) lensTag = h('button', { class: 'lens-tag', onclick: async () => openPeriodSheet(sys, tg.period, await allEntries()) }, `${sys.name}・${tg.text} ›`);
      } catch (err) { console.warn('運勢', err); }
    }
    parts.push(h('div', { class: 'detail-head' },
      h('div', { class: 'when' }, `${fmtDateTime(d)}${r ? '・' + (SOURCE_LABEL[r.source] || '') : '・日記'}${r?.spreadName ? '・' + r.spreadName : ''}`),
      lensTag,
      h('h2', {}, heading(entry), isYearly(entry) ? h('span', {}, ' ', h('span', { class: 'badge' }, '年度')) : null),
      entry.reading && entry.title && entry.title !== r.question ? h('div', { class: 'muted small' }, entry.title) : null));

    const cards = sortedCards(entry);
    if (cards.length) {
      parts.push(h('div', { class: 'card-frame', style: { marginTop: '12px' } }, ...cards.map(cardSlot)));
    }

    const { keyPoint, rest } = splitKeyPoint(tidySections(r?.analysis || ''));
    const kp = keyPoint || entry.summary;
    if (kp) parts.push(h('div', { class: 'keypoint md', html: renderMarkdown(kp) }));

    if (r) {
      const hasTarot = (r.cards || []).some((c) => c.deckID !== OTHER && card(c.cardID));
      const tabs = [['analysis', '解析'], ...(hasTarot ? [['quick', '快速解讀']] : []), ['note', '我的補充'], ['outcome', '後來']];
      if (!tabs.some(([k]) => k === lastTab)) lastTab = 'analysis';
      const pane = h('div', { class: 'tabpane' });
      const seg = h('div', { class: 'seg', role: 'tablist', style: { marginTop: '14px' } });
      const show = (k) => {
        lastTab = k;
        fill(seg, ...tabs.map(([key, t]) => h('button', { class: lastTab === key ? 'on' : '', role: 'tab', id: 'detailTab-' + key, 'aria-selected': String(lastTab === key), onclick: () => show(key) }, t)));
        fill(pane, ...tabContent(k, rest));
      };
      show(lastTab);
      parts.push(seg, pane);
    } else {
      parts.push(h('div', { class: 'md', style: { marginTop: '12px' }, html: renderMarkdown(entry.content || '（沒有內容）') }));
    }

    if (entry.tags?.length) parts.push(h('div', { class: 'chips', style: { marginTop: '8px' } }, ...entry.tags.map((t) => h('span', { class: 'chip tag' }, t))));
    fill(page, ...parts);
  }

  function tabContent(k, rest) {
    const r = entry.reading;
    if (k === 'quick') {
      const box = h('div', {}, h('p', { class: 'muted' }, '組出解讀中…'));
      quickReadingFor(r, entry.tags).then((res) => fill(box, ...quickView(res)));
      return [box];
    }
    if (k === 'analysis') {
      if (!r.analysis.trim()) return [h('p', { class: 'muted' }, '還沒有 AI 的解析，可以先看「快速解讀」。'), h('button', { class: 'btn small', onclick: () => go(`/edit/${entry.id}`) }, '貼上 AI 的回覆')];
      return [h('div', { class: 'md', html: renderMarkdown(rest || r.analysis) }),
        r.analysisSource ? h('div', { class: 'muted small', style: { marginTop: '8px' } }, `解析來源：${r.analysisSource === 'Claude' ? 'AI' : r.analysisSource}`) : null];
    }
    if (k === 'note') {
      return [entry.content.trim() ? h('div', { class: 'md', html: renderMarkdown(entry.content) }) : h('p', { class: 'muted' }, '還沒有寫補充。'),
        h('button', { class: 'btn small', onclick: () => editText('我的補充', entry.content, (v) => { entry.content = v; }) }, entry.content.trim() ? '修改補充' : '寫下補充')];
    }
    const out = outcomeText(entry);
    return [out ? h('div', { class: 'md', html: renderMarkdown(out) }) : h('p', { class: 'muted' }, '事情後來怎麼發展？之後回來記下，就能對照當時的牌。'),
      h('button', { class: 'btn small', onclick: () => editText('後來', out, setOutcome) }, out ? '修改後續' : '寫下後續')];
  }

  function setOutcome(v) {
    const r = entry.reading;
    const now = new Date().toISOString();
    r.followUps = r.followUps || [];
    const f = r.followUps.find((x) => x.outcome && x.outcome.trim()) || r.followUps[0];
    if (f) { f.outcome = v; f.completedAt = v.trim() ? (f.completedAt || now) : null; }
    else if (v.trim()) r.followUps.push({ remindAt: now, outcome: v, completedAt: now });
  }

  function editText(title, value, apply) {
    openSheet((close) => {
      const ta = h('textarea', { class: 'input', style: { minHeight: '220px' } });
      ta.value = value || '';
      setTimeout(() => ta.focus(), 250);
      return h('div', { class: 'stack' }, h('h3', { class: 'serif' }, title), ta,
        h('button', { class: 'btn primary block', onclick: async () => {
          apply(ta.value);
          entry.updatedAt = new Date().toISOString();
          await saveEntry(entry);
          close();
          toast('已儲存');
        } }, '儲存'),
        h('button', { class: 'btn block', onclick: close }, '取消'));
    }, { full: true });
  }

  function openMenu() {
    const yearly = isYearly(entry);
    openSheet((close) => h('div', {},
      h('button', { class: 'choice', onclick: () => { close(); go(`/edit/${entry.id}`); } }, h('span', { class: 'ic' }, '✎'), h('span', { class: 't' }, '編輯')),
      entry.reading ? h('button', { class: 'choice', onclick: async () => {
        close();
        const auto = yearlyByText(entry.reading.question || entry.title);
        const want = !yearly;
        entry.yearlyOverride = want === auto ? null : want;
        entry.updatedAt = new Date().toISOString();
        await saveEntry(entry);
        toast(want ? '已加入年度問題' : '已從年度問題移除');
      } }, h('span', { class: 'ic' }, '◷'), h('span', { class: 't' }, yearly ? '從年度問題移除' : '加入年度問題')) : null,
      h('button', { class: 'choice', onclick: async () => {
        close();
        const ok = await confirmSheet({ title: '刪除這則紀錄？', message: '照片、解析和補充會一起刪除，無法復原。', ok: '刪除', danger: true });
        if (!ok) return;
        await deleteEntry(entry);
        toast('已刪除');
        back('/');
      } }, h('span', { class: 'ic', style: { color: '#B4535A' } }, '🗑'), h('span', { class: 't', style: { color: '#B4535A' } }, '刪除'))));
  }

  const unsub = onChange(async () => { const e = await getEntry(id); if (e) { entry = e; draw(); } });
  await draw();
  return () => { unsub(); urls.forEach((u) => URL.revokeObjectURL(u)); };
}

function navbar(entry, { onMenu } = {}) {
  return h('div', { class: 'navbar' },
    h('button', { class: 'nb', onclick: () => back('/') }, '‹ 日記'),
    h('div', { class: 'title' }, ''),
    entry ? h('button', { class: 'nb right', 'aria-label': '更多', onclick: onMenu }, '⋯') : h('span', { class: 'nb' }));
}

function cardSlot(c) {
  const lab = c.role === 'bottom' ? (cardLabel(c) || '底牌') : cardLabel(c);
  const zoom = hasCardImage(c);
  const slot = h(zoom ? 'button' : 'div', { class: 'card-slot', onclick: zoom ? () => zoomCard(c, { withMeaning: true }) : null },
    h('div', { class: 'lab' }, lab || ''),
    cardThumb(c),
    h('div', { class: 'nm' }, cardName(c), c.isReversed ? h('span', { class: 'rv' }, '（逆）') : null),
    c.deckID === OTHER && c.subtitle ? h('div', { class: 'sub' }, c.subtitle) : null,
    c.deckID === OTHER && c.deckName ? h('div', { class: 'sub' }, c.deckName) : null);
  return slot;
}
