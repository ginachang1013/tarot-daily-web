// 日記首頁：時間軸（月相節點）、月曆（單月／全年）、年度問題
import { allEntries, onChange } from '../db.js';
import { cardThumb, card, cardName, SUITS, CARDS } from '../cards.js';
import { h, ymd, pad, fmtMonth, weekdayName, openSheet, debounce, fill } from '../util.js';
import { displayDate, heading, cardNamesLine, thumbCard, isYearly, matchesSearch, SOURCE_LABEL } from '../model.js';
import { moonSVG, moonName, nightOf } from '../moon.js';
import { go } from '../nav.js';
import { LENSES, getLens, setLens, loadSystem } from '../systems.js';
import { openPeriodSheet, yearBars, dots, summaryBox, zwMonthList, catBlocks } from './period-sheet.js';

// 回到首頁時保留上次的狀態
const ui = { mode: 'timeline', query: '', tag: null, cardID: null, calMonth: null, calYearView: false, selDay: null, calYear: null, lensYear: null };

export async function render(root) {
  let entries = await allEntries();

  const today = new Date();
  // 運勢層：一次顯示一種（八字／星座），在右上角切換
  let sys = null;
  const lensBtn = h('button', { class: 'lens-btn', onclick: pickLens });
  const drawLensBtn = () => fill(lensBtn, getLens() === 'none' ? '運勢' : (LENSES.find(([k]) => k === getLens())?.[1] || '運勢'), ' ▾');
  drawLensBtn();
  async function applyLens() {
    try { sys = await loadSystem(getLens()); } catch { sys = null; }
    draw();
  }
  function pickLens() {
    openSheet((close) => h('div', {},
      h('h3', { class: 'serif' }, '日記上顯示的運勢'),
      ...LENSES.map(([k, name]) => h('button', { class: 'choice', onclick: () => { setLens(k); drawLensBtn(); close(); applyLens(); } },
        h('span', { class: 'ic' }, getLens() === k ? '✓' : ''),
        h('span', {}, h('div', { class: 't' }, name), h('div', { class: 'd' }, { none: '只看日記', bazi: '節氣換月，月曆標出流月和交節的日子', astro: '西曆月份，月曆標出新月、滿月、太陽換座、逆行', ziwei: '農曆換月，月曆標出每月初一和閏月' }[k])))),
      h('button', { class: 'btn block', onclick: () => { close(); go('/fortune'); } }, '出生資料與命盤 ›')));
  }
  const header = h('div', { class: 'topbar' },
    h('h1', {}, '日記'),
    h('div', { class: 'side' }, lensBtn, h('span', { title: '今晚的月相', html: moonSVG(nightOf(today), 22) }), moonName(nightOf(today))));

  const seg = h('div', { class: 'seg', role: 'tablist' });
  const modes = [['timeline', '時間軸'], ['calendar', '月曆'], ['yearly', '年度']];
  const drawSeg = () => fill(seg, ...modes.map(([k, t]) => h('button', {
    class: ui.mode === k ? 'on' : '', role: 'tab', 'aria-selected': String(ui.mode === k),
    onclick: () => { ui.mode = k; drawSeg(); draw(); },
  }, t)));
  drawSeg();

  const searchInput = h('input', { type: 'search', placeholder: '搜尋問題、解析、牌名、標籤', value: ui.query, enterkeyhint: 'search' });
  const clearBtn = h('button', { class: 'clear' + (ui.query ? '' : ' hidden'), 'aria-label': '清除搜尋', onclick: () => { searchInput.value = ''; ui.query = ''; clearBtn.classList.add('hidden'); draw(); } }, '✕');
  searchInput.addEventListener('input', debounce(() => { ui.query = searchInput.value; clearBtn.classList.toggle('hidden', !ui.query); draw(); }, 200));
  const search = h('div', { class: 'search' }, h('span', { class: 'search-icon', html: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l4 4"/></svg>' }), searchInput, clearBtn);

  const chips = h('div', { class: 'chips', style: { margin: '10px 0 4px' } });
  const body = h('div');
  const fab = h('button', { class: 'fab', 'aria-label': '新增', onclick: openAddSheet }, '＋');

  root.append(header, seg, h('div', { style: { height: '10px' } }), search, chips, body, h('div', { class: 'fab-space', 'aria-hidden': 'true' }), fab);

  function filtered() {
    return entries.filter((e) => {
      if (ui.tag && !(e.tags || []).includes(ui.tag)) return false;
      if (ui.cardID && !(e.reading?.cards || []).some((c) => c.cardID === ui.cardID && c.deckID !== 'other')) return false;
      return matchesSearch(e, ui.query);
    });
  }

  function drawChips() {
    const counts = new Map();
    for (const e of entries) for (const t of e.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
    const tags = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    const list = [h('button', { class: 'chip' + (!ui.tag && !ui.cardID ? ' on' : ''), onclick: () => { ui.tag = null; ui.cardID = null; draw(); } }, '全部')];
    for (const t of tags) list.push(h('button', { class: 'chip' + (ui.tag === t ? ' on' : ''), onclick: () => { ui.tag = ui.tag === t ? null : t; draw(); } }, t));
    if (ui.cardID) {
      list.push(h('button', { class: 'chip on', onclick: () => { ui.cardID = null; draw(); } }, `${card(ui.cardID)?.nameZh || ''} ✕`));
    } else {
      list.push(h('button', { class: 'chip', onclick: pickCardFilter }, '依牌篩選…'));
    }
    fill(chips, ...list);
  }

  function pickCardFilter() {
    const used = new Map();
    for (const e of entries) for (const c of e.reading?.cards || []) if (c.deckID !== 'other' && card(c.cardID)) used.set(c.cardID, (used.get(c.cardID) || 0) + 1);
    openSheet((close) => {
      const wrap = h('div', {}, h('h3', { class: 'serif' }, '依牌篩選'));
      for (const s of SUITS) {
        const cs = CARDS.filter((c) => (c.arcana === 'major' ? 'major' : c.suit) === s.id && used.has(c.id));
        if (!cs.length) continue;
        wrap.append(h('div', { class: 'section-title' }, s.name), h('div', { class: 'picker-grid' }, ...cs.map((c) => h('button', {
          onclick: () => { ui.cardID = c.id; close(); draw(); },
        }, cardThumb({ deckID: 'rws', cardID: c.id }), `${c.nameZh}・${used.get(c.id)}`))));
      }
      if (!used.size) wrap.append(h('p', { class: 'empty' }, '還沒有任何紀錄用到內建牌。'));
      return wrap;
    }, { full: true });
  }

  function draw() {
    drawChips();
    const list = filtered();
    if (!entries.length) {
      fill(body, h('div', { class: 'empty' },
        h('p', {}, '還沒有紀錄。'),
        h('p', { class: 'small' }, '按右下角＋記錄一次占卜，或到「設定」匯入備份檔。')));
      return;
    }
    if (ui.mode === 'calendar') return drawCalendar(list);
    if (ui.mode === 'yearly') return drawYearly(list);
    // 有篩選或搜尋時不插分隔線，避免干擾
    const filteredView = ui.query || ui.tag || ui.cardID;
    let events = [];
    if (sys && !filteredView && list.length) {
      const oldest = displayDate(list[list.length - 1]);
      events = sys.timelineEvents(new Date(oldest.getFullYear(), oldest.getMonth(), oldest.getDate()), new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
    }
    fill(body, ...timeline(list, events, (p) => openPeriodSheet(sys, p, entries)));
  }

  function lensYearCard() {
    if (!sys) return null;
    const y = ui.lensYear ?? today.getFullYear();
    const yr = sys.year(y);
    return h('div', { class: 'panel stack', style: { gap: '8px', marginTop: '6px' } },
      h('div', { class: 'cal-head', style: { margin: 0 } },
        h('button', { class: 'arrow', 'aria-label': '上一年', onclick: () => { ui.lensYear = y - 1; draw(); } }, '‹'),
        h('div', { class: 'title center' }, yr.title, h('div', { class: 'muted small' }, `${sys.name}・${yr.sub}`)),
        h('button', { class: 'arrow', 'aria-label': '下一年', onclick: () => { ui.lensYear = y + 1; draw(); } }, '›')),
      yr.level ? h('div', { class: 'row' }, dots(yr.level), h('strong', {}, yr.level.name), h('span', { class: 'muted small' }, sys.id === 'bazi' ? '流年' : '今年慢行星')) : null,
      yr.summary ? summaryBox(yr.summary, yr.basis) : null,
      ...(sys.noScore ? [] : [yearBars(yr.periods, entries, yr.barLabel, (p) => openPeriodSheet(sys, p, entries)),
        h('div', { class: 'muted small center' }, `長條：每段的參考分數，往上加分、往下扣分${yr.periods.some((p) => p.score !== undefined) ? '' : '（設定生日後才有）'}。底下是月份和那段抽牌的則數。`)]),
      ...yr.paras.map((t) => h('div', { class: 'small', style: { lineHeight: 1.7 } }, t)),
      ...catBlocks(yr),
      ...(sys.noScore ? [zwMonthList(yr.periods, entries, (p) => openPeriodSheet(sys, p, entries)),
        h('div', { class: 'muted small center' }, '農曆月份和西曆起訖，點一列看那個月；右邊是那段時間抽牌的則數。')] : []));
  }

  function drawYearly(list) {
    const yearly = list.filter(isYearly);
    const card = lensYearCard();
    if (!yearly.length) {
      fill(body, card, card ? h('div', { class: 'section-title' }, '年度問題') : null, h('div', { class: 'empty', style: card ? { padding: '20px 12px' } : null }, h('p', {}, '沒有年度問題。'),
        h('p', { class: 'small' }, '問題裡有「今年」「明年」「年度」「代表牌」「流年」或「20xx 年」的占卜會列在這裡；也可以在紀錄右上角的「⋯」手動加入。')));
      return;
    }
    const byYear = new Map();
    for (const e of yearly) {
      const y = displayDate(e).getFullYear();
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(e);
    }
    const out = card ? [card, h('div', { class: 'section-title' }, '年度問題')] : [];
    for (const [y, es] of [...byYear.entries()].sort((a, b) => b[0] - a[0])) {
      out.push(h('div', { class: 'timeline-month' }, `${y} 年`, h('span', { class: 'muted small' }, `　${es.length} 則`)));
      out.push(h('div', { class: 'day-entries' }, ...es.map((e) => entryRow(e, { showDate: true }))));
    }
    fill(body, ...out);
  }

  function drawCalendar(list) {
    const byDay = new Map();
    for (const e of list) {
      const k = ymd(displayDate(e));
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(e);
    }
    if (!ui.calMonth) {
      const latest = list[0] ? displayDate(list[0]) : today;
      ui.calMonth = new Date(latest.getFullYear(), latest.getMonth(), 1);
    }
    const m = ui.calMonth;
    if (ui.calYearView) {
      const y = ui.calYear ?? m.getFullYear();
      const head = h('div', { class: 'cal-head' },
        h('button', { class: 'arrow', 'aria-label': '上一年', onclick: () => { ui.calYear = y - 1; draw(); } }, '‹'),
        h('button', { class: 'title', onclick: () => { ui.calYearView = false; draw(); } }, `${y} 年`),
        h('button', { class: 'arrow', 'aria-label': '下一年', onclick: () => { ui.calYear = y + 1; draw(); } }, '›'));
      const grid = h('div', { class: 'year-grid' });
      for (let mi = 0; mi < 12; mi++) {
        const first = new Date(y, mi, 1);
        const days = new Date(y, mi + 1, 0).getDate();
        let count = 0;
        const cells = [];
        for (let i = 0; i < first.getDay(); i++) cells.push(h('i'));
        for (let d = 1; d <= days; d++) {
          const n = byDay.get(ymd(new Date(y, mi, d)))?.length || 0;
          count += n;
          cells.push(h('i', { class: n ? 'has' : 'd' }));
        }
        grid.append(h('button', {
          class: 'mini', 'aria-label': `${mi + 1} 月，${count} 次`,
          onclick: () => {
            ui.calMonth = first; ui.calYearView = false;
            const firstDay = [...Array(days)].map((_, i) => ymd(new Date(y, mi, i + 1))).find((k) => byDay.has(k));
            ui.selDay = firstDay || null;
            draw();
          },
        }, h('div', { class: 'mt' }, `${mi + 1} 月`, count ? h('span', {}, `${count} 次`) : null), h('div', { class: 'mg' }, ...cells)));
      }
      fill(body, head, grid);
      return;
    }
    // 運勢層：跟這個西曆月重疊的段落。主段落（天數最多的）放大，其餘一行小字；都寫真正的起訖
    let lensStrip = null;
    if (sys) {
      const ps = sys.periodsInMonth(m.getFullYear(), m.getMonth());
      const nextM = new Date(m.getFullYear(), m.getMonth() + 1, 1);
      const overlap = (p) => Math.min(p.end, nextM) - Math.max(p.start, m);
      const main = [...ps].sort((a, b) => overlap(b) - overlap(a))[0];
      lensStrip = h('div', { class: 'lens-strip' },
        h('button', { class: 'lens-main', onclick: () => openPeriodSheet(sys, main, entries) },
          h('div', { class: 'row' }, h('span', { class: 'serif t' }, main.title), h('span', { class: 'muted small' }, sys.id === 'astro' ? main.sub : main.range), h('span', { class: 'spacer' }),
            main.level ? [dots(main.level), h('span', { class: 'small' }, main.level.name)] : main.badge ? h('span', { class: 'small' }, main.badge) : h('span', { class: 'muted small' }, sys.id === 'ziwei' ? '設定出生時間看四化' : '設定生日看等級'), h('span', { class: 'chev' }, '›'))),
        ...ps.filter((p) => p !== main).map((p) => h('button', { class: 'lens-sub small', onclick: () => openPeriodSheet(sys, p, entries) },
          `${p.start < m ? `月初 ${m.getMonth() + 1}/1–${new Date(p.end - 86400000).getDate()} 日` : `${p.start.getMonth() + 1}/${p.start.getDate()} 起`}屬於${p.title}（${p.range}${p.level ? '・' + p.level.name : ''}）›`)));
    }
    const marks = sys ? sys.dayMarks(m.getFullYear(), m.getMonth()) : new Map();
    const prevSeg = sys && sys.id !== 'astro' ? sys.periodsInMonth(m.getFullYear(), m.getMonth()).find((p) => p.start < m) : null;
    const head = h('div', { class: 'cal-head' },
      h('button', { class: 'arrow', 'aria-label': '上個月', onclick: () => { ui.calMonth = new Date(m.getFullYear(), m.getMonth() - 1, 1); ui.selDay = null; draw(); } }, '‹'),
      h('button', { class: 'title', onclick: () => { ui.calYearView = true; ui.calYear = m.getFullYear(); draw(); }, title: '切換全年' }, fmtMonth(m)),
      h('button', { class: 'arrow', 'aria-label': '下個月', onclick: () => { ui.calMonth = new Date(m.getFullYear(), m.getMonth() + 1, 1); ui.selDay = null; draw(); } }, '›'));
    const grid = h('div', { class: 'cal-grid' }, ...[0, 1, 2, 3, 4, 5, 6].map((i) => h('div', { class: 'wd' }, weekdayName(i))));
    const firstDow = m.getDay();
    for (let i = 0; i < firstDow; i++) grid.append(h('button', { disabled: true }));
    const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const todayKey = ymd(today);
    for (let d = 1; d <= days; d++) {
      const k = ymd(new Date(m.getFullYear(), m.getMonth(), d));
      const mk = marks.get(k);
      const before = prevSeg && new Date(m.getFullYear(), m.getMonth(), d) < new Date(prevSeg.end.getFullYear(), prevSeg.end.getMonth(), prevSeg.end.getDate());
      const cls = [byDay.has(k) ? 'has' : '', ui.selDay === k ? 'sel' : '', todayKey === k ? 'today' : '', mk ? 'mark' : '', before ? 'prev-seg' : ''].join(' ');
      grid.append(h('button', { class: cls, onclick: () => { ui.selDay = k; draw(); }, 'aria-label': `${m.getMonth() + 1} 月 ${d} 日${mk ? '，' + mk.text : ''}` },
        h('span', { class: 'dn' }, String(d)), mk ? h('small', { class: 'mk mk-' + mk.cls }, mk.text) : null));
    }
    const dayList = ui.selDay ? (byDay.get(ui.selDay) || []) : [];
    const below = ui.selDay
      ? (dayList.length ? h('div', { class: 'day-entries', style: { marginTop: '14px' } }, ...dayList.map((e) => entryRow(e))) : h('div', { class: 'empty' }, '這天沒有紀錄。'))
      : h('div', { class: 'muted small center', style: { marginTop: '14px' } }, '點有顏色的日子看當天的紀錄；點月份可以看全年。');
    fill(body, head, lensStrip, grid, below);
  }

  const unsub = onChange(async () => { entries = await allEntries(); draw(); });
  draw();
  if (getLens() !== 'none') applyLens();
  return unsub;
}

function entryRow(e, { showDate = false } = {}) {
  const d = displayDate(e);
  const tc = thumbCard(e);
  const meta = [];
  const when = `${showDate ? `${d.getMonth() + 1}/${d.getDate()} ` : ''}${pad(d.getHours())}:${pad(d.getMinutes())}`;
  meta.push(h('span', { class: 'muted small' }, e.reading ? `${SOURCE_LABEL[e.reading.source] || ''}・${when}` : `日記・${when}`));
  for (const t of (e.tags || []).slice(0, 3)) meta.push(h('span', { class: 'chip tag', style: { padding: '0 8px', fontSize: '12px' } }, t));
  const names = cardNamesLine(e);
  return h('a', { class: 'entry-row', href: `#/entry/${e.id}` },
    tc ? cardThumb(tc) : h('div', { class: 'tcard text' }, '記'),
    h('div', { class: 'body' },
      h('div', { class: 'q' }, heading(e)),
      names ? h('div', { class: 'cards' }, names) : (e.reading ? null : h('div', { class: 'cards' }, (e.content || '').slice(0, 60))),
      h('div', { class: 'meta' }, ...meta)));
}

function timeline(list, events = [], onEvent) {
  if (!list.length) return [h('div', { class: 'empty' }, '找不到符合的紀錄。')];
  const out = [];
  let month = null;
  let monthBox = null;
  const days = new Map();
  for (const e of list) {
    const k = ymd(displayDate(e));
    if (!days.has(k)) days.set(k, []);
    days.get(k).push(e);
  }
  // 日子和運勢分隔線合在一起，新到舊排序；分隔線放在它那天的紀錄上方
  const items = [...days.entries()].map(([k, es]) => ({ t: new Date(displayDate(es[0]).getFullYear(), displayDate(es[0]).getMonth(), displayDate(es[0]).getDate()).getTime(), es }));
  for (const ev of events) items.push({ t: new Date(ev.date.getFullYear(), ev.date.getMonth(), ev.date.getDate()).getTime() + 0.5, ev });
  items.sort((a, b) => b.t - a.t);
  for (const it of items) {
    const d = it.es ? displayDate(it.es[0]) : it.ev.date;
    const mk = `${d.getFullYear()}-${d.getMonth()}`;
    if (mk !== month) {
      month = mk;
      out.push(h('div', { class: 'timeline-month' }, fmtMonth(d)));
      monthBox = h('div');
      out.push(monthBox);
    }
    if (it.ev) {
      monthBox.append(h('button', { class: 'tl-event', onclick: () => onEvent?.(it.ev.period) }, h('span', { class: 'line' }), h('span', { class: 'txt' }, it.ev.label), h('span', { class: 'line' })));
      continue;
    }
    const es = it.es;
    monthBox.append(h('div', { class: 'day' },
      h('div', { class: 'day-node' },
        h('span', { class: 'moon', title: moonName(nightOf(d)), html: moonSVG(nightOf(d), 20) }),
        h('span', { class: 'dnum' }, String(d.getDate()))),
      h('div', { class: 'day-entries' },
        h('div', { class: 'day-label' }, `${d.getMonth() + 1} 月 ${d.getDate()} 日（${weekdayName(d.getDay())}）・${moonName(nightOf(d))}`),
        ...es.map((e) => entryRow(e)))));
  }
  // 每個月份最後一天的線收短
  for (const el of out) if (el.lastElementChild?.classList?.contains('day')) el.lastElementChild.classList.add('last');
  return out;
}

function openAddSheet() {
  openSheet((close) => h('div', {},
    h('h3', { class: 'serif' }, '新增'),
    choice('🂠', '記錄實體占卜', '用自己的牌抽完，拍照、記下問題和 AI 的解析', () => { close(); go('/new/physical'); }),
    choice('✦', 'app 抽牌', '沒帶牌的時候，在這裡洗牌、切牌、抽牌', () => { close(); go('/draw'); }),
    choice('✎', '寫日記', '不抽牌，只寫下今天的想法', () => { close(); go('/new/diary'); })));
}

function choice(ic, t, d, onclick) {
  return h('button', { class: 'choice', onclick, 'aria-label': t }, h('span', { class: 'ic' }, ic), h('span', {}, h('div', { class: 't' }, t), h('div', { class: 'd' }, d)));
}
