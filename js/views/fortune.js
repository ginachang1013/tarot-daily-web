// 八字流月：生日設定、命盤、一年 12 個流月的參考分數，點進去看解讀和那段時間抽的牌
import { allEntries } from '../db.js';
import { h, fill, pad, openSheet, confirmSheet, toast } from '../util.js';
import { displayDate, heading, cardNamesLine } from '../model.js';
import { cardName } from '../cards.js';
import { back } from '../nav.js';
import { loadFortune, loadTexts, yearMonths, setBirth } from '../fortune.js';
import { scorePillar, baziYearOf, LEVELS, element, zhiElement } from '../bazi.js';

const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
let shownYear = null;

export async function render(root, [dateParam]) {
  const nav = h('div', { class: 'navbar' },
    h('button', { class: 'nb', onclick: () => back('/') }, '‹ 返回'),
    h('div', { class: 'title' }, '八字流月'),
    h('span', { class: 'nb' }));
  const page = h('div', {}, h('p', { class: 'center muted' }, '排盤中…'));
  root.append(nav, page);

  let data, texts, entries;
  try {
    [data, texts, entries] = await Promise.all([loadFortune(), loadTexts(), allEntries()]);
  } catch (err) {
    fill(page, h('div', { class: 'empty' }, '曆法資料讀不到，請確認網路後重新整理。'));
    return;
  }
  const { lib } = data;

  function editBirth() {
    const b = data.birth || {};
    const date = h('input', { class: 'input', type: 'date', value: b.date || '', max: '2100-12-31', min: '1900-01-01' });
    const time = h('input', { class: 'input', type: 'time', value: b.time || '' });
    const unknown = h('input', { type: 'checkbox' });
    unknown.checked = !!b.date && !b.time;
    const sync = () => { time.disabled = unknown.checked; if (unknown.checked) time.value = ''; };
    unknown.addEventListener('change', sync);
    sync();
    openSheet((close) => h('div', { class: 'stack' },
      h('h3', { class: 'serif' }, '出生日期'),
      h('div', { class: 'field' }, h('label', {}, '出生日期（西曆）'), date),
      h('div', { class: 'field' }, h('label', {}, '出生時間（選填，台灣時間）'), time),
      h('label', { class: 'row small' }, unknown, '不知道出生時間（只排年、月、日三柱）'),
      h('p', { class: 'muted small', style: { margin: 0 } }, '生日只存在這支手機，不會上傳，也不會放進匯出的備份檔。'),
      h('button', { class: 'btn primary block', onclick: async () => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { toast('請先填出生日期'); return; }
        const y = Number(date.value.slice(0, 4));
        if (y < 1901 || y > 2099) { toast('出生年份請在 1901–2099 之間'); return; }
        await setBirth({ date: date.value, time: unknown.checked ? '' : time.value });
        close();
        data = await loadFortune();
        draw();
      } }, '儲存'),
      data.birth ? h('button', { class: 'btn danger block', onclick: async () => {
        close();
        if (await confirmSheet({ title: '刪除生日？', message: '刪除後流月只顯示干支，不顯示參考分數。日記不受影響。', ok: '刪除', danger: true })) {
          await setBirth(null);
          data = await loadFortune();
          draw();
        }
      } }, '刪除生日') : null,
      h('button', { class: 'btn block', onclick: close }, '取消')));
  }

  function chartPanel(c) {
    const cols = c.pillars;
    const cell = (t, cls = '') => h('div', { class: 'bz-cell ' + cls }, t);
    const table = h('div', { class: 'bz-table', style: { gridTemplateColumns: `56px repeat(${cols.length}, 1fr)` } },
      cell(''), ...cols.map((p) => cell(p.name, 'head')),
      cell('十神', 'rowh'), ...cols.map((p) => cell(p.ganGod, 'god')),
      cell('天干', 'rowh'), ...cols.map((p) => cell(h('span', { class: 'el-' + element(p.gan) }, p.gan), 'big')),
      cell('地支', 'rowh'), ...cols.map((p) => cell(h('span', { class: 'el-' + zhiElement(p.zhi) }, p.zhi), 'big')),
      cell('藏干', 'rowh'), ...cols.map((p) => cell(p.hide.map((x) => h('div', {}, `${x.gan} ${x.god}`)), 'hide')));
    const max = Math.max(...c.dist.map((d) => d.v), 1);
    const bars = h('div', { class: 'bz-dist' }, ...c.dist.map((d) => h('div', { class: 'bz-bar' },
      h('span', { class: 'lab el-' + d.el }, d.el),
      h('span', { class: 'track' }, h('i', { class: 'bg-' + d.el, style: { width: `${(d.v / max) * 100}%` } })),
      h('span', { class: 'num' }, String(d.v)))));
    const strengthName = { strong: '身強', weak: '身弱', balanced: '中和' }[c.strength];
    return h('div', { class: 'panel stack', style: { gap: '12px' } },
      h('div', { class: 'row' },
        h('div', { class: 'serif', style: { fontSize: '17px' } }, `日主 ${c.dm}（${c.dmElement}）・${strengthName}`),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn small', onclick: editBirth }, '改生日')),
      h('div', { class: 'muted small' }, `生日 ${c.birth.date.replaceAll('-', '/')}${c.hasTime ? ' ' + c.birth.time : '・時間不詳'}`),
      table,
      !c.hasTime ? h('div', { class: 'muted small' }, '沒有出生時間，所以沒有時柱；五行比例和沖合都只看三柱。') : null,
      ...c.notes.map((n) => h('div', { class: 'warn' }, n)),
      h('div', { class: 'small muted' }, '五行分布（天干各算 1，地支依藏干比例分配）'),
      bars,
      h('div', { class: 'small' }, `生扶日主的比例 ${Math.round(c.ratio * 100)}%（月支加倍計算；55% 以上算身強，45% 以下算身弱）。`),
      h('div', { class: 'small' }, texts.strength[c.strength]),
      c.fav.length ? h('div', { class: 'chips' },
        ...c.fav.map((g) => h('span', { class: 'chip fav' }, '喜 ' + g)),
        ...c.unfav.map((g) => h('span', { class: 'chip unfav' }, '忌 ' + g))) : null);
  }

  function dots(level) {
    return h('span', { class: 'bz-dots', 'aria-label': level.name }, ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= level.dots ? 'on' : '' })));
  }

  function entriesIn(m) {
    return entries.filter((e) => { const d = displayDate(e); return d >= m.start && d < m.end; });
  }

  function readingParas(s) {
    const t = texts.tenGods;
    const out = [];
    const stem = t[s.stemGod];
    out.push(`天干是${s.stemGod}（${stem.hint}）：${stem.theme}${s.items[0].judge === 'fav' ? stem.fav : s.items[0].judge === 'unfav' ? stem.unfav : ''}`);
    const br = t[s.branchGod];
    out.push(`地支本氣是${s.branchGod}（${br.hint}）${s.items[1].judge === 'fav' ? '，屬於喜用，這段時間的背景條件比較有助力。' : s.items[1].judge === 'unfav' ? '，屬於忌神，這段時間的背景條件比較耗力。' : '。'}`);
    for (const it of s.items) {
      if (it.kind === 'chong') out.push(texts.chong[it.pos]);
      if (it.kind === 'he') out.push(texts.he[it.pos]);
    }
    return out;
  }

  function breakdown(s) {
    const judgeName = { fav: '喜', unfav: '忌', mid: '中和' };
    return h('div', { class: 'bz-items' },
      ...s.items.map((it) => h('div', { class: 'row small' },
        h('span', {}, it.label + (it.judge ? `（${judgeName[it.judge]}）` : '')),
        h('span', { class: 'spacer' }),
        h('span', { class: it.pts > 0 ? 'pos' : it.pts < 0 ? 'neg' : 'muted' }, signed(it.pts)))),
      h('div', { class: 'row small', style: { borderTop: '1px solid var(--divider)', paddingTop: '4px' } },
        h('span', {}, '合計'), h('span', { class: 'spacer' }), h('strong', {}, `${signed(s.score)}・${s.level.name}`)));
  }

  function openMonth(m) {
    const s = data.chart ? scorePillar(data.chart, m.gz) : null;
    const list = entriesIn(m);
    const counts = new Map();
    for (const e of list) for (const c of e.reading?.cards || []) {
      const n = cardName(c) + (c.isReversed ? '（逆）' : '');
      counts.set(n, (counts.get(n) || 0) + 1);
    }
    const repeat = [...counts.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
    openSheet((close) => h('div', { class: 'stack' },
      h('h3', { class: 'serif' }, `${m.gz}月`),
      h('div', { class: 'center muted small' }, `${m.yearGz}年・${md(m.start)} ${m.jie} ${pad(m.start.getHours())}:${pad(m.start.getMinutes())} 起，到 ${md(m.end)} 前`),
      s ? h('div', { class: 'panel stack', style: { gap: '8px' } },
        h('div', { class: 'row' }, dots(s.level), h('strong', {}, s.level.name), h('span', { class: 'muted small' }, `分數 ${signed(s.score)}`)),
        ...readingParas(s).map((p) => h('div', { class: 'small', style: { lineHeight: 1.7 } }, p)),
        breakdown(s)) : h('div', { class: 'panel small' }, `流月干支 ${m.gz}。`, h('button', { class: 'btn small', style: { marginLeft: '6px' }, onclick: () => { close(); editBirth(); } }, '設定生日'), ' 之後會顯示參考分數和解讀。'),
      h('div', { class: 'section-title', style: { margin: '6px 4px 0' } }, `這段時間的紀錄・${list.length} 則`),
      repeat.length ? h('div', { class: 'small muted' }, '重複出現：' + repeat.map(([n, k]) => `${n} ×${k}`).join('、')) : null,
      list.length ? h('div', { class: 'day-entries' }, ...list.map((e) => h('a', { class: 'entry-row', href: `#/entry/${e.id}`, onclick: () => close() },
        h('div', { class: 'body' },
          h('div', { class: 'q' }, heading(e)),
          h('div', { class: 'cards' }, `${md(displayDate(e))}・${cardNamesLine(e) || '日記'}`))))) : h('div', { class: 'muted small center' }, '這段時間沒有紀錄。'),
      h('button', { class: 'btn block', onclick: close }, '關閉')), { full: true });
  }

  function draw() {
    const c = data.chart;
    const today = new Date();
    const curYear = baziYearOf(lib, today);
    if (shownYear === null) shownYear = curYear;
    let target = null;
    if (dateParam) {
      const d = new Date(dateParam + 'T12:00:00');
      if (!isNaN(d)) { shownYear = baziYearOf(lib, d); target = d; }
      dateParam = null;
    }
    const months = yearMonths(lib, shownYear);
    const yearGz = months[0].yearGz;
    const ys = c ? scorePillar(c, yearGz) : null;
    const scored = months.map((m) => ({ m, s: c ? scorePillar(c, m.gz) : null }));

    const parts = [];
    if (!c) {
      parts.push(h('div', { class: 'panel stack' },
        h('div', { class: 'serif', style: { fontSize: '17px' } }, '設定生日，看每個流月的參考分數'),
        h('div', { class: 'small', style: { lineHeight: 1.7 } }, '用出生日期排出八字，再拿每個月的干支跟命盤比對：天干地支對日主是哪種十神、有沒有沖合，照固定規則加減分。沒有生日也能看每個月的干支和那段時間的紀錄。'),
        h('button', { class: 'btn primary block', onclick: editBirth }, '設定生日')));
    } else {
      parts.push(chartPanel(c));
    }

    parts.push(h('div', { class: 'cal-head' },
      h('button', { class: 'arrow', 'aria-label': '上一年', onclick: () => { shownYear--; draw(); } }, '‹'),
      h('div', { class: 'title center' }, `${shownYear} ${yearGz}年`, h('div', { class: 'muted small' }, `${md(months[0].start)} 立春 – 隔年 ${md(months[11].end)}`)),
      h('button', { class: 'arrow', 'aria-label': '下一年', onclick: () => { shownYear++; draw(); } }, '›')));

    if (ys) {
      parts.push(h('div', { class: 'panel stack', style: { gap: '6px' } },
        h('div', { class: 'row' }, h('strong', {}, `流年 ${yearGz}`), h('span', { class: 'muted small' }, `${ys.stemGod}／${ys.branchGod}`), h('span', { class: 'spacer' }), dots(ys.level), h('span', { class: 'small' }, ys.level.name)),
        h('div', { class: 'small', style: { lineHeight: 1.7 } }, readingParas(ys).join('')),
        h('details', { class: 'small' }, h('summary', { class: 'muted' }, '計分明細'), breakdown(ys))));
      // 12 個月的分數長條
      const maxAbs = Math.max(3, ...scored.map((x) => Math.abs(x.s.score)));
      parts.push(h('div', { class: 'bz-chart', 'aria-label': '12 個流月的參考分數' }, ...scored.map(({ m, s }) => h('button', { class: 'col', onclick: () => openMonth(m) },
        h('div', { class: 'up' }, s.score > 0 ? h('i', { class: 'pos', style: { height: `${(s.score / maxAbs) * 100}%` } }) : null),
        h('div', { class: 'down' }, s.score < 0 ? h('i', { class: 'neg', style: { height: `${(-s.score / maxAbs) * 100}%` } }) : null),
        h('span', {}, String(m.start.getMonth() + 1))))));
      parts.push(h('div', { class: 'muted small center' }, '長條下的數字是流月開始的月份；往上是加分、往下是扣分。'));
    }

    const list = h('div', { class: 'list', style: { marginTop: '12px' } });
    for (const { m, s } of scored) {
      const n = entriesIn(m).length;
      const isNow = today >= m.start && today < m.end;
      list.append(h('button', { class: 'item bz-month' + (isNow ? ' now' : ''), onclick: () => openMonth(m) },
        h('div', { class: 'when' }, h('div', {}, `${md(m.start)}–${md(new Date(m.end.getTime() - 86400000))}`), h('div', { class: 'muted small' }, m.jie + (isNow ? '・本月' : ''))),
        h('div', { class: 'gz' }, h('div', { class: 'serif' }, m.gz), h('div', { class: 'muted small' }, s ? s.stemGod : `${tenGodFree(m.gz)}`)),
        h('div', { class: 'lv' }, s ? [dots(s.level), h('div', { class: 'small' }, s.level.name)] : null, n ? h('div', { class: 'muted small' }, `${n} 則紀錄`) : null),
        h('span', { class: 'chev' }, '›')));
    }
    parts.push(list);

    parts.push(h('details', { class: 'panel small', style: { marginTop: '16px', lineHeight: 1.8 } },
      h('summary', {}, '參考規則（怎麼算的）'),
      h('div', {}, '這是固定規則算出來的參考，不是準確預測。'),
      h('ul', { style: { paddingLeft: '1.2em', margin: '6px 0' } },
        h('li', {}, '干支：用 lunar-javascript 排盤，以節氣換月、立春換年，時間以台灣時間（UTC+8）計，沒有換算真太陽時。'),
        h('li', {}, '身強身弱：數天干和地支藏干裡生扶日主（同五行、生日主的五行）的比例，月支加倍；55% 以上身強、45% 以下身弱，中間算中和。沒有考慮調候、從格、合化。'),
        h('li', {}, '喜忌：身強喜食傷、財、官殺，忌比劫、印；身弱反過來；中和不分喜忌。'),
        h('li', {}, '流月天干的十神：喜 +2、忌 −2。流月地支本氣的十神：喜 +1、忌 −1。'),
        h('li', {}, '地支相沖：沖日支 −2，沖年支、月支、時支各 −1。地支六合：合日支 +1，合其他柱各 +0.5。'),
        h('li', {}, `等級：${LEVELS.map((l) => l.min === -Infinity ? `${l.name}（−2.5 以下）` : `${l.name}（${l.min} 以上）`).join('、')}。`),
        h('li', {}, '流年用同一套規則計分。'))));
    fill(page, ...parts);
    if (target) {
      const m = months.find((x) => target >= x.start && target < x.end) || months.find((x) => target < x.end);
      if (m) setTimeout(() => openMonth(m), 50);
    }
  }

  draw();
}

// 沒有生日時月份列顯示五行
function tenGodFree(gz) { return `${element(gz[0])}${zhiElement(gz[1])}`; }
