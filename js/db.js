// 資料只存在這台手機的瀏覽器（IndexedDB），不會傳到任何伺服器。
// 紀錄的欄位跟原生版匯出格式第 2 版一樣，只是照片另外存成 Blob。
const DB_NAME = 'tarot-diary';
const DB_VERSION = 2; // 2：加上自訂牌組（decks、deckImages）
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('decks')) db.createObjectStore('decks', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('deckImages')) db.createObjectStore('deckImages');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('交易中止'));
  });
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** 記憶體裡的紀錄，啟動時整批讀進來（幾百筆文字很小） */
let cache = null;
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn());

export async function allEntries() {
  if (!cache) {
    const db = await open();
    cache = await reqP(db.transaction('entries').objectStore('entries').getAll());
  }
  // 新的在前：占卜日期優先，沒有占卜就用建立時間
  const t = (e) => new Date(e.reading?.readingDate || e.createdAt).getTime();
  cache.sort((a, b) => t(b) - t(a));
  return cache;
}

export async function getEntry(id) {
  return (await allEntries()).find((e) => e.id === id);
}

/** 存一筆紀錄。photos 是 Blob 陣列時會一起取代這筆的照片；undefined 表示照片不動 */
export async function saveEntry(entry, photos) {
  // iPhone 的 Safari 把從資料庫讀出來的照片原封不動寫回去時，可能會把照片弄壞。
  // 所以先把每張照片的內容讀成新的一份再寫。讀不到的照片就保留資料庫裡原本的那張。
  if (photos !== undefined && entry.reading) photos = await Promise.all(photos.map(freshCopy));
  const db = await open();
  const tx = db.transaction(['entries', 'photos'], 'readwrite');
  if (photos !== undefined && entry.reading) {
    const store = tx.objectStore('photos');
    const old = entry.reading.photoCount || 0;
    for (let i = 0; i < Math.max(old, photos.length); i++) {
      if (i < photos.length) { if (photos[i]) store.put(photos[i], `${entry.id}/${i}`); }
      else store.delete(`${entry.id}/${i}`);
    }
    entry.reading.photoCount = photos.length;
  }
  tx.objectStore('entries').put(entry);
  await done(tx);
  const list = await allEntries();
  const i = list.findIndex((e) => e.id === entry.id);
  if (i >= 0) list[i] = entry; else list.push(entry);
  emit();
}

/** 一次存很多筆（匯入用）。items: [{ entry, photos }] */
export async function saveMany(items) {
  const db = await open();
  const tx = db.transaction(['entries', 'photos'], 'readwrite');
  const es = tx.objectStore('entries');
  const ps = tx.objectStore('photos');
  for (const { entry, photos } of items) {
    if (photos && entry.reading) {
      photos.forEach((b, i) => ps.put(b, `${entry.id}/${i}`));
      entry.reading.photoCount = photos.length;
    }
    es.put(entry);
  }
  await done(tx);
  cache = null;
  await allEntries();
  emit();
}

/** 底牌一律正位：把已存的紀錄裡逆位的底牌轉正。每次打開都檢查，沒有要改的就不寫入。 */
export async function uprightBottomCards() {
  const fixed = (await allEntries()).filter((e) => (e.reading?.cards || []).some((c) => c.role === 'bottom' && c.isReversed));
  if (!fixed.length) return 0;
  for (const e of fixed) e.reading.cards.forEach((c) => { if (c.role === 'bottom') c.isReversed = false; });
  await saveMany(fixed.map((entry) => ({ entry, photos: null })));
  return fixed.length;
}

export async function deleteEntry(entry) {
  const db = await open();
  const tx = db.transaction(['entries', 'photos'], 'readwrite');
  tx.objectStore('entries').delete(entry.id);
  for (let i = 0; i < (entry.reading?.photoCount || 0); i++) tx.objectStore('photos').delete(`${entry.id}/${i}`);
  await done(tx);
  cache = (await allEntries()).filter((e) => e.id !== entry.id);
  emit();
}

async function freshCopy(blob) {
  try {
    const buf = await blob.arrayBuffer();
    return buf.byteLength ? new Blob([buf], { type: blob.type || 'image/jpeg' }) : null;
  } catch {
    return null;
  }
}

/** 這筆紀錄的照片是不是都讀得到（壞掉的照片匯入時可以補回來） */
export async function photosReadable(entry) {
  const n = entry.reading?.photoCount || 0;
  if (!n) return false;
  const db = await open();
  const store = db.transaction('photos').objectStore('photos');
  const all = await Promise.all([...Array(n)].map((_, i) => reqP(store.get(`${entry.id}/${i}`))));
  for (const b of all) {
    if (!b) return false;
    try { if (!(await b.arrayBuffer()).byteLength) return false; } catch { return false; }
  }
  return true;
}

export async function getPhotos(entry) {
  const n = entry.reading?.photoCount || 0;
  if (!n) return [];
  const db = await open();
  const store = db.transaction('photos').objectStore('photos');
  const all = await Promise.all([...Array(n)].map((_, i) => reqP(store.get(`${entry.id}/${i}`))));
  return all.filter(Boolean);
}

export async function kvGet(key) {
  const db = await open();
  return reqP(db.transaction('kv').objectStore('kv').get(key));
}

export async function kvSet(key, value) {
  const db = await open();
  const tx = db.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(value, key);
  await done(tx);
}

/** 請瀏覽器不要在空間不足時清掉這個網站的資料 */
export async function requestPersist() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* 不支援就算了 */ }
}

// ---- 自訂牌組：牌組資料存在 decks，圖片存在 deckImages（鍵是「牌組ID/牌ID」，牌背的牌ID是 back） ----
export async function listCustomDecks() {
  const db = await open();
  const all = await reqP(db.transaction('decks').objectStore('decks').getAll());
  return all.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}

export async function saveCustomDeck(deck) {
  const db = await open();
  const tx = db.transaction('decks', 'readwrite');
  tx.objectStore('decks').put(deck);
  await done(tx);
}

/** images：{ 牌ID: Blob 或 null }，null 表示刪掉那張 */
export async function putDeckImages(deckId, images) {
  const fresh = {};
  for (const [k, b] of Object.entries(images)) fresh[k] = b ? await freshCopy(b) : null;
  const db = await open();
  const tx = db.transaction('deckImages', 'readwrite');
  const store = tx.objectStore('deckImages');
  for (const [k, b] of Object.entries(fresh)) {
    if (b) store.put(b, `${deckId}/${k}`); else store.delete(`${deckId}/${k}`);
  }
  await done(tx);
}

/** 回傳 Map(牌ID → Blob) */
export async function getDeckImages(deckId) {
  const db = await open();
  const store = db.transaction('deckImages').objectStore('deckImages');
  const range = IDBKeyRange.bound(`${deckId}/`, `${deckId}/\uffff`);
  const [keys, values] = await Promise.all([reqP(store.getAllKeys(range)), reqP(store.getAll(range))]);
  return new Map(keys.map((k, i) => [k.slice(deckId.length + 1), values[i]]));
}

export async function deleteCustomDeck(deckId) {
  const db = await open();
  const tx = db.transaction(['decks', 'deckImages'], 'readwrite');
  tx.objectStore('decks').delete(deckId);
  tx.objectStore('deckImages').delete(IDBKeyRange.bound(`${deckId}/`, `${deckId}/\uffff`));
  await done(tx);
}
