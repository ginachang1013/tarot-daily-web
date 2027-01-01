// 記錄畫面：記錄實體占卜、app 抽牌後存檔、寫日記、編輯舊紀錄
import { getEntry, getPhotos, saveEntry } from '../db.js';
import { cardThumb, cardName, card, OTHER, RWS, TAG_PRESETS, FREE_PREFIX, spreadById, hasCardImage, zoomCard } from '../cards.js';
import { h, add, toLocalInput, openSheet, confirmSheet, toast, copyText, fill } from '../util.js';
import { lightbox } from '../viewer.js';
import { newEntry, sortedCards } from '../model.js';
import { physicalPrompt, appDrawPrompt, parseReply, MARKER } from '../reply.js';
import { renderMarkdown, tidySections } from '../markdown.js';
import { processPhoto } from '../photo.js';
import { pickTarot, pickOther } from '../picker.js';
import { getPending, clearPending } from '../draft.js';
import { saveDeck } from '../shuffle.js';
import { allEntries } from '../db.js';
import { go, back } from '../nav.js';

export async function render(root, params, path) {
  let entry, photos = [], originalPhotos = null, mode, isNew = true, pending = null;
  const [arg] = params;

  if (path.startsWith('/edit/')) {
    const found = await getEntry(arg);
    if (!found) { root.append(h('div', { class: 'empty' }, '找不到這則紀錄。')); return; }
    entry = structuredClone(found);
    photos = await getPhotos(found);
    originalPhotos = [...photos];
    isNew = false;
    mode = !entry.reading ? 'diary' : entry.reading.source === 'app' ? 'appEdit' : 'physical';
  } else if (arg === 'app') {
    pending = getPending();
    if (!pending) {
      root.append(h('div', { class: 'navbar' }, h('button', { class: 'nb', onclick: () => go('/', { replace: true }) }, '‹ 日記'), h('div', { class: 'title' }, '存進日記'), h('span', { class: 'nb' })),
        h('div', { class: 'empty' }, '這次抽牌的結果已經不在了（可能已經存檔或放棄）。'));
      return;
    }
    entry = pending.entry;
    mode = 'app';
  } else if (arg === 'diary') {
    entry = newEntry({ withReading: false });
    mode = 'diary';
  } else {
    entry = newEntry({ source: 'physical' });
    mode = 'physical';
  }
  const r = entry.reading;
  const cardsLocked = mode === 'app' || mode === 'appEdit';
  let dateTouched = !isNew;
  let lastParse = null;
  let dirty = false;
  const markDirty = () => { dirty = true; };

  const titleText = mode === 'diary' ? (isNew ? '寫日記' : '編輯日記') : mode === 'app' ? '存進日記' : isNew ? '記錄一次占卜' : '編輯紀錄';
  const nav = h('div', { class: 'navbar' },
    h('button', { class: 'nb', onclick: cancel }, mode === 'app' ? '放棄' : '取消'),
    h('div', { class: 'title' }, titleText),
    h('button', { class: 'nb right', onclick: save }, '存檔'));
  const page = h('div', { class: 'stack', style: { gap: '14px', paddingTop: '6px' } });
  root.append(nav, page);

  // ---------- 日記（沒有占卜） ----------
  if (mode === 'diary') {
    const title = h('input', { class: 'input', placeholder: '標題（可留空）', value: entry.title, oninput: (e) => { entry.title = e.target.value; markDirty(); } });
    const content = h('textarea', { class: 'input', style: { minHeight: '260px' }, placeholder: '今天想記下什麼？', oninput: (e) => { entry.content = e.target.value; markDirty(); } });
    content.value = entry.content;
    const when = h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(new Date(entry.createdAt)), onchange: (e) => { if (e.target.value) { entry.createdAt = new Date(e.target.value).toISOString(); markDirty(); } } });
    page.append(field('標題', title), field('內容', content), field('時間', when), tagsField(), saveButton());
    return;
  }

  // ---------- 占卜 ----------
  const steps = h('div', { class: 'stack' });
  const parseStatus = h('div');
  const photoBox = h('div');
  const cardsBox = h('div');
  const analysisBox = h('div');
  steps.append(
    stepCard(1, '問 AI', mode === 'physical'
      ? '複製提示詞，跟照片一起貼給你用的 AI（Claude、ChatGPT、Gemini 都可以），提示詞裡已經帶好回覆格式。如果你的 AI 專案已經加了回覆格式，直接丟照片和問題也可以。'
      : '複製提示詞貼給你用的 AI（Claude、ChatGPT、Gemini 都可以），裡面已經帶好問題、抽到的牌和回覆格式。',
    h('button', { class: 'btn small', onclick: async () => {
      const text = mode === 'physical' ? physicalPrompt(r.question) : appDrawPrompt(r.question, r.cards);
      toast((await copyText(text)) ? '已複製提示詞' : '複製失敗，請手動選取');
    } }, '複製提示詞')),
    stepCard(2, '貼上 AI 的回覆', '在 AI 的回覆下面按「複製」，回到這裡貼上，會自動整理成下面的欄位。',
      h('div', { class: 'row' },
        h('button', { class: 'btn small primary', onclick: pasteFromClipboard }, '從剪貼簿貼上'),
        h('button', { class: 'btn small', onclick: () => openReplySheet() }, '手動貼上')),
      parseStatus));

  drawPhotos();
  pageRebuild(page);

  // ---------- 各區塊 ----------
  function questionField() {
    return field('問題', textArea(r.question, '想問的問題', (v) => { r.question = v; }, 60));
  }
  function dateField() {
    const input = h('input', { class: 'input', type: 'datetime-local', value: toLocalInput(new Date(r.readingDate)) });
    input.addEventListener('change', () => {
      if (!input.value) return;
      r.readingDate = new Date(input.value).toISOString();
      dateTouched = true;
      markDirty();
    });
    dateField.input = input;
    return field('占卜時間', input);
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) { applyReply(text); return; }
    } catch { /* 沒有權限就改成手動貼上 */ }
    openReplySheet();
  }

  function openReplySheet() {
    openSheet((close) => {
      const ta = h('textarea', { class: 'input', style: { minHeight: '50vh' }, placeholder: '長按這裡 → 貼上' });
      setTimeout(() => ta.focus(), 250);
      return h('div', { class: 'stack' }, h('h3', { class: 'serif' }, '貼上 AI 的回覆'), ta,
        h('button', { class: 'btn primary block', onclick: () => { if (ta.value.trim()) { applyReply(ta.value); close(); } } }, '整理'),
        h('button', { class: 'btn block', onclick: close }, '取消'));
    }, { full: true });
  }

  async function applyReply(text) {
    const p = parseReply(text);
    lastParse = p;
    r.analysis = p.analysis;
    r.analysisSource = p.analysis ? 'AI' : '';
    if (p.hasDataBlock) {
      if (p.question && !r.question.trim()) r.question = p.question;
      if (p.title) entry.title = p.title;
      if (p.summary) entry.summary = p.summary;
      if (p.tags.length) entry.tags = [...new Set([...entry.tags, ...p.tags])];
      if (cardsLocked) {
        // app 抽的牌不能換，但回覆裡寫的位置標籤（過去、現在…）可以補上
        const mains = r.cards.filter((c) => c.role === 'main').sort((a, b) => a.positionIndex - b.positionIndex);
        p.cards.forEach(({ card: c, label }, i) => {
          const m = mains[i];
          if (m && label && !m.positionName && m.cardID === c.cardID) m.positionName = label;
        });
      }
      if (!cardsLocked && (p.cards.length || p.bottom || p.others.length)) {
        const hasCards = r.cards.length > 0;
        const replace = !hasCards || await confirmSheet({ title: '用回覆裡的牌取代目前的牌？', message: '回覆裡列的牌跟目前選的牌會換成同一組。', ok: '取代', cancel: '保留目前的牌' });
        if (replace) {
          const cards = [];
          p.cards.forEach(({ card: c, label }, i) => cards.push({ ...c, role: 'main', positionIndex: i + 1, positionName: label, positionMeaning: '' }));
          if (p.bottom) cards.push({ ...p.bottom, role: 'bottom', positionIndex: 0, positionName: '', positionMeaning: '' });
          p.others.forEach((c, i) => cards.push({ ...c, role: 'other', positionIndex: i + 1, positionName: '', positionMeaning: '' }));
          r.cards = cards;
          syncSpread();
        }
      }
    }
    markDirty();
    // 重畫整個表單，讓自動帶入的欄位顯示出來
    rerenderFields();
    fill(parseStatus, 
      h('div', { class: 'ok', style: { marginTop: '8px' } }, `已讀取 ${text.trim().length} 字`),
      !p.hasDataBlock ? h('div', { class: 'warn', style: { marginTop: '6px' } }, `回覆裡沒有找到${MARKER}區塊。整段已存成解析，問題、牌和標籤請在下面手動補。`) : null,
      p.unrecognized.length ? h('div', { class: 'warn', style: { marginTop: '6px' } }, `有認不出來的牌名：${p.unrecognized.join('、')}。已先存成文字卡，可以在「牌」修改。`) : null);
    toast('已整理');
  }

  function rerenderFields() {
    // 簡單做法：把整個表單重建（保留捲動位置）
    const y = window.scrollY;
    const fresh = page.cloneNode(false);
    page.replaceWith(fresh);
    fill(root, nav, fresh);
    pageRebuild(fresh);
    window.scrollTo(0, y);
  }

  function pageRebuild(container) {
    add(container, steps, mode === 'physical' ? photoBox : null, h('div', { class: 'section-title', style: { margin: '10px 4px 0' } }, '紀錄內容'),
      questionField(), dateField(), field('牌', cardsBox), field('解析', analysisBox),
      field('一句話的重點', textInput(entry.summary, '可留空', (v) => { entry.summary = v; })),
      field('標題', textInput(entry.title, '可留空，例如：換工作的時機', (v) => { entry.title = v; })),
      tagsField(),
      field('我的補充', textArea(entry.content, '想到什麼就寫下來（可留空，之後也能補）', (v) => { entry.content = v; })),
      saveButton());
    drawCards();
    drawAnalysis();
  }

  function drawPhotos() {
    const urls = photos.map((b) => URL.createObjectURL(b));
    const input = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hidden' });
    input.addEventListener('change', async () => {
      const files = [...input.files];
      if (!files.length) return;
      toast('處理照片中…', 4000);
      const hadNone = photos.length === 0;
      for (const f of files) {
        try {
          const { blob, takenAt } = await processPhoto(f);
          photos.push(blob);
          if (hadNone && f === files[0] && takenAt && !dateTouched && !isNaN(takenAt)) {
            r.readingDate = takenAt.toISOString();
            if (dateField.input) dateField.input.value = toLocalInput(takenAt);
          }
        } catch (err) {
          toast('有一張照片讀不到：' + (err?.message || ''));
        }
      }
      markDirty();
      drawPhotos();
      toast('照片已加入');
    });
    fill(photoBox, 
      stepCard(3, '照片', '可以選多張，例如牌的照片加上 AI 對話的截圖。占卜時間會用第一張照片的拍攝時間。',
        h('div', { class: 'photo-strip' },
          ...urls.map((u, i) => h('div', { class: 'ph' }, h('img', { src: u, alt: '照片', onclick: () => lightbox(u) }),
            h('button', { 'aria-label': '移除照片', onclick: () => { photos.splice(i, 1); markDirty(); drawPhotos(); } }, '✕'))),
          h('button', { class: 'add', 'aria-label': '加照片', onclick: () => input.click() }, '＋')),
        input));
  }

  function usedIDs() {
    return new Set(r.cards.filter((c) => c.deckID !== OTHER && c.cardID).map((c) => c.cardID));
  }

  function syncSpread() {
    const main = r.cards.filter((c) => c.role === 'main').sort((a, b) => a.positionIndex - b.positionIndex);
    main.forEach((c, i) => { c.positionIndex = i + 1; });
    const sp = spreadById(r.spreadID);
    const keepSpread = sp && !r.spreadID.startsWith(FREE_PREFIX) && sp.positions.length === main.length;
    if (!keepSpread) { r.spreadID = FREE_PREFIX + main.length; r.spreadName = ''; }
  }

  function drawCards() {
    const list = sortedCards(entry);
    const rows = list.map((c) => {
      const roleName = c.role === 'bottom' ? '底牌' : c.role === 'jumper' ? '跳牌' : c.role === 'other' ? (c.deckName || '其他牌卡') : `第 ${c.positionIndex} 張`;
      const label = h('input', { value: c.positionName, placeholder: c.role === 'main' ? '位置標籤（例如：過去、12 月）' : '標籤（可留空）', disabled: cardsLocked && c.role !== 'other' ? true : null,
        oninput: (e) => { c.positionName = e.target.value; markDirty(); } });
      return h('div', { class: 'edit-card' },
        hasCardImage(c) ? h('button', { class: 'zoom-btn', 'aria-label': `放大${cardName(c)}`, onclick: () => zoomCard(c) }, cardThumb(c)) : cardThumb(c),
        h('div', { class: 'info' },
          h('div', { class: 'n' }, cardName(c), h('span', { class: 'muted small' }, `　${roleName}`)),
          c.deckID === OTHER && c.subtitle ? h('div', { class: 'muted small' }, c.subtitle) : null,
          label),
        cardsLocked || c.role === 'bottom' ? (c.isReversed ? h('span', { class: 'rvbtn on' }, '逆位') : null) : h('button', {
          class: 'rvbtn' + (c.isReversed ? ' on' : ''), 'aria-pressed': String(c.isReversed),
          onclick: () => { c.isReversed = !c.isReversed; markDirty(); drawCards(); },
        }, '逆位'),
        cardsLocked ? null : h('button', { class: 'x', 'aria-label': '移除這張牌', onclick: () => { r.cards.splice(r.cards.indexOf(c), 1); syncSpread(); markDirty(); drawCards(); } }, '✕'));
    });
    const hasBottom = r.cards.some((c) => c.role === 'bottom');
    const addRow = cardsLocked ? null : h('div', { class: 'row', style: { flexWrap: 'wrap', marginTop: '4px' } },
      h('button', { class: 'btn small', onclick: async () => {
        const id = await pickTarot({ title: '加一張牌', exclude: usedIDs() });
        if (!id) return;
        const n = r.cards.filter((c) => c.role === 'main').length;
        r.cards.push(rwsCard(id, 'main', n + 1));
        syncSpread(); markDirty(); drawCards();
      } }, '＋ 牌'),
      hasBottom ? null : h('button', { class: 'btn small', onclick: async () => {
        const id = await pickTarot({ title: '底牌', exclude: usedIDs() });
        if (!id) return;
        r.cards.push(rwsCard(id, 'bottom', 0));
        markDirty(); drawCards();
      } }, '＋ 底牌'),
      h('button', { class: 'btn small', onclick: async () => {
        const id = await pickTarot({ title: '跳牌', exclude: usedIDs() });
        if (!id) return;
        r.cards.push(rwsCard(id, 'jumper', r.cards.filter((c) => c.role === 'jumper').length + 1));
        markDirty(); drawCards();
      } }, '＋ 跳牌'),
      h('button', { class: 'btn small', onclick: async () => {
        const o = await pickOther();
        if (!o) return;
        r.cards.push({ positionIndex: r.cards.filter((c) => c.role === 'other').length + 1, positionName: '', positionMeaning: '', role: 'other', deckID: OTHER, deckName: o.deckName, cardID: '', customName: o.customName, subtitle: o.subtitle, isReversed: false });
        markDirty(); drawCards();
      } }, '＋ 其他牌卡'));
    fill(cardsBox, h('div', { class: 'edit-cards' },
      rows.length ? rows : h('div', { class: 'muted small' }, '還沒有牌。貼上回覆會自動帶入，也可以自己選。'),
      addRow,
      cardsLocked ? h('div', { class: 'muted small' }, 'app 抽到的牌已經鎖定，不能修改。') : null));
  }

  function drawAnalysis() {
    const a = r.analysis || '';
    if (!a.trim()) {
      fill(analysisBox, h('div', { class: 'muted small' }, '貼上回覆後會出現在這裡。'),
        h('button', { class: 'btn small', style: { marginTop: '6px' }, onclick: editAnalysis }, '自己寫'));
      return;
    }
    fill(analysisBox, h('div', { class: 'panel' },
      h('div', { class: 'md', style: { maxHeight: '160px', overflow: 'hidden', maskImage: 'linear-gradient(#000 70%, transparent)', WebkitMaskImage: 'linear-gradient(#000 70%, transparent)' }, html: renderMarkdown(tidySections(a)) }),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('span', { class: 'muted small' }, `${a.length} 字`), h('span', { class: 'spacer' }),
        h('button', { class: 'btn small ghost', onclick: () => openSheet(h('div', {}, h('h3', { class: 'serif' }, '解析全文'), h('div', { class: 'md', html: renderMarkdown(tidySections(a)) })), { full: true }) }, '看全文'),
        h('button', { class: 'btn small', onclick: editAnalysis }, '修改'))));
  }

  function editAnalysis() {
    openSheet((close) => {
      const ta = h('textarea', { class: 'input', style: { minHeight: '60vh', fontSize: '15px' } });
      ta.value = r.analysis || '';
      return h('div', { class: 'stack' }, h('h3', { class: 'serif' }, '解析'), ta,
        h('button', { class: 'btn primary block', onclick: () => {
          r.analysis = ta.value;
          if (!r.analysis.trim()) r.analysisSource = '';
          markDirty(); drawAnalysis(); close();
        } }, '完成'),
        h('button', { class: 'btn block', onclick: close }, '取消'));
    }, { full: true });
  }

  // ---------- 共用 ----------
  function tagsField() {
    const box = h('div');
    const drawTags = async () => {
      const used = new Set(TAG_PRESETS);
      for (const e of await allEntries()) for (const t of e.tags || []) used.add(t);
      for (const t of entry.tags) used.add(t);
      const add = h('button', { class: 'chip', onclick: () => {
        const name = (prompt('新標籤') || '').trim();
        if (name && !entry.tags.includes(name)) { entry.tags.push(name); markDirty(); drawTags(); }
      } }, '＋ 新標籤');
      fill(box, h('div', { class: 'chips' }, ...[...used].map((t) => h('button', {
        class: 'chip' + (entry.tags.includes(t) ? ' on' : ''),
        onclick: () => { entry.tags = entry.tags.includes(t) ? entry.tags.filter((x) => x !== t) : [...entry.tags, t]; markDirty(); drawTags(); },
      }, t)), add));
    };
    drawTags();
    return field('標籤', box);
  }

  function saveButton() {
    return h('button', { class: 'btn primary block', style: { marginTop: '10px' }, onclick: save }, '存進日記');
  }

  function hasContent() {
    if (!r) return !!(entry.title.trim() || entry.content.trim());
    return !!(r.question.trim() || r.cards.length || r.analysis.trim() || photos.length || entry.content.trim());
  }

  async function save() {
    if (!hasContent()) { toast(mode === 'diary' ? '寫點內容再存檔' : '還沒有任何內容可以存'); return; }
    const now = new Date().toISOString();
    entry.updatedAt = now;
    if (r) {
      r.question = r.question.trim();
      if (!r.analysis.trim()) { r.analysis = ''; r.analysisSource = ''; }
      if (isNew) entry.createdAt = now;
      r.createdAt = r.createdAt || now;
    }
    entry.title = entry.title.trim();
    entry.summary = entry.summary.trim();
    try {
      // 照片沒有動過就不重寫，只有新增或移除時才存
      const photosSame = originalPhotos && originalPhotos.length === photos.length && photos.every((p, i) => p === originalPhotos[i])
        && originalPhotos.length === (entry.reading?.photoCount || 0);
      await saveEntry(entry, r && !photosSame ? photos : undefined);
    } catch (err) {
      toast('存檔失敗：' + (err?.message || err), 4000);
      return;
    }
    if (mode === 'app' && pending?.finalDeck) {
      await saveDeck(pending.finalDeck);
      clearPending();
    }
    dirty = false;
    toast('已存進日記');
    if (isNew) go(`/entry/${entry.id}`, { replace: true });
    else back(`/entry/${entry.id}`);
  }

  async function cancel() {
    if (mode === 'app') {
      const ok = await confirmSheet({ title: '放棄這次抽牌？', message: '抽到的牌和已經貼上的回覆都不會存檔，牌組也會維持抽牌前的狀態。', ok: '放棄這次抽牌', danger: true });
      if (!ok) return;
      clearPending();
      go('/', { replace: true });
      return;
    }
    if (dirty && !(await confirmSheet({ title: '不存檔就離開？', message: '剛剛輸入的內容會不見。', ok: '不存檔離開', danger: true, cancel: '繼續編輯' }))) return;
    back(isNew ? '/' : `/entry/${entry.id}`);
  }

  function rwsCard(id, role, positionIndex) {
    return { positionIndex, positionName: '', positionMeaning: '', role, deckID: RWS, deckName: '', cardID: id, customName: '', subtitle: '', isReversed: false };
  }

  function textInput(value, placeholder, set) {
    return h('input', { class: 'input', value: value || '', placeholder, oninput: (e) => { set(e.target.value); markDirty(); } });
  }
  function textArea(value, placeholder, set, minH) {
    const ta = h('textarea', { class: 'input', placeholder, style: minH ? { minHeight: minH + 'px' } : null, oninput: (e) => { set(e.target.value); markDirty(); } });
    ta.value = value || '';
    return ta;
  }
}

function field(label, el) {
  return h('div', { class: 'field' }, h('label', {}, label), el);
}

function stepCard(n, title, desc, ...children) {
  return h('div', { class: 'panel stack', style: { gap: '8px' } },
    h('div', { class: 'row' }, h('span', { class: 'badge', style: { background: 'var(--primary-tint)', color: 'var(--primary)' } }, String(n)), h('span', { class: 'serif', style: { fontSize: '17px' } }, title)),
    h('div', { class: 'muted small' }, desc), ...children);
}
