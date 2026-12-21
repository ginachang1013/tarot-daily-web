// app 抽牌：問題與張數 → 3D 洗牌 → 切牌 → 扇形攤牌選牌 → 翻牌 → 底牌 → 存進日記
import * as THREE from '../../vendor/three.module.js';
import { card, cardName, cardImage, backImage, SPREADS, freeSpread, spreadById, RWS } from '../cards.js';
import { h, openSheet, confirmSheet, toast, fill } from '../util.js';
import { loadDeck, DrawSession } from '../shuffle.js';
import { newEntry } from '../model.js';
import { setPending } from '../draft.js';
import { go, back } from '../nav.js';
import { quickReadingFor, quickView } from '../quick.js';

const PREF = 'tarot-draw-pref';
const loadPref = () => { try { return { count: 3, bottom: true, ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch { return { count: 3, bottom: true }; } };
const savePref = (p) => { try { localStorage.setItem(PREF, JSON.stringify(p)); } catch { /* 忽略 */ } };

export async function render(root) {
  const pref = loadPref();
  const setup = { question: '', count: pref.count, bottom: pref.bottom, spreadID: null };
  let stop = null;

  drawSetup();
  return () => stop?.();

  // ---------- 第一步：問題與張數（一般畫面） ----------
  function drawSetup() {
    const q = h('textarea', { class: 'input', style: { minHeight: '70px' }, placeholder: '想問的問題（可留空，當作今日指引）' });
    q.value = setup.question;
    q.addEventListener('input', () => { setup.question = q.value; });
    const countSeg = h('div', { class: 'seg' });
    const drawCount = () => fill(countSeg, ...[1, 2, 3].map((n) => h('button', {
      class: !setup.spreadID && setup.count === n ? 'on' : '', onclick: () => { setup.count = n; setup.spreadID = null; drawCount(); drawSpreadLine(); },
    }, `${n} 張`)));
    drawCount();
    const spreadLine = h('div');
    const drawSpreadLine = () => {
      const sp = setup.spreadID ? spreadById(setup.spreadID) : null;
      fill(spreadLine, sp
        ? h('div', { class: 'row' }, h('span', { class: 'small' }, `目前使用牌陣：${sp.name}（${sp.positions.length} 張）`), h('span', { class: 'spacer' }),
          h('button', { class: 'btn small ghost', onclick: () => { setup.spreadID = null; drawCount(); drawSpreadLine(); } }, '不用牌陣'))
        : h('button', { class: 'btn small ghost', style: { paddingLeft: 0 }, onclick: chooseSpread }, '改用牌陣（三張牌陣、二擇一、凱爾特十字）'));
    };
    drawSpreadLine();
    const bottomToggle = h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: setup.bottom ? true : null, onchange: (e) => { setup.bottom = e.target.checked; } }), h('span'));

    function chooseSpread() {
      openSheet((close) => h('div', {}, h('h3', { class: 'serif' }, '牌陣'),
        ...SPREADS.map((s) => h('button', { class: 'choice', onclick: () => { setup.spreadID = s.id; close(); drawCount(); drawSpreadLine(); } },
          h('span', { class: 'ic' }, String(s.positions.length)),
          h('span', {}, h('div', { class: 't' }, s.name), h('div', { class: 'd' }, `${s.summary}・${s.positions.map((p) => p.name).join('、')}`))))));
    }

    fill(root, 
      h('div', { class: 'navbar' }, h('button', { class: 'nb', onclick: () => back('/') }, '取消'), h('div', { class: 'title' }, 'app 抽牌'), h('span', { class: 'nb' })),
      h('div', { class: 'stack', style: { gap: '16px', paddingTop: '8px' } },
        h('div', { class: 'field' }, h('label', {}, '問題'), q),
        h('div', { class: 'field' }, h('label', {}, '抽幾張'), countSeg, spreadLine),
        h('div', { class: 'panel row' }, h('div', { style: { flex: 1 } }, h('div', {}, '看底牌'), h('div', { class: 'muted small' }, '底牌是切牌後牌堆最底下那張，全部翻開後才會顯示。')), bottomToggle),
        h('button', { class: 'btn primary block', onclick: start }, '開始洗牌'),
        h('div', { class: 'muted small center' }, '開始洗牌後，問題和張數就不能再改。')));
  }

  async function start() {
    savePref({ count: setup.count, bottom: setup.bottom });
    const spread = setup.spreadID ? spreadById(setup.spreadID) : freeSpread(setup.count);
    const deck = await loadDeck();
    const session = new DrawSession(deck, spread);
    session.includeBottom = setup.bottom;
    try {
      stop = startTable(root, session, setup.question.trim());
    } catch (err) {
      console.error(err);
      toast('這台裝置沒辦法顯示 3D 畫面：' + (err?.message || ''), 4000);
    }
  }
}

// ---------- 3D 牌桌 ----------
const CARD_W = 1;
const CARD_H = 1429 / 825;
const THICK = 0.011;
const WORLD_W = 7.2;
const WORLD_H = 12.6;
const SLOT_CZ = -3.0; // 牌陣區中心
const SLOT_BOX = { w: 6.8, h: 5.6 };
const DECK_C = { x: 0, z: 0.4 }; // 洗牌、切牌時牌堆的位置
const DECK_S = 2.6; // 手機上牌堆要夠大；洗牌分成兩疊時 1.28 × DECK_S 不能超過畫面半寬 3.6
const FAN = { cx: 0, cz: 9.8, r: 6.3, spread: 0.5, s: 1.12 };

function startTable(root, session, question) {
  document.body.classList.add('fullscreen');
  const startedAt = new Date();
  const N = session.deck.length;

  // DOM
  const canvasHost = h('div', { class: 'draw-stage' });
  const labelLayer = h('div', { style: { position: 'absolute', inset: 0, pointerEvents: 'none' } });
  canvasHost.append(labelLayer);
  const hint = h('div', { class: 'draw-hint' });
  const controls = h('div', { class: 'draw-controls' });
  const wrap = h('div', { class: 'draw-wrap' },
    h('div', { class: 'navbar' }, h('button', { class: 'nb', onclick: discard }, '放棄'), h('div', { class: 'title' }, question || '今日指引'), h('span', { class: 'nb' })),
    canvasHost, hint, controls);
  fill(root, wrap);

  // three.js
  // 有 WebGL 用 three.js 畫；沒有（或建立失敗）就用一般網頁元素照同樣的位置排牌
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } catch (err) {
    console.warn('改用平面模式', err);
    renderer = new DomRenderer();
  }
  canvasHost.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  const TILT = 0.2;

  const loader = new THREE.TextureLoader();
  const tex = (url) => { const t = loader.load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const backMat = new THREE.MeshBasicMaterial({ map: tex(backImage()) });
  const blankMat = new THREE.MeshBasicMaterial({ color: 0xEFE6E3 });
  const plane = new THREE.PlaneGeometry(CARD_W, CARD_H);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x4A4446, transparent: true, opacity: 0.12 });

  const frontMats = new Map();
  const frontMat = (id) => {
    if (!frontMats.has(id)) frontMats.set(id, new THREE.MeshBasicMaterial({ map: tex(cardImage(id)) }));
    return frontMats.get(id);
  };

  // 每張牌：outer（位置、方向）→ flip（左右翻）→ 牌背朝上、牌面朝下
  const visuals = new Map();
  for (const c of session.deck) {
    const outer = new THREE.Group();
    const flip = new THREE.Group();
    const back = new THREE.Mesh(plane, backMat);
    back.rotation.x = -Math.PI / 2;
    back.position.y = 0.002;
    const front = new THREE.Mesh(plane, blankMat);
    front.rotation.x = Math.PI / 2;
    front.rotateZ(Math.PI);
    front.position.y = -0.002;
    flip.add(back, front);
    outer.add(flip);
    scene.add(outer);
    const jitter = { x: (Math.random() - 0.5) * 0.03, z: (Math.random() - 0.5) * 0.03, yaw: (Math.random() - 0.5) * 0.02 };
    const v = { id: c.id, isReversed: c.isReversed, outer, flip, front, jitter, baseYaw: 0, delay: 0,
      cur: { x: 0, y: 0, z: 0, yaw: 0, flip: 0, s: DECK_S }, tgt: { x: 0, y: 0, z: 0, yaw: 0, flip: 0, s: DECK_S }, frontLoaded: false };
    back.userData.v = v;
    front.userData.v = v;
    visuals.set(c.id, v);
    renderer.addCard?.(v);
  }
  const vOf = (c) => visuals.get(c.id);

  // 牌堆下面的淡影子
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W * 1.08, CARD_H * 1.06), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(DECK_C.x + 0.05, -0.01, DECK_C.z + 0.06);
  shadow.scale.setScalar(DECK_S);
  scene.add(shadow);

  function setTarget(v, t, delayMs = 0) {
    Object.assign(v.tgt, t);
    v.delay = performance.now() + delayMs;
  }
  function yawFor(v) { return v.baseYaw + (v.isReversed ? Math.PI : 0); }

  /** 牌堆：deck 陣列第 0 張在最上面 */
  function stackTargets(order, { cx = DECK_C.x, cz = DECK_C.z, s = DECK_S, stagger = 0, dx = 0, lift = 0 } = {}) {
    const n = order.length;
    order.forEach((c, i) => {
      const v = vOf(c);
      v.baseYaw = 0;
      setTarget(v, { x: cx + dx + v.jitter.x * s, y: (n - 1 - i) * THICK * s + lift, z: cz + v.jitter.z * s, yaw: yawFor(v) + v.jitter.yaw, flip: 0, s }, stagger ? (n - 1 - i) * stagger : 0);
    });
  }

  // 位置換算
  function fanPose(deckIndex) {
    const a = -FAN.spread + (2 * FAN.spread * deckIndex) / Math.max(1, N - 1);
    return { x: FAN.cx + FAN.r * Math.sin(a), z: FAN.cz - FAN.r * Math.cos(a), yaw: -a, a };
  }
  const spread = session.spread;
  const boardAspect = spread.aspectRatio || 1.4;
  const Bw = Math.min(SLOT_BOX.w, SLOT_BOX.h * boardAspect);
  const Bh = Bw / boardAspect;
  const slotScale = (spread.cardWidth || 0.26) * Bw / CARD_W;
  function slotPose(p) {
    return { x: (p.x - 0.5) * Bw, z: SLOT_CZ + (p.y - 0.5) * Bh, yaw: ((p.rotation || 0) * Math.PI) / 180, s: slotScale };
  }

  // 畫面大小
  function resize() {
    const w = canvasHost.clientWidth, hh = canvasHost.clientHeight;
    if (!w || !hh) return;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(WORLD_H / 2 / t, WORLD_W / 2 / (t * camera.aspect)) * 1.02;
    camera.position.set(0, dist * Math.cos(TILT), dist * Math.sin(TILT));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvasHost);
  resize();

  // 動畫：每張牌往目標值平滑靠近
  let raf = 0, last = performance.now(), alive = true;
  function frame(now) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const k = 1 - Math.exp(-dt * 11);
    for (const v of visuals.values()) {
      if (now < v.delay) { apply(v); continue; }
      for (const key of ['x', 'y', 'z', 'yaw', 'flip', 's']) v.cur[key] += (v.tgt[key] - v.cur[key]) * k;
      apply(v);
    }
    updateLabels();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  function apply(v) {
    const c = v.cur;
    v.outer.position.set(c.x, c.y + Math.sin(Math.min(Math.PI, Math.abs(c.flip))) * 0.9 * c.s, c.z);
    v.outer.rotation.y = c.yaw;
    v.outer.scale.setScalar(c.s);
    v.flip.rotation.z = c.flip;
  }
  // 一開始直接放在牌堆位置，不要從原點飛出來
  stackTargets(session.deck);
  for (const v of visuals.values()) Object.assign(v.cur, v.tgt);
  raf = requestAnimationFrame(frame);

  // 位置標籤（HTML 疊在畫面上）
  const labels = [];
  function setLabels(list) {
    fill(labelLayer, );
    labels.length = 0;
    for (const l of list) {
      const el = h('div', { style: { position: 'absolute', transform: 'translate(-50%, -100%)', fontSize: '12px', color: 'var(--ink2)', whiteSpace: 'nowrap', fontFamily: 'var(--serif)' } }, l.text);
      labelLayer.append(el);
      labels.push({ el, pos: new THREE.Vector3(l.x, 0, l.z) });
    }
  }
  function updateLabels() {
    if (!labels.length) return;
    const w = canvasHost.clientWidth, hh = canvasHost.clientHeight;
    for (const l of labels) {
      const p = l.pos.clone().project(camera);
      l.el.style.left = ((p.x + 1) / 2) * w + 'px';
      l.el.style.top = ((1 - p.y) / 2) * hh + 'px';
    }
  }
  function slotLabels(extra = []) {
    const list = spread.positions.map((p) => {
      const sp = slotPose(p);
      const halfH = (Math.abs(Math.sin(sp.yaw)) > 0.5 ? CARD_W : CARD_H) * sp.s / 2;
      return { text: p.name || (spread.positions.length > 1 ? `第 ${p.index} 張` : ''), x: sp.x + (p.rotation ? 0.55 * sp.s : 0), z: sp.z - halfH - 0.08 };
    });
    setLabels([...list, ...extra]);
  }

  // 輸入：把觸控點投到桌面上
  const raycaster = new THREE.Raycaster();
  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function toTable(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    return { point: raycaster.ray.intersectPlane(tablePlane, p) ? p : null, ndc };
  }

  let stage = 'shuffle';
  let busy = false;
  let selectedIndex = null; // 扇形裡選中的牌（deck index）
  let selectedSlot = null; // 翻牌階段選中的位置
  const after = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- 洗牌 ----------
  async function riffleAnim() {
    if (busy) return;
    busy = true;
    const before = session.deck;
    const r = session.riffleOnce();
    const top = before.slice(0, r.split);
    const bottom = before.slice(r.split);
    const s = DECK_S;
    // 分成左右兩疊；被轉向的那疊在分開時轉 180°
    top.forEach((c, i) => {
      const v = vOf(c);
      if (r.turned) v.isReversed = !v.isReversed;
      const order = r.turned ? i : top.length - 1 - i;
      setTarget(v, { x: DECK_C.x - 0.78 * s, y: order * THICK * s + 0.02, z: DECK_C.z + 0.05, yaw: yawFor(v) + 0.12, s });
    });
    bottom.forEach((c, j) => {
      const v = vOf(c);
      setTarget(v, { x: DECK_C.x + 0.78 * s, y: (bottom.length - 1 - j) * THICK * s + 0.02, z: DECK_C.z + 0.05, yaw: yawFor(v) - 0.12, s });
    });
    await after(330);
    // 交錯落回中間，底下的先落
    stackTargets(session.deck, { stagger: 5 });
    await after(N * 5 + 260);
    busy = false;
    drawControls();
  }

  let holding = false;
  async function startHold() {
    if (stage !== 'shuffle' || holding) return;
    holding = true;
    while (holding && alive && stage === 'shuffle') {
      await riffleAnim();
      await after(120);
    }
  }
  function endHold() { holding = false; }

  // ---------- 切牌 ----------
  let cutIndex = Math.round(N / 2);
  function previewCut() {
    session.deck.forEach((c, i) => {
      const v = vOf(c);
      const isTop = i < cutIndex;
      setTarget(v, { x: DECK_C.x + v.jitter.x * DECK_S + (isTop ? -0.55 * DECK_S : 0), y: (N - 1 - i) * THICK * DECK_S + (isTop ? 0.25 : 0), z: DECK_C.z + v.jitter.z * DECK_S + (isTop ? -0.25 : 0), yaw: yawFor(v) + (isTop ? -0.08 : 0), s: DECK_S });
    });
  }
  async function doCut() {
    busy = true;
    const top = session.deck.slice(0, cutIndex);
    // 上面那疊往右上方拿開（往正右邊會超出手機畫面）
    top.forEach((c, i) => setTarget(vOf(c), { x: DECK_C.x + 0.8 * DECK_S, y: (top.length - 1 - i) * THICK * DECK_S + 0.3, z: DECK_C.z - 0.6 * CARD_H * DECK_S }));
    await after(380);
    session.doCut(cutIndex);
    stackTargets(session.deck, { stagger: 3 });
    await after(N * 3 + 300);
    busy = false;
  }

  // ---------- 攤牌 ----------
  function fanOut() {
    shadow.visible = false;
    session.deck.forEach((c, i) => {
      const v = vOf(c);
      if (session.isTaken(i)) return;
      const p = fanPose(i);
      v.baseYaw = p.yaw;
      const lifted = selectedIndex === i ? 0.55 : 0;
      setTarget(v, { x: p.x + Math.sin(p.a) * lifted, y: i * 0.004 + (lifted ? 0.1 : 0), z: p.z - Math.cos(p.a) * lifted, yaw: yawFor(v), flip: 0, s: FAN.s });
    });
  }
  function placeDrawn() {
    for (const d of session.drawn) {
      const v = vOf(d.card);
      const p = spread.positions.find((x) => x.index === d.positionIndex);
      const sp = slotPose(p);
      v.baseYaw = sp.yaw;
      const lift = selectedSlot === d.positionIndex && !d.flipped ? 0.25 : 0;
      setTarget(v, { x: sp.x, y: 0.05 + d.positionIndex * 0.01 + lift, z: sp.z, yaw: yawFor(v), flip: d.flipped ? Math.PI : 0, s: sp.s * (lift ? 1.05 : 1) });
    }
  }
  function ensureFront(v) {
    if (v.frontLoaded) return;
    v.front.material = frontMat(v.id);
    v.frontLoaded = true;
  }

  function pickFanAt(e) {
    const { point } = toTable(e);
    if (!point) return null;
    const a = Math.atan2(point.x - FAN.cx, FAN.cz - point.z);
    const dist = Math.hypot(point.x - FAN.cx, FAN.cz - point.z);
    if (dist < FAN.r - CARD_H * FAN.s * 0.9 || dist > FAN.r + CARD_H * FAN.s * 0.9 || Math.abs(a) > FAN.spread + 0.08) return null;
    let idx = Math.round(((a + FAN.spread) / (2 * FAN.spread)) * (N - 1));
    idx = Math.max(0, Math.min(N - 1, idx));
    // 已被抽走的位置往旁邊找最近還在的牌
    for (let off = 0; off < N; off++) {
      for (const j of [idx + off, idx - off]) if (j >= 0 && j < N && !session.isTaken(j)) return j;
    }
    return null;
  }
  function pickSlotAt(e) {
    const { ndc } = toTable(e);
    raycaster.setFromCamera(ndc, camera);
    const meshes = session.drawn.flatMap((d) => vOf(d.card).flip.children);
    const hits = raycaster.intersectObjects(meshes, false).map((hit) => hit.object.userData.v);
    const ds = hits.map((v) => session.drawn.find((d) => d.card.id === v.id)).filter(Boolean);
    const target = ds.find((d) => !d.flipped) || ds[0];
    return target ? target.positionIndex : null;
  }

  function drawOne() {
    if (selectedIndex == null) return;
    const pos = session.nextPosition;
    if (!pos) return;
    const d = session.draw(selectedIndex, pos.index);
    if (d) ensureFront(vOf(d.card)); // 先載入牌面，翻牌時才不會空白
    selectedIndex = null;
    placeDrawn();
    fanOut();
    if (session.complete) stage = 'reveal';
    drawControls();
  }

  async function flipSlot(positionIndex) {
    const d = session.drawn.find((x) => x.positionIndex === positionIndex);
    if (!d || d.flipped) return;
    ensureFront(vOf(d.card));
    session.flip(positionIndex);
    if (selectedSlot === positionIndex) selectedSlot = null;
    placeDrawn();
    drawControls();
    if (session.allFlipped) { await after(500); finishReveal(); }
  }

  let bottomShown = false;
  async function finishReveal() {
    stage = 'done';
    drawControls();
    // 剩下的牌收成一疊
    const rest = session.deck.filter((_, i) => !session.isTaken(i));
    const cx = 0, cz = 3.4, s = 1.05;
    rest.forEach((c, i) => {
      const v = vOf(c);
      v.baseYaw = 0;
      setTarget(v, { x: cx + v.jitter.x, y: (rest.length - 1 - i) * THICK * s, z: cz + v.jitter.z, yaw: yawFor(v) + v.jitter.yaw, flip: 0, s }, i * 4);
    });
    shadow.position.set(cx + 0.05, -0.01, cz + 0.06);
    shadow.scale.setScalar(s);
    shadow.visible = true;
    await after(rest.length * 4 + 500);
    if (session.includeBottom && session.bottomCard) {
      const b = session.bottomCard;
      const v = vOf(b);
      ensureFront(v);
      // 底牌一律正位：翻開時轉正
      setTarget(v, { x: cx + 2.0, y: 0.08, z: cz, yaw: v.baseYaw, flip: 0, s });
      await after(450);
      setTarget(v, { flip: Math.PI });
      bottomShown = true;
      slotLabels([{ text: '底牌', x: cx + 2.0, z: cz - (CARD_H * s) / 2 - 0.08 }]);
    }
    drawControls();
  }

  // ---------- 觸控 ----------
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture?.(e.pointerId);
    if (stage === 'shuffle') { startHold(); return; }
    if (stage === 'fan') {
      const idx = pickFanAt(e);
      if (idx == null) return;
      if (idx === selectedIndex) { drawOne(); return; }
      selectedIndex = idx; fanOut(); drawControls();
      return;
    }
    if (stage === 'reveal') {
      const slot = pickSlotAt(e);
      if (slot == null) return;
      selectedSlot = slot; placeDrawn(); drawControls();
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (stage === 'fan' && e.buttons) {
      const idx = pickFanAt(e);
      if (idx != null && idx !== selectedIndex) { selectedIndex = idx; fanOut(); drawControls(); }
    }
  });
  const up = () => endHold();
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', up);

  // ---------- 下方按鈕 ----------
  function drawControls() {
    const parts = [];
    if (stage === 'shuffle') {
      hint.textContent = session.lastTurned && session.riffleCount ? '有一疊牌被轉向了，會產生逆位' : '按住牌堆開始洗牌，放開就停';
      parts.push(h('div', { class: 'center small muted' }, `已洗 ${session.riffleCount} 次`),
        h('div', { class: 'row' },
          h('button', { class: 'btn', disabled: busy ? true : null, onclick: riffleAnim }, '洗一次'),
          h('button', { class: 'btn' + (session.turnNext ? ' teal' : ''), 'aria-pressed': String(session.turnNext), onclick: () => { session.turnNext = !session.turnNext; drawControls(); } }, '下一次轉半疊')),
        h('button', { class: 'btn primary block', disabled: session.riffleCount === 0 || busy ? true : null, onclick: toCut }, '下一步：切牌'));
    } else if (stage === 'cut') {
      hint.textContent = '點牌堆側邊，選擇從哪裡切開';
      const edge = h('div', { class: 'cut-edge', role: 'slider', 'aria-label': '切牌位置', 'aria-valuemin': '1', 'aria-valuemax': String(N - 1), 'aria-valuenow': String(cutIndex) },
        h('div', { class: 'top', style: { width: (cutIndex / N) * 100 + '%' } }),
        h('div', { class: 'knife', style: { left: `calc(${(cutIndex / N) * 100}% - 1px)` } }));
      const setFrom = (e) => {
        const rect = edge.getBoundingClientRect();
        cutIndex = Math.max(1, Math.min(N - 1, Math.round(((e.clientX - rect.left) / rect.width) * N)));
        edge.firstChild.style.width = (cutIndex / N) * 100 + '%';
        edge.lastChild.style.left = `calc(${(cutIndex / N) * 100}% - 1px)`;
        counts.textContent = `上面一疊 ${cutIndex} 張・下面一疊 ${N - cutIndex} 張`;
        previewCut();
      };
      edge.addEventListener('pointerdown', (e) => { edge.setPointerCapture?.(e.pointerId); setFrom(e); });
      edge.addEventListener('pointermove', (e) => { if (e.buttons) setFrom(e); });
      const counts = h('div', { class: 'center small muted' }, `上面一疊 ${cutIndex} 張・下面一疊 ${N - cutIndex} 張`);
      parts.push(h('div', { class: 'small muted' }, '牌堆側邊（左邊是上面）'), edge, counts,
        h('button', { class: 'btn primary block', disabled: busy ? true : null, onclick: async () => { await doCut(); toFan(); } }, '切牌：下面那疊放到上面'),
        h('button', { class: 'btn block', disabled: busy ? true : null, onclick: () => { session.cutIndex = 0; stackTargets(session.deck); toFan(); } }, '不切，直接攤牌'));
    } else if (stage === 'fan') {
      const pos = session.nextPosition;
      const posName = pos ? (pos.name || `第 ${pos.index} 張`) : '';
      hint.textContent = pos ? `為「${posName}」選一張牌` : '';
      parts.push(h('div', { class: 'row' },
        h('button', { class: 'btn', disabled: selectedIndex == null ? true : null, onclick: () => { selectedIndex = null; fanOut(); drawControls(); } }, '放回'),
        h('button', { class: 'btn primary', disabled: selectedIndex == null ? true : null, onclick: drawOne }, spread.positions.length > 1 && pos?.name ? `放進「${posName}」` : '抽這張')),
        h('div', { class: 'center small muted' }, selectedIndex == null ? '在扇形上點一下或滑過去選牌' : '再點一次也可以直接抽'));
    } else if (stage === 'reveal') {
      const sel = selectedSlot != null ? session.drawn.find((d) => d.positionIndex === selectedSlot) : null;
      hint.textContent = '翻牌是左右翻，不會改變正逆位。';
      parts.push(h('div', { class: 'row' },
        h('button', { class: 'btn primary', disabled: !sel || sel.flipped ? true : null, onclick: () => flipSlot(selectedSlot) }, '翻開'),
        h('button', { class: 'btn', disabled: !sel || sel.flipped ? true : null, onclick: () => {
          const v = vOf(sel.card);
          session.putBack(selectedSlot);
          selectedSlot = null;
          stage = 'fan';
          v.baseYaw = 0;
          fanOut(); placeDrawn(); slotLabels(); drawControls();
        } }, '放回牌堆，重新選')),
        h('button', { class: 'btn block', onclick: async () => {
          for (const d of [...session.drawn]) if (!d.flipped) { ensureFront(vOf(d.card)); session.flip(d.positionIndex); }
          selectedSlot = null; placeDrawn(); drawControls();
          await after(600); finishReveal();
        } }, '全部翻開'),
        h('div', { class: 'center small muted' }, '翻開前可以放回；翻開後就鎖定。點一張牌選它。'));
    } else if (stage === 'done') {
      const b = session.includeBottom ? session.bottomCard : null;
      hint.textContent = '';
      parts.push(h('div', { class: 'small', style: { lineHeight: 1.7 } }, ...session.drawn.slice().sort((a, b2) => a.positionIndex - b2.positionIndex).map((d) => {
        const p = spread.positions.find((x) => x.index === d.positionIndex);
        return h('div', {}, h('span', { class: 'muted' }, (p.name || `第 ${p.index} 張`) + '：'), card(d.card.id).nameZh, d.card.isReversed ? h('span', { style: { color: 'var(--teal)' } }, '（逆位）') : '');
      }), b && bottomShown ? h('div', {}, h('span', { class: 'muted' }, '底牌：'), card(b.id).nameZh) : null));
      const notReady = session.includeBottom && !bottomShown ? true : null;
      parts.push(h('button', { class: 'btn block', disabled: notReady, onclick: showQuick }, '看快速解讀'),
        h('button', { class: 'btn primary block', disabled: notReady, onclick: finish }, '下一步：問 AI、存進日記'));
    }
    fill(controls, ...parts);
  }

  async function toCut() {
    if (session.riffleCount < 7) {
      const ok = await confirmSheet({ title: `目前洗了 ${session.riffleCount} 次`, message: '78 張牌大約要洗 7–9 次才會充分混勻。要再洗幾次，還是就這樣切牌？', ok: '就這樣切牌', cancel: '繼續洗' });
      if (!ok) return;
    }
    stage = 'cut';
    previewCut();
    drawControls();
  }
  function toFan() {
    stage = 'fan';
    slotLabels();
    fanOut();
    drawControls();
  }

  function drawnCards() {
    const cards = spread.positions.map((p) => {
      const d = session.drawn.find((x) => x.positionIndex === p.index);
      return { positionIndex: p.index, positionName: p.name || '', positionMeaning: p.meaning || '', role: 'main', deckID: RWS, deckName: '', cardID: d.card.id, customName: '', subtitle: '', isReversed: d.card.isReversed };
    });
    const b = session.includeBottom ? session.bottomCard : null;
    if (b) cards.push({ positionIndex: 0, positionName: '', positionMeaning: '', role: 'bottom', deckID: RWS, deckName: '', cardID: b.id, customName: '', subtitle: '', isReversed: false }); // 底牌一律正位
    return cards;
  }

  async function showQuick() {
    const res = await quickReadingFor({ question, cards: drawnCards() });
    openSheet((close) => h('div', { class: 'stack' },
      h('h3', { class: 'serif' }, '快速解讀'),
      question ? h('div', { class: 'muted small center' }, question) : null,
      h('div', {}, ...quickView(res)),
      h('button', { class: 'btn primary block', onclick: () => { close(); finish(); } }, '下一步：問 AI、存進日記'),
      h('button', { class: 'btn block', onclick: close }, '關閉')), { full: true });
  }

  function finish() {
    const entry = newEntry({ source: 'app' });
    const r = entry.reading;
    r.question = question;
    r.readingDate = startedAt.toISOString();
    r.spreadID = spread.id;
    r.spreadName = spread.name;
    r.cards = drawnCards();
    setPending({ entry, finalDeck: session.finalDeck() });
    go('/new/app', { replace: true });
  }

  async function discard() {
    const ok = await confirmSheet({ title: '放棄這次抽牌？', message: '不會存檔，牌組也會維持抽牌前的狀態。', ok: '放棄', danger: true, cancel: '繼續抽牌' });
    if (ok) go('/', { replace: true });
  }

  drawControls();

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    endHold();
    ro.disconnect();
    renderer.dispose();
    plane.dispose();
    backMat.map?.dispose();
    for (const m of frontMats.values()) { m.map?.dispose(); m.dispose(); }
    document.body.classList.remove('fullscreen');
  };
}


/** 沒有 WebGL 時的替代畫法：每張牌是一個網頁元素，用同一台相機換算位置 */
class DomRenderer {
  constructor() {
    this.domElement = h('div', { class: 'dom-table' });
    this.cards = [];
    this.w = 1; this.h = 1;
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3();
  }
  setSize(w, hh) { this.w = w; this.h = hh; }
  addCard(v) {
    const back = h('img', { src: backImage(), alt: '', draggable: 'false' });
    const front = h('img', { class: 'front', alt: '', draggable: 'false' });
    const el = h('div', { class: 'dom-card' }, back, front);
    this.domElement.append(el);
    this.cards.push({ v, el, back, front, src: '' });
  }
  render(scene, camera) {
    scene.updateMatrixWorld();
    const { w, h: hh } = this;
    const toScreen = (p) => { p.project(camera); return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * hh }; };
    for (const c of this.cards) {
      const { v } = c;
      const pos = v.outer.position;
      const s = v.outer.scale.x;
      const a = toScreen(this._a.copy(pos));
      const b = toScreen(this._b.set(pos.x + 1, pos.y, pos.z));
      const unit = Math.hypot(b.x - a.x, b.y - a.y);
      const cw = CARD_W * s * unit, ch = CARD_H * s * unit;
      const cos = Math.cos(v.flip.rotation.z);
      const showFront = cos < 0;
      if (showFront) {
        const src = v.front.material.map ? cardImage(v.id) : '';
        if (src !== c.src) { c.src = src; if (src) c.front.src = src; else c.front.removeAttribute('src'); }
      }
      c.back.style.display = showFront ? 'none' : '';
      c.front.style.display = showFront ? '' : 'none';
      const st = c.el.style;
      st.width = cw + 'px';
      st.height = ch + 'px';
      st.zIndex = String(Math.round(pos.y * 1000) + 10);
      st.transform = `translate(${a.x - cw / 2}px, ${a.y - ch / 2}px) rotate(${-v.outer.rotation.y}rad) scaleX(${Math.abs(cos) < 0.02 ? 0.02 : cos})`;
    }
  }
  dispose() { fill(this.domElement, ); this.cards = []; }
}
