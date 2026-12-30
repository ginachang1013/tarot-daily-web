// 一段時間（流月或西曆月）的面板：等級、解讀、計分明細、天象，加上這段時間的紀錄
import { h } from '../util.js';
import { displayDate, heading, cardNamesLine } from '../model.js';
import { cardName } from '../cards.js';
import { openSheet } from '../util.js';
import { signed, md } from '../systems.js';
import { go } from '../nav.js';
import { ziweiGrid } from './ziwei-chart.js';

export function dots(level) {
  return h('span', { class: 'bz-dots', 'aria-label': level.name }, ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= level.dots ? 'on' : '' })));
}

/** 開頭的總結段：先寫白話，用到的術語集中放在最後一行 */
export function summaryBox(text, basis, more = [], fold = []) {
  return h('div', { class: 'sum-box' }, h('div', { class: 'sum-label' }, '重點'), h('div', {}, text), ...more.map((x) => h('div', { class: 'sum-more' }, ...labeled(x))),
    fold.length ? h('details', { class: 'tl cat-basis' }, h('summary', {}, '時間與依據'), h('div', { class: 'stack small', style: { gap: '6px', paddingTop: '2px', lineHeight: 1.7 } }, ...fold.filter(Boolean).map((x) => h('div', {}, x)), basis ? h('div', {}, `依據：${basis}`) : null)) : null,
    basis && !fold.length ? h('div', { class: 'sum-basis' }, `依據：${basis}`) : null);
}

/** 「今年的主軸：…」這種開頭的小標用粗體，手機上一眼找得到 */
const LABEL_RE = /^(本命背景|三方四正|調候|大運底色|今年的主軸|這十年的主軸|這一年的主軸|這十年的走向|時間怎麼走|每個月的節奏|每一年的節奏|具體做法)：/;
export function labeled(x) {
  const m = typeof x === 'string' && x.match(LABEL_RE);
  return m ? [h('strong', { class: 'para-label' }, m[1]), '：', x.slice(m[0].length)] : [x];
}

/** 六類：感情、工作、財務、人際、健康、自我。感情另有單身、有伴兩行；沒列出的類別寫在 flat，最後是 tail */
export function catBlocks(d, { small = true } = {}) {
  if (!d.cats) return [];
  const cls = small ? 'small' : '';
  const line = (x) => h('div', { class: cls, style: { lineHeight: 1.7 } }, ...labeled(x));
  return [
    ...d.cats.map((c) => h('div', { class: 'cat-block' },
      h('div', { class: 'cat-head' }, h('span', { class: 'cat-name' }, c.key), c.by ? h('span', { class: 'cat-by gloss-skip' }, c.by) : null),
      ...c.paras.map(line),
      c.single ? h('div', { class: `cat-who ${cls}` }, h('span', { class: 'who' }, '單身'), h('span', {}, c.single)) : null,
      c.partner ? h('div', { class: `cat-who ${cls}` }, h('span', { class: 'who' }, '有伴'), h('span', {}, c.partner)) : null,
      // 星座行運：行星和日期收在「時間與依據」，依時間分段
      c.basis?.length ? h('details', { class: 'tl cat-basis' }, h('summary', {}, `時間與依據（${c.n} 項）`),
        h('div', { class: 'stack', style: { gap: '8px', paddingTop: '2px' } }, ...c.basis.map((g) => h('div', { class: cls, style: { lineHeight: 1.7 } },
          h('div', { class: 'basis-when' }, g.when), ...g.lines.map((x) => h('div', {}, x)))))) : null)),
    d.flat ? h('div', { class: 'cat-flat small' }, d.flat) : null,
    ...(d.tail || []).length ? [h('div', { class: 'cat-block' }, ...d.tail.map(line))] : [],
  ];
}

export function breakdown(items, score, level) {
  return h('div', { class: 'bz-items' },
    ...items.map((it) => h('div', { class: 'row small' },
      h('span', {}, it.label), h('span', { class: 'spacer' }),
      h('span', { class: it.pts > 0 ? 'pos' : it.pts < 0 ? 'neg' : 'muted' }, signed(it.pts)))),
    level ? h('div', { class: 'row small', style: { borderTop: '1px solid var(--divider)', paddingTop: '4px' } },
      h('span', {}, '合計'), h('span', { class: 'spacer' }), h('strong', {}, `${signed(score)}・${level.name}`)) : null);
}

export function entriesIn(entries, p) {
  return entries.filter((e) => { const d = displayDate(e); return d >= p.start && d < p.end; });
}

/** 一段時間的內容：等級、解讀、計分明細、天象、這段時間的紀錄。sheet 和運勢分頁的月份頁共用。 */
export function periodBody(sys, p, entries, { close = () => {} } = {}) {
  const d = sys.detail(p);
  const list = entriesIn(entries, p);
  const counts = new Map();
  for (const e of list) for (const c of e.reading?.cards || []) {
    const n = cardName(c) + (c.isReversed ? '（逆）' : '');
    counts.set(n, (counts.get(n) || 0) + 1);
  }
  const repeat = [...counts.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
  return [
    h('div', { class: 'panel stack', style: { gap: '8px' } },
      d.note ? h('div', { class: 'muted small gloss-skip', style: { lineHeight: 1.6 } }, d.note) : null,
      d.level ? h('div', { class: 'row' }, dots(d.level), h('strong', {}, d.level.name), h('span', { class: 'muted small' }, `分數 ${signed(d.score)}`)) : null,
      d.summary ? summaryBox(d.summary, d.basis, d.summaryMore || [], d.summaryFold || []) : null,
      d.view && sys.chart ? h('div', { class: 'gloss-skip' }, ziweiGrid(sys.chart, { decIdx: d.view.decIdx, flow: d.view })) : null,
      d.view && sys.chart ? h('div', { class: 'muted small', style: { lineHeight: 1.6 } }, `淡綠底是這個${d.view.label === '月' ? '月' : '年'}的流${d.view.label}命宮，框起來的「${d.view.short}祿」「${d.view.short}忌」是流${d.view.label}四化；淡紅底是本命命宮${d.view.decIdx >= 0 ? '，綠框是現在的大限' : ''}。`) : null,
      ...d.paras.map((t) => h('div', { class: 'small', style: { lineHeight: 1.7 } }, t)),
      ...catBlocks(d),
      !sys.hasChart ? h('button', { class: 'btn small', onclick: () => { close(); go('/fortune'); } }, '到「運勢」設定生日') : null,
      d.items.length ? h('details', { class: 'small' }, h('summary', { class: 'muted' }, '計分明細'), breakdown(d.items, d.score, d.level)) : null),
    d.events.length ? h('div', { class: 'panel small', style: { lineHeight: 1.8 } }, h('div', { class: 'muted' }, '這段時間的天象'), ...d.events.map((t) => h('div', {}, t))) : null,
    h('div', { class: 'section-title', style: { margin: '6px 4px 0' } }, `這段時間的紀錄・${list.length} 則`),
    repeat.length ? h('div', { class: 'small muted' }, '重複出現：' + repeat.map(([n, k]) => `${n} ×${k}`).join('、')) : null,
    list.length ? h('div', { class: 'day-entries' }, ...list.map((e) => h('a', { class: 'entry-row', href: `#/entry/${e.id}`, onclick: () => close() },
      h('div', { class: 'body' },
        h('div', { class: 'q' }, heading(e)),
        h('div', { class: 'cards' }, `${md(displayDate(e))}・${cardNamesLine(e) || '日記'}`))))) : h('div', { class: 'muted small center' }, '這段時間沒有紀錄。'),
  ];
}

export function openPeriodSheet(sys, p, entries) {
  const d = sys.detail(p);
  openSheet((close) => h('div', { class: 'stack' },
    h('h3', { class: 'serif' }, d.title),
    h('div', { class: 'center muted small' }, `${sys.name}・${d.sub}`),
    ...periodBody(sys, p, entries, { close }),
    h('button', { class: 'btn block', onclick: close }, '關閉')), { full: true });
}

/** 年度的 12 根長條：分數往上往下，底下標月份和抽牌次數 */
export function yearBars(periods, entries, label, onPick) {
  const maxAbs = Math.max(3, ...periods.map((p) => Math.abs(p.score || 0)));
  return h('div', { class: 'bz-chart', 'aria-label': '12 段的參考分數' }, ...periods.map((p) => {
    const n = entriesIn(entries, p).length;
    const sc = p.score || 0;
    return h('button', { class: 'col', onclick: () => onPick(p), 'aria-label': `${p.title}${p.level ? '，' + p.level.name : ''}，${n} 則紀錄` },
      h('div', { class: 'up' }, sc > 0 ? h('i', { class: 'pos', style: { height: `${(sc / maxAbs) * 100}%` } }) : null),
      h('div', { class: 'down' }, sc < 0 ? h('i', { class: 'neg', style: { height: `${(-sc / maxAbs) * 100}%` } }) : null),
      h('span', { class: 'm' }, label(p)),
      h('span', { class: 'n' }, n ? `${n}則` : ''));
  }));
}

/** 紫微月份的兩行小標：上面白話，下面術語 */
export const huaLabel = (p) => h('span', { class: 'hua-label' }, h('span', {}, p.plain), h('span', { class: 'muted' }, p.badge));

/** 紫微：一年 12 個農曆月，每列寫起訖、流月祿忌在哪宮、那段時間的紀錄則數 */
export function zwMonthList(periods, entries, onPick) {
  return h('div', { class: 'zw-months' }, ...periods.map((p) => {
    const n = entriesIn(entries, p).length;
    return h('button', { onclick: () => onPick(p), 'aria-label': `${p.title}，${p.range}${p.badge ? `，${p.plain}，${p.badge}` : ''}，${n} 則紀錄` },
      h('span', { class: 'm' }, p.short), h('span', { class: 'r' }, p.range), h('span', { class: 'b' }, p.badge ? huaLabel(p) : ''), h('span', { class: 'n' }, n ? `${n}則` : ''));
  }));
}

/** 通用長條：items 是 { score, m, n, aria, cur }，m、n 是底下兩行小字；樣子跟流月長條一樣 */
export function scoreBars(items, onPick, { label = '參考分數' } = {}) {
  const maxAbs = Math.max(3, ...items.map((p) => Math.abs(p.score || 0)));
  return h('div', { class: `bz-chart${items.some((p) => p.n) ? '' : ' one'}`, 'aria-label': label, style: { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } }, ...items.map((p, i) => {
    const sc = p.score || 0;
    return h('button', { class: `col${p.cur ? ' cur' : ''}`, onclick: () => onPick(p, i), 'aria-label': p.aria },
      h('div', { class: 'up' }, sc > 0 ? h('i', { class: 'pos', style: { height: `${(sc / maxAbs) * 100}%` } }) : null),
      h('div', { class: 'down' }, sc < 0 ? h('i', { class: 'neg', style: { height: `${(-sc / maxAbs) * 100}%` } }) : null),
      h('span', { class: 'm' }, p.m), h('span', { class: `n${p.nGray ? ' g' : ''}` }, p.n || ''));
  }));
}

/** 八字一生總圖：每步大運兩根（前五年、後五年），底下一個大運干支跨兩欄 */
export function lifeBars(rows, onPick) {
  const maxAbs = Math.max(3, ...rows.flatMap((r) => [Math.abs(r.halves.front), Math.abs(r.halves.back)]));
  const yNow = new Date().getFullYear();
  const bar = (r, sc, lv, half) => {
    const mid = r.startYear + 5;
    const cur = r.current && (half === 0 ? yNow < mid : yNow >= mid);
    return h('button', { class: `col${cur ? ' cur' : ''}`, style: { gridRow: '1', marginRight: half ? '3px' : '0', marginLeft: half ? '0' : '3px' }, onclick: () => onPick(r),
      'aria-label': `${r.title}${half ? '後' : '前'}五年（${half ? r.startYear + 5 : r.startYear}–${half ? r.endYear : r.startYear + 4}），${lv.name}${cur ? '，目前' : ''}` },
      h('div', { class: 'up' }, sc > 0 ? h('i', { class: 'pos', style: { height: `${(sc / maxAbs) * 100}%` } }) : null),
      h('div', { class: 'down' }, sc < 0 ? h('i', { class: 'neg', style: { height: `${(-sc / maxAbs) * 100}%` } }) : null));
  };
  return h('div', { class: 'life-chart', 'aria-label': '一生每步大運的前五年、後五年', style: { gridTemplateColumns: `repeat(${rows.length * 2}, 1fr)` } },
    ...rows.flatMap((r) => [bar(r, r.halves.front, r.halves.frontLevel, 0), bar(r, r.halves.back, r.halves.backLevel, 1)]),
    ...rows.map((r, i) => h('button', { class: `lab${r.current ? ' cur' : ''}`, style: { gridColumn: `${i * 2 + 1} / span 2`, gridRow: '2' }, onclick: () => onPick(r), 'aria-hidden': 'true', tabindex: '-1' },
      h('span', {}, r.gz), h('span', { class: 'a' }, String(r.startAge)))));
}
