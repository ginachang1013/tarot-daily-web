// 照片：縮到長邊 2000 px 存成 JPEG，並讀出拍攝時間（EXIF）。全部在手機上處理，不會上傳。

export const MAX_EDGE = 2000;

export async function processPhoto(file) {
  const takenAt = await readTakenAt(file).catch(() => null);
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await loadViaImage(file);
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale), hgt = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = hgt;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, hgt);
  bitmap.close?.();
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  canvas.width = canvas.height = 0;
  return { blob: blob || file, takenAt };
}

function loadViaImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('讀不到這張照片')); };
    img.src = url;
  });
}

/** 讀 JPEG 的 DateTimeOriginal（拍攝時間），讀不到回傳 null */
export async function readTakenAt(file) {
  const buf = await file.slice(0, 256 * 1024).arrayBuffer();
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
  let p = 2;
  while (p + 4 < v.byteLength) {
    const marker = v.getUint16(p);
    const len = v.getUint16(p + 2);
    if (marker === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) return parseExif(v, p + 10);
    if ((marker & 0xFF00) !== 0xFF00) return null;
    p += 2 + len;
  }
  return null;
}

function parseExif(v, tiff) {
  const little = v.getUint16(tiff) === 0x4949;
  const u16 = (o) => v.getUint16(tiff + o, little);
  const u32 = (o) => v.getUint32(tiff + o, little);
  const str = (o, n) => { let s = ''; for (let i = 0; i < n; i++) { const c = v.getUint8(tiff + o + i); if (!c) break; s += String.fromCharCode(c); } return s; };
  const readIFD = (off) => {
    const out = {};
    const n = u16(off);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      if (type === 2) out[tag] = str(count > 4 ? u32(e + 8) : e + 8, count);
      else if (type === 4) out[tag] = u32(e + 8);
    }
    return out;
  };
  const ifd0 = readIFD(u32(4));
  const exif = ifd0[0x8769] ? readIFD(ifd0[0x8769]) : {};
  const dt = exif[0x9003] || exif[0x9004] || ifd0[0x0132];
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(dt || '');
  if (!m) return null;
  const offset = exif[0x9011] || exif[0x9010];
  if (offset && /^[+-]\d{2}:\d{2}$/.test(offset)) return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${offset}`);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

/** 牌組圖片：從中間裁成牌的比例（825 × 1429），縮成 600 px 寬存成 JPEG */
export const CARD_W_PX = 600;
export const CARD_H_PX = Math.round(600 * 1429 / 825);
export async function processCardImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await loadViaImage(file);
  }
  const want = CARD_W_PX / CARD_H_PX;
  let sw = bitmap.width, sh = bitmap.height;
  if (sw / sh > want) sw = Math.round(sh * want); else sh = Math.round(sw / want);
  const sx = Math.round((bitmap.width - sw) / 2), sy = Math.round((bitmap.height - sh) / 2);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W_PX; canvas.height = CARD_H_PX;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CARD_W_PX, CARD_H_PX);
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, CARD_W_PX, CARD_H_PX);
  bitmap.close?.();
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('這張圖片處理不了');
  return blob;
}
