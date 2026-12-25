// 紫微命盤：手機寬度的 4×4 格，中間兩格合併放基本資料
import { h } from '../util.js';
import { MONTH_NAME, dayName } from '../ziwei.js';

// 宮位索引（寅=0）在 4×4 格裡的位置
const POS = { 3: [1, 1], 4: [1, 2], 5: [1, 3], 6: [1, 4], 2: [2, 1], 7: [2, 4], 1: [3, 1], 8: [3, 4], 0: [4, 1], 11: [4, 2], 10: [4, 3], 9: [4, 4] };
export const pn = (name) => (name.endsWith('宮') ? name : name + '宮');

/**
 * chart：本命盤；opts.decIdx 現在的大限宮；opts.flow = { idx, label, short, hua: [{hua, star, idx}] } 流年或流月；opts.onPick(idx)
 */
export function ziweiGrid(chart, { decIdx = -1, flow = null, onPick = null, today = null } = {}) {
  const grid = h('div', { class: 'zw-grid', role: 'group', 'aria-label': '紫微命盤十二宮' });
  for (const p of chart.palaces) {
    const majors = p.stars.filter((s) => s.kind === 'major');
    const natalHua = p.stars.filter((s) => s.hua && s.kind !== 'major');
    const flowHua = flow ? flow.hua.filter((x) => x.idx === p.idx) : [];
    const cls = ['zw-cell', p.idx === chart.soul ? 'soul' : '', p.idx === decIdx ? 'dec' : '', flow && flow.idx === p.idx ? 'flow' : ''].join(' ');
    const [r, c] = POS[p.idx];
    const label = `${pn(p.name)}，${p.zhi}，${majors.length ? majors.map((s) => s.name).join('、') : '沒有主星'}`;
    grid.append(h(onPick ? 'button' : 'div', { class: cls, style: { gridRow: String(r), gridColumn: String(c) }, onclick: onPick ? () => onPick(p.idx) : null, 'aria-label': label },
      h('div', { class: 'pn' }, p.name, p.idx === chart.body ? h('span', { class: 'zw-tag body' }, '身') : null, flow && flow.idx === p.idx ? h('span', { class: 'zw-tag' }, flow.label) : null),
      h('div', { class: majors.length ? 'st' : 'st none' },
        ...(majors.length ? majors.flatMap((s, k) => [k ? h('br') : null, s.name, s.bright ? h('sub', {}, s.bright) : null, s.hua ? h('span', { class: 'zw-hua ' + s.hua }, s.hua) : null]) : ['空宮']),
        ...natalHua.map((s) => h('span', { class: 'zw-hua ' + s.hua, title: s.name + '化' + s.hua }, s.name + s.hua)),
        ...flowHua.map((x) => h('span', { class: 'zw-hua flow ' + x.hua, title: x.star + '化' + x.hua }, flow.short + x.hua))),
      h('div', { class: 'bt' }, h('span', {}, p.gan + p.zhi), p.decadal ? h('span', {}, `${p.decadal.from}–${p.decadal.to}`) : null)));
  }
  const lu = chart.lunar;
  grid.append(h('div', { class: 'zw-center' },
    h('strong', {}, `${chart.yinyang ? chart.yinyang + '・' : ''}${chart.juName}`),
    h('div', {}, `命主 ${chart.soulStar}・身主 ${chart.bodyStar}`),
    h('div', {}, `農曆 ${chart.yearGz}年 ${lu.leap ? '閏' : ''}${MONTH_NAME[lu.month]}${dayName(lu.day)} ${chart.hourZhi}時`),
    today ? h('div', {}, today) : null));
  return grid;
}
