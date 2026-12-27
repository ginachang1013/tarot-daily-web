// 運勢頁最上面的「今年」「本月」：三套都要跳到對的標題；排不出紫微時不顯示；翻到別的年份時，按「今年」要先翻回今年
import { sys, place, check, done, El_ } from './env.mjs';
El_.prototype.addEventListener = function (k, f) { if (k === 'click') this.click = f; };
let hit = null;
El_.prototype.scrollIntoView = function (o) { hit = { text: this.textContent, block: o.block }; };
const F = await import(new URL('../../js/views/fortune.js', import.meta.url));
const wait = () => new Promise((q) => setTimeout(q, 60));
const find = (root, label) => root.querySelectorAll('*').find((e) => e.attrs['aria-label'] === label);
const full = { date: '1990-06-15', time: '09:30', gender: '女', place: { ...place('台中') } };
for (const [who, birth] of [['完整生日', full], ['沒填時間', { date: '1990-06-15' }], ['沒填生日', undefined]]) {
  for (const id of ['astro', 'bazi', 'ziwei']) {
    await sys(id, birth); localStorage.setItem('fortuneSys', id);
    const root = new El_('div'); await F.render(root, [], '/fortune'); await wait();
    const seg = root.querySelectorAll('*').filter((e) => e.attrs.role === 'tab')[['astro', 'bazi', 'ziwei'].indexOf(id)];
    seg.click?.(); await wait();
    const row = root.querySelector('.jump-row'), name = `${who}，${id}`;
    if (id === 'ziwei' && !birth?.time) { check(`${name}：不顯示按鈕`, row.hidden === true); continue; }
    check(`${name}：顯示兩個按鈕`, row.hidden === false && row.children.length === 2);
    await find(root, '跳到今年的流年').click(); check(`${name}：今年`, hit?.text === '流年今年' && hit.block === 'start', hit?.text); hit = null;
    await find(root, '跳到本月的流月').click(); check(`${name}：本月`, /^流月/.test(hit?.text) && hit.block === 'start', hit?.text); hit = null;
    find(root, '上一年').click(); await wait(); find(root, '上一年').click(); await wait();
    const away = !root.textContent.includes('流年今年');
    await find(root, '跳到今年的流年').click(); check(`${name}：從前年按今年`, away && hit?.text === '流年今年', hit?.text); hit = null;
  }
}
done();
