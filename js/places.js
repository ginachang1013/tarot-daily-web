// 出生地：內建常見城市（緯度、經度、現在的標準時區），以及出生當時實際的時差
import { TZDATA } from './tzdata.js';

export const PLACES = [
  ['台北', 25.03, 121.56, 8], ['新北', 25.01, 121.46, 8], ['基隆', 25.13, 121.74, 8], ['桃園', 24.99, 121.30, 8],
  ['新竹', 24.80, 120.97, 8], ['苗栗', 24.56, 120.82, 8], ['台中', 24.15, 120.67, 8], ['彰化', 24.08, 120.54, 8],
  ['南投', 23.91, 120.68, 8], ['雲林', 23.71, 120.54, 8], ['嘉義', 23.48, 120.45, 8], ['台南', 22.99, 120.21, 8],
  ['高雄', 22.63, 120.30, 8], ['屏東', 22.67, 120.49, 8], ['宜蘭', 24.76, 121.75, 8], ['花蓮', 23.98, 121.60, 8],
  ['台東', 22.76, 121.14, 8], ['澎湖', 23.57, 119.58, 8], ['金門', 24.43, 118.32, 8], ['馬祖', 26.16, 119.95, 8],
  ['香港', 22.32, 114.17, 8], ['澳門', 22.20, 113.55, 8], ['北京', 39.90, 116.41, 8], ['上海', 31.23, 121.47, 8],
  ['廣州', 23.13, 113.26, 8], ['新加坡', 1.35, 103.82, 8], ['吉隆坡', 3.14, 101.69, 8], ['曼谷', 13.76, 100.50, 7],
  ['東京', 35.68, 139.69, 9], ['首爾', 37.57, 126.98, 9], ['雪梨', -33.87, 151.21, 10], ['墨爾本', -37.81, 144.96, 10],
  ['奧克蘭', -36.85, 174.76, 12], ['倫敦', 51.51, -0.13, 0], ['紐約', 40.71, -74.01, -5], ['洛杉磯', 34.05, -118.24, -8],
  ['溫哥華', 49.28, -123.12, -8],
].map(([name, lat, lon, tz]) => ({ name, lat, lon, tz }));

// 沒列在這裡的內建城市都在台灣
const ZONE = {
  香港: 'HKG', 澳門: 'MFM', 北京: 'SHA', 上海: 'SHA', 廣州: 'SHA', 新加坡: 'SIN', 吉隆坡: 'KUL', 曼谷: 'BKK', 東京: 'TYO', 首爾: 'SEL',
  雪梨: 'SYD', 墨爾本: 'MEL', 奧克蘭: 'AKL', 倫敦: 'LON', 紐約: 'NYC', 洛杉磯: 'LAX', 溫哥華: 'YVR',
};
const zoneOf = (place) => (PLACES.some((p) => p.name === place?.name) ? ZONE[place.name] || 'TPE' : null);

/** 當地鐘面時間（用 UTC 毫秒表示）那一刻的時差和日光節約分鐘數 */
function offsetAtLocal(rows, wall) {
  for (let i = 0; i < rows.length; i++) {
    const end = i + 1 < rows.length ? rows[i + 1][0] * 60000 : Infinity;
    if (wall - rows[i][1] * 60000 < end) return { off: rows[i][1], dst: rows[i][2] || 0 };
  }
  return { off: 0, dst: 0 };
}
const parts = (ms) => { const t = new Date(ms); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: t.getUTCHours(), mi: t.getUTCMinutes() }; };
/** 某個時刻的東八區鐘面（曆法資料的節氣用東八區時間） */
export const at8 = (utc) => parts(utc.getTime() + 8 * 3600000);

/**
 * 出生時刻。birth.time 是當地鐘面時間；hh、mm 可以另外指定（沒有出生時間時用中午）。
 * utc：實際時刻，算行星和節氣用。
 * std：扣掉撥快時間後的當地鐘面，排日柱、時柱和紫微用。shift：扣掉幾分鐘；只扣一小時以上的日光節約，或比現在標準時區快的部分。
 */
export function birthMoment(birth, hh, mm) {
  const [y, m, d] = birth.date.split('-').map(Number);
  if (hh === undefined) [hh, mm] = birth.time ? birth.time.split(':').map(Number) : [12, 0];
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  const tz = birth.place?.tz ?? 8;
  const zone = zoneOf(birth.place);
  const o = zone ? offsetAtLocal(TZDATA[zone], wall) : { off: tz * 60, dst: 0 };
  const shift = zone ? Math.max(o.dst >= 60 ? o.dst : 0, o.off - tz * 60, 0) : 0;
  return { utc: new Date(wall - o.off * 60000), std: parts(wall - shift * 60000), shift, dst: o.dst >= 60 };
}

const p2 = (n) => String(n).padStart(2, '0');
/** 出生時當地撥快時間，或沒填出生地而可能碰到時的提醒 */
export function clockNote(birth) {
  if (!birth.time) return null;
  if (birth.place) {
    const { shift, std, dst } = birthMoment(birth);
    return shift ? `${dst ? '出生時當地的時鐘撥快了' : '出生時當地用的時間比現在的標準時區快'} ${shift % 60 ? `${shift} 分鐘` : `${shift / 60} 小時`}${dst ? '（日光節約時間）' : ''}，命盤用 ${std.m}/${std.d} ${p2(std.hh)}:${p2(std.mi)} 的標準時間排。` : null;
  }
  const tw = birthMoment({ ...birth, place: PLACES[0] });
  return tw.shift ? '台灣在你出生那段時間把時鐘撥快了 1 小時。如果你在台灣出生，選了出生地就會用標準時間排盤。' : null;
}
