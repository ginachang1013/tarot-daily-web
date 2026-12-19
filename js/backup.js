// 備份檔：跟原生版「匯出格式第 2 版」一樣，原生版和網頁版的備份檔可以互相讀。
import { allEntries, getPhotos, photosReadable, saveMany, listCustomDecks, getDeckImages } from './db.js';
import { restoreCustomDeck } from './decks.js';
import { isoSeconds } from './util.js';

export const FORMAT_VERSION = 2;
export const APP_VERSION = 'web-1.0';

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

function base64ToBlob(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const type = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : bytes[0] === 0x52 && bytes[1] === 0x49 ? 'image/webp' : 'image/jpeg';
  return new Blob([bytes], { type });
}

const iso = (s) => isoSeconds(new Date(s));

function exportCard(c) {
  const out = {
    positionIndex: c.positionIndex, positionName: c.positionName || '', positionMeaning: c.positionMeaning || '',
    role: c.role || 'main', deckID: c.deckID || 'rws', deckName: c.deckName || '', cardID: c.cardID || '',
    customName: c.customName || '', isReversed: !!c.isReversed,
  };
  if (c.subtitle) out.subtitle = c.subtitle;
  return out;
}

async function exportEntry(e) {
  const out = {
    id: e.id, title: e.title || '', content: e.content || '', createdAt: iso(e.createdAt), updatedAt: iso(e.updatedAt),
    summary: e.summary || '', tags: e.tags || [],
  };
  if (e.yearlyOverride === true || e.yearlyOverride === false) out.yearlyOverride = e.yearlyOverride;
  if (e.reading) {
    const r = e.reading;
    const photos = await getPhotos(e);
    out.reading = {
      id: r.id, question: r.question || '', readingDate: iso(r.readingDate), createdAt: iso(r.createdAt),
      spreadID: r.spreadID || '', spreadName: r.spreadName || '', source: r.source || 'physical',
      analysis: r.analysis || '', analysisSource: r.analysisSource || '',
      photosBase64: await Promise.all(photos.map(blobToBase64)),
      cards: (r.cards || []).map(exportCard),
      followUps: (r.followUps || []).map((f) => {
        const o = { remindAt: iso(f.remindAt) };
        if (f.outcome != null) o.outcome = f.outcome;
        if (f.completedAt) o.completedAt = iso(f.completedAt);
        return o;
      }),
    };
    if (r.seed) out.reading.seed = r.seed;
  }
  return out;
}

/** 產生備份檔（一筆一筆轉成文字再接起來，照片很多時比較不吃記憶體） */
export async function makeBackupFile({ withDecks = false } = {}) {
  const entries = await allEntries();
  const parts = [`{"formatVersion":${FORMAT_VERSION},"exportedAt":"${isoSeconds(new Date())}","appVersion":"${APP_VERSION}","entries":[`];
  for (let i = 0; i < entries.length; i++) {
    parts.push((i ? ',' : '') + JSON.stringify(await exportEntry(entries[i])));
  }
  parts.push(']');
  // 自訂牌組的圖片（原生版會略過這個欄位）
  if (withDecks) {
    const decks = await listCustomDecks();
    if (decks.length) {
      parts.push(',"customDecks":[');
      for (let i = 0; i < decks.length; i++) {
        const d = decks[i];
        const images = {};
        for (const [k, b] of await getDeckImages(d.id)) images[k] = await blobToBase64(b);
        parts.push((i ? ',' : '') + JSON.stringify({ id: d.id, name: d.name, createdAt: d.createdAt, images }));
      }
      parts.push(']');
    }
  }
  parts.push('}');
  const d = new Date();
  const name = `塔羅日記備份-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
  return { file: new File(parts, name, { type: 'application/json' }), count: entries.length };
}

/** 分享（iPhone 會出現「儲存到檔案」）或下載 */
export async function shareOrDownload(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}

function toInternal(x) {
  const e = {
    id: String(x.id).toUpperCase(), title: x.title || '', content: x.content || '',
    createdAt: new Date(x.createdAt).toISOString(), updatedAt: new Date(x.updatedAt || x.createdAt).toISOString(),
    summary: x.summary || '', tags: Array.isArray(x.tags) ? x.tags : [],
    yearlyOverride: typeof x.yearlyOverride === 'boolean' ? x.yearlyOverride : null, reading: null,
  };
  const r = x.reading;
  if (r) {
    e.reading = {
      id: String(r.id).toUpperCase(), question: r.question || '', readingDate: new Date(r.readingDate).toISOString(),
      createdAt: new Date(r.createdAt || r.readingDate).toISOString(), spreadID: r.spreadID || '', spreadName: r.spreadName || '',
      source: r.source === 'app' ? 'app' : 'physical', analysis: r.analysis || '', analysisSource: r.analysisSource || '',
      seed: r.seed || null,
      cards: (r.cards || []).map((c) => ({
        positionIndex: c.positionIndex || 0, positionName: c.positionName || '', positionMeaning: c.positionMeaning || '',
        role: c.role || 'main', deckID: c.deckID || 'rws', deckName: c.deckName || '', cardID: c.cardID || '',
        customName: c.customName || '', subtitle: c.subtitle || '', isReversed: c.role === 'bottom' ? false : !!c.isReversed, // 底牌一律正位
      })),
      followUps: (r.followUps || []).map((f) => ({ remindAt: f.remindAt, outcome: f.outcome ?? null, completedAt: f.completedAt || null })),
      photoCount: 0,
    };
  }
  return e;
}

const sameSecond = (a, b) => Math.floor(new Date(a).getTime() / 1000) === Math.floor(new Date(b).getTime() / 1000);

/**
 * 匯入備份檔。已經有的紀錄不會被覆蓋；但如果原本沒有照片、備份檔裡有，會補上照片。
 * 對應方式：紀錄 ID 相同、占卜 ID 相同，或占卜時間（到秒）和問題都一樣。
 */
export async function importBackup(text, onProgress) {
  let bundle;
  try { bundle = JSON.parse(text); } catch { throw new Error('這個檔案不是塔羅日記的備份檔（讀不懂 JSON）。'); }
  if (!bundle || !Array.isArray(bundle.entries)) throw new Error('這個檔案不是塔羅日記的備份檔。');
  if (bundle.formatVersion !== FORMAT_VERSION) throw new Error(`這個備份檔的格式版本是 ${bundle.formatVersion}，目前只讀得懂第 ${FORMAT_VERSION} 版。`);

  const existing = [...(await allEntries())];
  const byId = new Map(existing.map((e) => [e.id, e]));
  const byReading = new Map(existing.filter((e) => e.reading).map((e) => [e.reading.id, e]));
  const summary = { imported: 0, skipped: 0, photosAdded: 0, decks: 0 };
  const items = [];
  for (const [i, x] of bundle.entries.entries()) {
    onProgress?.(i + 1, bundle.entries.length);
    const incoming = toInternal(x);
    const photos64 = x.reading?.photosBase64 || [];
    let match = byId.get(incoming.id) || (incoming.reading && byReading.get(incoming.reading.id));
    if (!match && incoming.reading) {
      match = existing.find((e) => e.reading && sameSecond(e.reading.readingDate, incoming.reading.readingDate)
        && e.reading.question.trim() === incoming.reading.question.trim());
    }
    if (match) {
      // 原本沒有照片，或照片壞掉讀不到時，用備份檔裡的照片補上
      if (match.reading && photos64.length && !(match.reading.photoCount > 0 && await photosReadable(match))) {
        items.push({ entry: match, photos: photos64.map(base64ToBlob) });
        summary.photosAdded++;
      } else {
        summary.skipped++;
      }
      continue;
    }
    items.push({ entry: incoming, photos: incoming.reading ? photos64.map(base64ToBlob) : null });
    byId.set(incoming.id, incoming);
    if (incoming.reading) byReading.set(incoming.reading.id, incoming);
    existing.push(incoming);
    summary.imported++;
  }
  // 分批寫進資料庫，避免一次交易太大
  for (let i = 0; i < items.length; i += 20) await saveMany(items.slice(i, i + 20));
  for (const d of Array.isArray(bundle.customDecks) ? bundle.customDecks : []) {
    if (!d?.id || !String(d.id).startsWith('custom-') || !d.images) continue;
    const images = {};
    for (const [k, b64] of Object.entries(d.images)) if (typeof b64 === 'string') images[k] = base64ToBlob(b64);
    await restoreCustomDeck(d, images);
    summary.decks++;
  }
  return summary;
}
