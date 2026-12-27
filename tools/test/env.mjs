// 在 Node 裡載入網站的運勢程式：把 IndexedDB 換成記憶體，把 fetch 換成讀檔，加一個夠用的假 DOM。需要 Node 22.15 以上。
process.env.TZ = process.env.TZ || 'Asia/Taipei';
import fs from 'fs';
import vm from 'vm';
import { registerHooks } from 'module';
const root = new URL('../../', import.meta.url);
const names = [...fs.readFileSync(new URL('js/db.js', root), 'utf8').matchAll(/export (?:async )?(?:function|const|let) (\w+)/g)].map((m) => m[1]).filter((n) => !['kvGet', 'kvSet', 'allEntries', 'onChange'].includes(n));
const stub = 'data:text/javascript,' + encodeURIComponent(`export const store={};export const kvGet=async(k)=>store[k];export const kvSet=async(k,v)=>{store[k]=v;};export const allEntries=async()=>[];export const onChange=()=>()=>{};${names.map((n) => `export const ${n}=async()=>null;`).join('')}`);
registerHooks({
  resolve(spec, ctx, next) { return /(^|\/)db\.js$/.test(spec) ? { url: stub, shortCircuit: true, format: 'module' } : next(spec, ctx); },
  load(url, ctx, next) { return url.startsWith(root.href) && url.endsWith('.js') ? { format: 'module', source: fs.readFileSync(new URL(url), 'utf8'), shortCircuit: true } : next(url, ctx); },
});
for (const f of ['lunar.js', 'astronomy.min.js']) vm.runInThisContext(`(function(exports,module,define){${fs.readFileSync(new URL('vendor/' + f, root), 'utf8')}\n}).call(globalThis)`);
const ls = {};
globalThis.localStorage = { getItem: (k) => ls[k] ?? null, setItem: (k, v) => { ls[k] = String(v); } };
globalThis.fetch = async (u) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(new URL(u, root))) });

class Node { constructor() { this.childNodes = []; this.parentElement = null; } }
class Text extends Node { constructor(t) { super(); this.nodeType = 3; this.t = String(t); } get textContent() { return this.t; } }
class El extends Node {
  constructor(tag) { super(); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.style = { setProperty() {} }; this.dataset = {}; this.attrs = {}; this.className = ''; const e = this; this.classList = { contains: (c) => e.className.split(/\s+/).includes(c), add: (c) => { e.className += ' ' + c; }, remove() {}, toggle() {} }; }
  append(...xs) { for (const x of xs) { const n = x instanceof Node ? x : new Text(x); n.parentElement = this; this.childNodes.push(n); } }
  appendChild(x) { this.append(x); return x; }
  replaceChildren(...xs) { this.childNodes = []; this.append(...xs); }
  set innerHTML(v) { this.childNodes = v ? [new Text('')] : []; } get innerHTML() { return ''; }
  set textContent(v) { this.childNodes = []; this.append(v); } get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'class') this.className = v; } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute() {}
  addEventListener() {} removeEventListener() {} scrollIntoView() {} focus() {} remove() {}
  get children() { return this.childNodes.filter((c) => c instanceof El); } get firstChild() { return this.childNodes[0] || null; } get lastChild() { return this.childNodes.at(-1) || null; }
  * walk() { yield this; for (const c of this.children) yield* c.walk(); }
  querySelector(s) { const c = s.replace('.', ''); for (const e of this.walk()) if (e.classList.contains(c)) return e; return new El('div'); } querySelectorAll() { return [...this.walk()]; } closest() { return null; }
}
globalThis.Node = Node; globalThis.HTMLElement = El;
globalThis.document = { createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => new Text(t), getElementById: () => new El('div'), body: new El('body'), head: new El('head'), documentElement: new El('html'), addEventListener() {}, querySelector: () => new El('div') };
globalThis.window = globalThis; globalThis.location = { hash: '' }; globalThis.addEventListener = () => {}; globalThis.history = { replaceState() {}, pushState() {} };

export const El_ = El;
export const lib = globalThis, A = globalThis.Astronomy;
const js = (f) => import(new URL('js/' + f, root));
export const B = await js('bazi.js'), S = await js('astro.js'), Z = await js('ziwei.js'), P = await js('places.js'), Sys = await js('systems.js');
const db = await import(stub);
export const place = (name) => P.PLACES.find((p) => p.name === name) || null;
export async function sys(id, birth) { db.store.birthProfile = birth; Sys.resetSystems(); return Sys.loadSystem(id); }
export function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const p2 = (n) => String(n).padStart(2, '0');
/** 虛構生日 */
export function randBirth(r, y0 = 1950, y1 = 2010) {
  const y = y0 + Math.floor(r() * (y1 - y0)), t = new Date(Date.UTC(y, 0, 1) + Math.floor(r() * 365) * 864e5);
  return { date: t.toISOString().slice(0, 10), time: `${p2(Math.floor(r() * 24))}:${p2(Math.floor(r() * 60))}`, gender: r() < 0.5 ? '男' : '女', place: { ...place('台北') } };
}
/** 用四柱直接排盤（書上命例沒有西曆生日） */
export function fromPillars(ps) {
  const ec = { getYear: () => ps[0], getMonth: () => ps[1], getDay: () => ps[2], getTime: () => ps[3] };
  return B.natalChart({ Solar: { fromYmdHms: () => ({ getLunar: () => ({ getEightChar: () => ec }) }) } }, { date: '2000-01-01', time: '12:00', place: { ...place('台北') } });
}
let failed = 0;
export function check(name, ok, detail = '') { if (!ok) failed++; console.log(`${ok ? '通過' : '不過'}  ${name}${detail ? `：${detail}` : ''}`); }
export const done = () => { process.exitCode = failed ? 1 : 0; };
