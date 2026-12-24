// 運勢分頁：出生資料、日記上要顯示哪一種運勢、本月摘要、八字命盤、星盤、計算規則
import { allEntries } from '../db.js';
import { h, fill, openSheet, confirmSheet, toast } from '../util.js';
import { LENSES, getLens, setLens, getBirth, setBirth, loadSystem, resetSystems, LEVEL_TABLE, getHouseSystem, setHouseSystem } from '../systems.js';
import { element, zhiElement } from '../bazi.js';
import { signName, degMin, HOUSE_SYSTEMS } from '../astro.js';
import { PLACES } from '../places.js';
import { dots, openPeriodSheet } from './period-sheet.js';

export async function render(root) {
  const page = h('div', {}, h('p', { class: 'center muted' }, '計算中…'));
  root.append(h('div', { class: 'topbar' }, h('h1', {}, '運勢')), page);

  async function draw() {
    let birth, bazi, astro, entries;
    try {
      [birth, bazi, astro, entries] = await Promise.all([getBirth(), loadSystem('bazi'), loadSystem('astro'), allEntries()]);
    } catch (err) {
      fill(page, h('div', { class: 'empty' }, '曆法或天文資料讀不到，請確認網路後重新整理。'));
      return;
    }
    const now = new Date();
    const parts = [];

    parts.push(h('div', { class: 'section-title' }, '出生資料'));
    if (birth?.date) {
      const placeText = birth.time ? (birth.place ? birth.place.name : '沒有填地點') : '';
      parts.push(h('div', { class: 'panel row' },
        h('div', {}, h('div', { class: 'serif', style: { fontSize: '17px' } }, birth.date.replaceAll('-', '/') + (birth.time ? ' ' + birth.time : '')),
          h('div', { class: 'muted small' }, [birth.time ? '' : '時間不詳', placeText].filter(Boolean).join('・'))),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn small', onclick: editBirth }, '修改')));
    } else {
      parts.push(h('div', { class: 'panel stack' },
        h('div', { class: 'small', style: { lineHeight: 1.7 } }, '填出生日期就能排八字和星盤，日記的月曆、年度會多出每段時間的參考等級。時間和地點選填，填越多算得越完整。'),
        h('button', { class: 'btn primary block', onclick: editBirth }, '設定生日')));
    }
    parts.push(h('p', { class: 'muted small', style: { margin: '8px 4px' } }, '生日只存在這支手機，不會上傳，也不會放進匯出的備份檔。'));

    parts.push(h('div', { class: 'section-title' }, '日記上顯示'));
    const seg = h('div', { class: 'seg', role: 'tablist' });
    const drawSeg = () => fill(seg, ...LENSES.map(([id, name]) => h('button', {
      class: getLens() === id ? 'on' : '', role: 'tab', 'aria-selected': String(getLens() === id),
      onclick: () => { setLens(id); drawSeg(); toast(id === 'none' ? '日記不顯示運勢' : `日記會顯示${name}`); },
    }, name)));
    drawSeg();
    parts.push(seg, h('p', { class: 'muted small', style: { margin: '8px 4px' } }, '選了之後，日記的月曆、年度、時間軸和紀錄頁會標出對應的段落和等級。一次顯示一種，日記右上角也能切換。'));

    parts.push(h('div', { class: 'section-title' }, '現在'));
    const nowRow = (sys) => {
      const p = sys.periodAt(now);
      return h('button', { class: 'item', onclick: () => openPeriodSheet(sys, p, entries) },
        h('div', {}, h('div', {}, `${sys.name}・${p.title}`), h('div', { class: 'muted small' }, sys.id === 'bazi' ? p.range : p.sub)),
        h('span', { class: 'spacer' }),
        p.level ? h('span', { class: 'row small' }, dots(p.level), p.level.name) : h('span', { class: 'muted small' }, '未設定生日'),
        h('span', { class: 'chev' }, '›'));
    };
    parts.push(h('div', { class: 'list' }, nowRow(bazi), nowRow(astro)));

    if (bazi.chart) parts.push(h('div', { class: 'section-title' }, '八字命盤'), baziPanel(bazi.chart, bazi));
    if (astro.chart) parts.push(h('div', { class: 'section-title' }, '星盤'), astroPanel(astro.chart));

    parts.push(h('div', { class: 'section-title' }, '怎麼算的'),
      h('details', { class: 'panel small', style: { lineHeight: 1.8 } }, h('summary', {}, '八字參考規則'), rulesList(bazi.rules)),
      h('details', { class: 'panel small', style: { lineHeight: 1.8, marginTop: '8px' } }, h('summary', {}, '星座參考規則'), rulesList(astro.rules)),
      h('p', { class: 'muted small', style: { margin: '8px 4px' } }, `等級：${LEVEL_TABLE.map((l) => l.min === -Infinity ? `${l.name}（−2.5 以下）` : `${l.name}（${String(l.min).replace('-', '−')} 以上）`).join('、')}。這是固定規則算出來的參考，不是準確預測。`));
    fill(page, ...parts);
  }

  function rulesList(rules) {
    return h('ul', { style: { paddingLeft: '1.2em', margin: '6px 0' } }, ...rules.map((r) => h('li', {}, r)));
  }

  function baziPanel(c, sys) {
    const cell = (t, cls = '') => h('div', { class: 'bz-cell ' + cls }, t);
    const table = h('div', { class: 'bz-table', style: { gridTemplateColumns: `44px repeat(${c.pillars.length}, 1fr)` } },
      cell(''), ...c.pillars.map((p) => cell(p.name, 'head')),
      cell('十神', 'rowh'), ...c.pillars.map((p) => cell(p.ganGod, 'god')),
      cell('天干', 'rowh'), ...c.pillars.map((p) => cell(h('span', { class: 'el-' + element(p.gan) }, p.gan), 'big')),
      cell('地支', 'rowh'), ...c.pillars.map((p) => cell(h('span', { class: 'el-' + zhiElement(p.zhi) }, p.zhi), 'big')),
      cell('藏干', 'rowh'), ...c.pillars.map((p) => cell(p.hide.map((x) => h('div', {}, `${x.gan} ${x.god}`)), 'hide')));
    const max = Math.max(...c.dist.map((d) => d.v), 1);
    const bars = h('div', { class: 'bz-dist' }, ...c.dist.map((d) => h('div', { class: 'bz-bar' },
      h('span', { class: 'lab el-' + d.el }, d.el),
      h('span', { class: 'track' }, h('i', { class: 'bg-' + d.el, style: { width: `${(d.v / max) * 100}%` } })),
      h('span', { class: 'num' }, String(d.v)))));
    const strengthName = { strong: '身強', weak: '身弱', balanced: '中和' }[c.strength];
    const strengthText = { strong: '日主力量偏強：遇到食傷、財、官殺的月份比較能發揮；遇到比劫、印的月份力量過多，容易固執或停滯。', weak: '日主力量偏弱：遇到印、比劫的月份得到支撐；遇到食傷、財、官殺的月份消耗大，要量力而為。', balanced: '日主力量接近平衡：十神不加減分，分數主要看地支沖合。' }[c.strength];
    return h('div', { class: 'panel stack', style: { gap: '12px' } },
      h('div', { class: 'serif', style: { fontSize: '17px' } }, `日主 ${c.dm}（${c.dmElement}）・${strengthName}`),
      table,
      !c.hasTime ? h('div', { class: 'muted small' }, '沒有出生時間，所以沒有時柱；五行比例和沖合都只看三柱。') : null,
      ...c.notes.map((n) => h('div', { class: 'warn' }, n)),
      h('div', { class: 'small muted' }, '五行分布（天干各算 1，地支依藏干比例分配）'),
      bars,
      h('div', { class: 'small' }, `生扶日主的比例 ${Math.round(c.ratio * 100)}%（月支加倍計算；55% 以上算身強，45% 以下算身弱）。${strengthText}`),
      c.fav.length ? h('div', { class: 'chips' },
        ...c.fav.map((g) => h('span', { class: 'chip fav' }, '喜 ' + g)),
        ...c.unfav.map((g) => h('span', { class: 'chip unfav' }, '忌 ' + g))) : null);
  }

  function astroPanel(n) {
    const rows = n.bodies.map((b) => [b.zh, `${signName(b.lon)} ${degMin(b.lon)}${b.retro ? ' 逆行' : ''}`, b.house ? `第 ${b.house} 宮` : '', b.key === 'Moon' && !n.hasTime]);
    if (n.asc !== null) rows.unshift(['上升', `${signName(n.asc)} ${degMin(n.asc)}`, '', false], ['天頂', `${signName(n.mc)} ${degMin(n.mc)}`, '', false]);
    const sun = n.bodies[0], moon = n.bodies[1];
    const parts = [
      h('div', { class: 'serif', style: { fontSize: '17px' } }, `太陽${signName(sun.lon)}${n.hasTime ? `・月亮${signName(moon.lon)}` : ''}${n.asc !== null ? `・上升${signName(n.asc)}` : ''}`),
      h('div', { class: 'astro-table' }, ...rows.map(([a, b, c, approx]) => h('div', { class: 'astro-row' + (approx ? ' approx' : '') },
        h('span', { class: 'p' }, a), h('span', {}, b + (approx ? '（大概）' : '')), h('span', { class: 'muted' }, c)))),
    ];
    if (n.cusps) {
      const seg = h('div', { class: 'seg', role: 'tablist' }, ...HOUSE_SYSTEMS.map(([id, name]) => h('button', {
        class: getHouseSystem() === id ? 'on' : '', role: 'tab', 'aria-selected': String(getHouseSystem() === id),
        onclick: () => { if (getHouseSystem() !== id) { setHouseSystem(id); draw(); } },
      }, name)));
      parts.push(
        h('div', { class: 'small muted', style: { marginTop: '4px' } }, '宮位制'), seg,
        n.system !== getHouseSystem() ? h('div', { class: 'small muted' }, `目前用${HOUSE_SYSTEMS.find(([k]) => k === n.system)[1]}。`) : null,
        h('div', { class: 'small muted' }, '宮頭'),
        h('div', { class: 'cusp-grid' }, ...n.cusps.map((c, i) => h('div', { class: 'cusp' }, h('span', { class: 'p' }, `${i + 1}`), `${signName(c)} ${degMin(c)}`))));
    }
    parts.push(...n.notes.map((t) => h('div', { class: 'warn' }, t)));
    return h('div', { class: 'panel stack', style: { gap: '10px' } }, ...parts);
  }

  async function editBirth() {
    const b = (await getBirth()) || {};
    const date = h('input', { class: 'input', type: 'date', value: b.date || '', max: '2100-12-31', min: '1901-01-01' });
    const time = h('input', { class: 'input', type: 'time', value: b.time || '' });
    const unknown = h('input', { type: 'checkbox' });
    unknown.checked = !!b.date && !b.time;
    const place = h('select', { class: 'input' },
      h('option', { value: '' }, '不填'),
      ...PLACES.map((p, i) => h('option', { value: String(i) }, p.name)),
      h('option', { value: 'custom' }, '其他（自己填經緯度）'));
    const lat = h('input', { class: 'input', type: 'number', step: '0.01', placeholder: '緯度，例如 25.03' });
    const lon = h('input', { class: 'input', type: 'number', step: '0.01', placeholder: '經度，例如 121.56' });
    const tz = h('input', { class: 'input', type: 'number', step: '0.5', placeholder: '時區，例如 8' });
    const custom = h('div', { class: 'stack hidden' }, lat, lon, tz);
    if (b.place) {
      const i = PLACES.findIndex((p) => p.name === b.place.name && p.lat === b.place.lat);
      if (i >= 0) place.value = String(i);
      else { place.value = 'custom'; lat.value = b.place.lat; lon.value = b.place.lon; tz.value = b.place.tz; }
    }
    const sync = () => {
      time.disabled = unknown.checked; place.disabled = unknown.checked;
      if (unknown.checked) time.value = '';
      custom.classList.toggle('hidden', place.value !== 'custom' || unknown.checked);
    };
    unknown.addEventListener('change', sync);
    place.addEventListener('change', sync);
    sync();
    openSheet((close) => h('div', { class: 'stack' },
      h('h3', { class: 'serif' }, '出生資料'),
      h('div', { class: 'field' }, h('label', {}, '出生日期（西曆）'), date),
      h('div', { class: 'field' }, h('label', {}, '出生時間（選填，出生地當地時間）'), time),
      h('label', { class: 'row small' }, unknown, '不知道出生時間'),
      h('div', { class: 'field' }, h('label', {}, '出生地（選填，有時間才用得到：上升星座和宮位）'), place, custom),
      h('p', { class: 'muted small', style: { margin: 0 } }, '八字：沒有時間只排年月日三柱。星座：沒有時間月亮只是大概；沒有地點算不出上升和宮位。'),
      h('button', { class: 'btn primary block', onclick: async () => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { toast('請先填出生日期'); return; }
        const y = Number(date.value.slice(0, 4));
        if (y < 1901 || y > 2099) { toast('出生年份請在 1901–2099 之間'); return; }
        let pl = null;
        if (!unknown.checked && place.value === 'custom') {
          const a = Number(lat.value), o = Number(lon.value), z = Number(tz.value);
          if (!lat.value || !lon.value || !tz.value || Math.abs(a) > 90 || Math.abs(o) > 180 || Math.abs(z) > 14) { toast('請填正確的緯度、經度和時區'); return; }
          pl = { name: `${a}, ${o}`, lat: a, lon: o, tz: z };
        } else if (!unknown.checked && place.value !== '') pl = { ...PLACES[Number(place.value)] };
        await setBirth({ date: date.value, time: unknown.checked ? '' : time.value, place: pl });
        resetSystems();
        close();
        draw();
      } }, '儲存'),
      b.date ? h('button', { class: 'btn danger block', onclick: async () => {
        close();
        if (await confirmSheet({ title: '刪除出生資料？', message: '刪除後只顯示干支和天象，不顯示參考等級。日記不受影響。', ok: '刪除', danger: true })) {
          await setBirth(null);
          resetSystems();
          draw();
        }
      } }, '刪除出生資料') : null,
      h('button', { class: 'btn block', onclick: close }, '取消')));
  }

  draw();
}
