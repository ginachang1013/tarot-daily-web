// 運勢頁四段都是同一種卡片，最下面一顆「看完整…」，按了進對的頁；流年頁可以翻上一年、下一年。
// 十年頁點某一年要進那一年的流年頁。名詞的「看分析」都要找得到段落。
import { sys, place, check, done, El_ } from './env.mjs';
El_.prototype.addEventListener = function (k, f) { if (k === 'click') this.click = f; };
let gone = null;
globalThis.location = globalThis.location || { hash: '' };
Object.defineProperty(globalThis.location, 'hash', { set(v) { gone = v.replace(/^#/, ''); }, get() { return ''; }, configurable: true });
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
    const name = `${who}，${id}`;
    if (id === 'ziwei' && !birth?.time) { check(`${name}：只有填時間的說明`, !root.querySelectorAll('*').some((e) => e.classList.contains('more-btn')) && /填出生時間|設定生日和時間/.test(root.textContent)); continue; }
    const mores = root.querySelectorAll('*').filter((e) => e.classList.contains('more-btn')).map((b) => b.textContent.replace(/›$/, ''));
    const want = birth ? ['看完整本命', ...(birth.gender || id === 'astro' ? ['看完整' + { astro: '十年行運', bazi: '大運', ziwei: '大限' }[id]] : []), '看完整流年', '看完整流月'] : ['看完整流年', '看完整流月'];
    check(`${name}：看完整按鈕`, want.every((w, i) => mores[i]?.startsWith(w)) && mores.length === want.length, mores.join('｜'));
    gone = null; root.querySelectorAll('*').filter((e) => e.classList.contains('more-btn')).find((b) => b.textContent.startsWith('看完整流年')).click();
    check(`${name}：看完整流年進流年頁`, /^\/fortune\/year\/\w+\/\d{4}$/.test(gone || ''), gone);
    const yp = new El_('div'); await F.render(yp, [id, gone.split('/').pop()], gone); await wait();
    check(`${name}：流年頁有內容和上下年`, !!find(yp, '上一年') && !!find(yp, '下一年') && (birth ? yp.textContent.length > 200 : yp.textContent.includes('設定生日')), yp.textContent.slice(0, 60));
  }
}
// 十年頁點某一年：進那一年的流年頁
for (const [id, path] of [['bazi', '/fortune/decade/bazi/3'], ['astro', '/fortune/decade/astro/0']]) {
  await sys(id, full);
  const r = new El_('div'); await F.render(r, path.split('/').slice(3), path); await wait();
  gone = null; const bar = r.querySelectorAll('*').find((e) => /^20\d\d /.test(e.attrs['aria-label'] || '') && e.click); bar?.click(); await wait();
  check(`${id} 十年頁點某一年進流年頁`, /^\/fortune\/year\/\w+\/20\d\d$/.test(gone || ''), gone);
}
// 名詞的「看分析」：到 where 指的那一頁要找得到段落（本命頁、運勢頁、今年的流年頁）
import { readFileSync } from 'fs';
const leafText = (el) => [...el.walk()].map((e) => e.childNodes.filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()).filter(Boolean);
for (const id of ['bazi', 'ziwei']) {
  await sys(id, full); localStorage.setItem('tarot-fortune-sys', id);
  const g = JSON.parse(readFileSync(new URL(`../../data/natal-${id}.json`, import.meta.url), 'utf8')).glossary.filter((e) => e.jump);
  const pages = {};
  for (const [k, path] of [['natal', `/fortune/natal/${id}`], ['overview', '/fortune'], ['year', `/fortune/year/${id}/2026`]]) { const r = new El_('div'); await F.render(r, path.split('/').slice(3), path); await wait(); pages[k] = leafText(r); }
  const miss = g.filter((e) => { const re = new RegExp(e.jump); return !pages[e.where || 'natal'].some((x) => re.test(x)); }).map((e) => `${e.term}（${e.where || 'natal'}）`);
  check(`${id} 名詞的看分析都找得到段落`, !miss.length, miss.join('、'));
}
done();
