// app 抽牌完成後交給記錄畫面的暫存（重新整理頁面也還在，存檔或放棄後清掉）
const KEY = 'tarot-pending-draw';

export function setPending(p) {
  try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* 空間不足就只留在記憶體 */ }
  memo = p;
}
let memo = null;
export function getPending() {
  if (memo) return memo;
  try { memo = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { memo = null; }
  return memo;
}
export function clearPending() {
  memo = null;
  try { sessionStorage.removeItem(KEY); } catch { /* 忽略 */ }
}
