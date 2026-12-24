// 設定：備份（匯出／匯入）、AI 專案的回覆格式、抽牌、關於
import { allEntries, kvGet, kvSet } from '../db.js';
import { makeBackupFile, shareOrDownload, importBackup } from '../backup.js';
import { PROJECT_INSTRUCTIONS } from '../reply.js';
import { resetDeck } from '../shuffle.js';
import { allDecks, currentDeck, useDeck, createCustomDeck, customDecks, BASE_DECK } from '../decks.js';
import { go } from '../nav.js';
import { h, fmtDateTime, toast, copyText, openSheet, confirmSheet } from '../util.js';

export async function render(root) {
  const count = (await allEntries()).length;
  const lastBackup = await kvGet('lastBackupAt');
  const persisted = await navigator.storage?.persisted?.().catch(() => null);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;

  const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'hidden' });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files[0];
    fileInput.value = '';
    if (!f) return;
    const status = h('p', { class: 'center muted' }, '讀取檔案中…');
    const close = openSheet(h('div', {}, h('h3', { class: 'serif' }, '匯入日記'), status));
    try {
      const text = await f.text();
      status.textContent = '整理紀錄中…';
      const res = await importBackup(text, (i, n) => { if (i % 20 === 0) status.textContent = `整理紀錄中…（${i}/${n}）`; });
      close();
      const parts = [`新增 ${res.imported} 則`];
      if (res.photosAdded) parts.push(`補上 ${res.photosAdded} 則的照片`);
      if (res.decks) parts.push(`加入 ${res.decks} 套自訂牌組`);
      if (res.skipped) parts.push(`${res.skipped} 則已經存在，略過`);
      await confirmSheet({ title: '匯入完成', message: parts.join('，') + '。', ok: '好', cancel: '關閉' });
      location.reload();
    } catch (err) {
      close();
      await confirmSheet({ title: '沒有匯入', message: err?.message || String(err), ok: '好', cancel: '關閉' });
    }
  });

  async function doExport() {
    toast('準備備份檔中…', 5000);
    try {
      let withDecks = false;
      if (customDecks().length) {
        withDecks = await confirmSheet({ title: '要一起帶自訂牌組的圖片嗎？', message: '帶上圖片的話，換手機時牌組也能一起搬過去，但備份檔會大很多。', ok: '一起帶', cancel: '只帶日記' });
        toast('準備備份檔中…', 5000);
      }
      const { file, count: n } = await makeBackupFile({ withDecks });
      const how = await shareOrDownload(file);
      if (how !== 'cancelled') {
        await kvSet('lastBackupAt', new Date().toISOString());
        toast(how === 'shared' ? `已匯出 ${n} 則` : `已下載 ${n} 則的備份檔`);
      }
    } catch (err) {
      toast('匯出失敗：' + (err?.message || err), 4000);
    }
  }

  function newDeck() {
    const input = h('input', { class: 'input', placeholder: '例如：我的貓咪塔羅', maxlength: '30' });
    openSheet((close) => h('div', { class: 'stack' },
      h('h3', { class: 'serif' }, '新增自訂牌組'),
      input,
      h('button', { class: 'btn primary block', onclick: async () => {
        const d = await createCustomDeck(input.value);
        close();
        go(`/deck/${d.id}`);
      } }, '建立'),
      h('button', { class: 'btn block', onclick: close }, '取消')));
    setTimeout(() => input.focus(), 50);
  }

  async function shareApp() {
    // 網址用目前這個網頁的位置，不帶 #/settings 和 ?r= 這類參數
    const url = location.origin + location.pathname;
    const text = '塔羅日記：把每次占卜寫成日記，用月曆一眼看到哪天抽了什麼牌，也能翻回去看當時問了什麼、後來怎麼樣。實體牌的結果也能記進來，資料只存在自己手機。\n（Safari 打開 → 分享 →「加入主畫面」）';
    if (navigator.share) {
      try { await navigator.share({ title: '塔羅日記', text, url }); } catch (err) { if (err?.name !== 'AbortError') toast('分享失敗：' + (err?.message || err)); }
      return;
    }
    toast((await copyText(`${text}\n${url}`)) ? '已複製網址，可以貼給朋友' : '複製失敗：' + url, 3000);
  }

  root.append(
    h('div', { class: 'topbar' }, h('h1', {}, '設定')),

    h('div', { class: 'list', style: { marginTop: '8px' } },
      h('button', { class: 'item', onclick: () => go('/guide') }, '使用說明', h('span', { class: 'chev' }, '›'))),

    h('div', { class: 'section-title' }, '備份'),
    h('div', { class: 'list' },
      h('button', { class: 'item', onclick: doExport }, '匯出全部日記（JSON）', h('span', { class: 'chev' }, '›')),
      h('button', { class: 'item', onclick: () => fileInput.click() }, '匯入日記（JSON）', h('span', { class: 'chev' }, '›'))),
    fileInput,
    h('p', { class: 'muted small', style: { margin: '8px 4px' } },
      `共 ${count} 則紀錄。${lastBackup ? `上次匯出：${fmtDateTime(new Date(lastBackup))}。` : '還沒有匯出過。'}`,
      h('br'), '日記只存在這支手機的這個網頁裡，不會上傳到任何地方。建議定期匯出，存到 iCloud Drive。匯入時已經存在的紀錄會略過，不會重複；如果原本沒有照片、備份檔裡有，會把照片補上。'),

    h('div', { class: 'section-title' }, 'AI'),
    h('div', { class: 'list' },
      h('button', { class: 'item', onclick: showFormat }, 'AI 專案的回覆格式', h('span', { class: 'chev' }, '›'))),

    h('div', { class: 'section-title' }, '八字流月'),
    h('div', { class: 'list' },
      h('button', { class: 'item', onclick: () => go('/fortune') }, '生日與流月參考分數', h('span', { class: 'chev' }, '›'))),
    h('p', { class: 'muted small', style: { margin: '8px 4px' } }, '月曆上會顯示每個月的流月干支；設定生日後多一個參考等級。生日只存在這支手機。'),

    h('div', { class: 'section-title' }, '牌組'),
    h('div', { class: 'list' },
      ...allDecks().map((d) => h('button', { class: 'item deck-row', onclick: async () => {
        if (!d.builtin) { go(`/deck/${d.id}`); return; }
        await useDeck(d.id);
        toast(`已換成「${d.name}」`);
        root.replaceChildren();
        await render(root);
      } },
        h('div', { class: 'tcard' }, h('img', { src: d.builtin && (d.cards === 'all' || (d.cards || []).includes('back')) ? `${d.path}back.${d.ext || 'webp'}` : 'img/cards/back.webp', alt: '' })),
        h('span', { class: 'name' }, d.name, h('br'), h('span', { class: 'muted small' }, d.builtin ? (d.note || '內建') : `自訂・${(d.cardIds || []).filter((k) => k !== 'back').length} / 78 張・只在這支手機`)),
        currentDeck().id === d.id ? h('span', { class: 'check' }, '✓') : null,
        d.builtin ? null : h('span', { class: 'chev' }, '›'))),
      h('button', { class: 'item', onclick: newDeck }, '＋ 新增自訂牌組', h('span', { class: 'chev' }, '›'))),
    h('p', { class: 'muted small', style: { margin: '8px 4px' } }, '抽牌、日記和牌庫都會用打勾的那套牌組顯示。自訂牌組用你自己的照片，沒放的牌用偉特牌補。'),

    h('div', { class: 'section-title' }, '分享'),
    h('div', { class: 'list' },
      h('button', { class: 'item', onclick: shareApp }, '分享給朋友', h('span', { class: 'chev' }, '›'))),
    h('p', { class: 'muted small', style: { margin: '8px 4px' } }, '只會分享這個網頁的網址，不會帶到你的任何日記。朋友打開後加到主畫面，日記也只存在他們自己的手機裡。'),

    h('div', { class: 'section-title' }, '抽牌'),
    h('div', { class: 'list' },
      h('button', { class: 'item', onclick: async () => {
        const ok = await confirmSheet({ title: '換一副新牌？', message: 'app 抽牌用的牌組會回到新牌順序、全部正位。日記不會受影響。', ok: '換新牌' });
        if (ok) { await resetDeck(); toast('已換成新牌'); }
      } }, '換一副新牌（重設牌組順序）', h('span', { class: 'chev' }, '›'))),
    h('p', { class: 'muted small', style: { margin: '8px 4px' } }, 'app 抽牌的牌組會記住上一次收牌後的順序，跟實體牌一樣。'),

    h('div', { class: 'section-title' }, '這支手機'),
    h('div', { class: 'panel small', style: { lineHeight: 1.8 } },
      h('div', {}, standalone ? '✓ 已經從主畫面開啟' : '還沒加到主畫面：在 Safari 按分享鈕 →「加入主畫面」，之後從主畫面的圖示開，資料比較不會被清掉。'),
      h('div', {}, persisted ? '✓ 瀏覽器已同意長期保存資料' : '瀏覽器還沒同意長期保存資料（從主畫面開啟後通常就會同意）'),
      h('div', {}, navigator.onLine ? '目前有網路' : '目前離線，一樣可以使用')),

    h('div', { class: 'section-title' }, '關於'),
    h('div', { class: 'panel small muted', style: { lineHeight: 1.8 } },
      h('div', {}, '牌面：1909 年 Pamela Colman Smith 原版掃描（Wikimedia Commons，公有領域）。'),
      h('div', {}, '貓咪塔羅牌面：由 AI（Google Gemini）生成。'),
      h('div', {}, '標題字體：霞鶩文楷 TC（SIL Open Font License 1.1）。'),
      h('div', {}, '3D：three.js（MIT License）。'),
      h('div', {}, '八字曆法：lunar-javascript（6tail，MIT License）。'),
      h('div', {}, '網頁版 1.0')));

  function showFormat() {
    openSheet((close) => h('div', { class: 'stack' },
      h('h3', { class: 'serif' }, 'AI 專案的回覆格式'),
      h('p', { class: 'muted small', style: { margin: 0 } }, '如果你在 AI 的專案裡解牌（Claude 的專案、ChatGPT 的專案、Gemini 的 Gem 都可以），把這段加進專案指示（加在原本的指示後面，不用改掉原本的內容），之後直接丟照片和問題就會照格式回。沒有專案也沒關係：記錄頁「複製提示詞」貼過去的提示詞已經帶著同樣的格式。'),
      h('pre', { class: 'panel', style: { whiteSpace: 'pre-wrap', fontSize: '13px', margin: 0, fontFamily: 'var(--sans)' } }, PROJECT_INSTRUCTIONS),
      h('button', { class: 'btn primary block', onclick: async () => { toast((await copyText(PROJECT_INSTRUCTIONS)) ? '已複製' : '複製失敗'); } }, '複製'),
      h('button', { class: 'btn block', onclick: close }, '關閉')), { full: true });
  }
}
