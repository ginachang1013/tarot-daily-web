// 月相（天文近似公式，誤差約半天）。參考新月 2000-01-06 18:14 UTC，朔望月 29.530588 天。
const SYNODIC = 29.530588;
const REF_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const NAMES = ['新月', '眉月', '上弦月', '盈凸月', '滿月', '虧凸月', '下弦月', '殘月'];

export function moonFraction(date) {
  const days = (date.getTime() - REF_NEW_MOON) / 86400000;
  const v = (days / SYNODIC) % 1;
  return v < 0 ? v + 1 : v;
}

export function moonName(date) {
  return NAMES[Math.round(moonFraction(date) * 8) % 8];
}

/** 時間軸用當天晚上 9 點算 */
export function nightOf(date) {
  const d = new Date(date);
  d.setHours(21, 0, 0, 0);
  return d;
}

/** 月相小圖（SVG 字串）：淡色整個圓，上面疊亮的部分 */
export function moonSVG(date, size = 20, lit = '#4F8684', dim = '#DCE9E7') {
  const f = moonFraction(date);
  const r = size / 2;
  const cx = r, cy = r;
  const waxing = f < 0.5;
  const term = Math.abs(Math.cos(2 * Math.PI * f)) * r;
  const crescent = f < 0.25 || f > 0.75;
  const litSide = waxing ? 1 : -1;
  const bulge = crescent ? litSide : -litSide;
  const steps = 32;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = -Math.PI / 2 + (Math.PI * i) / steps;
    pts.push([cx + litSide * r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  for (let i = 0; i <= steps; i++) {
    const t = Math.PI / 2 - (Math.PI * i) / steps;
    pts.push([cx + bulge * term * Math.cos(t), cy + r * Math.sin(t)]);
  }
  const d = 'M' + pts.map((p) => p.map((v) => v.toFixed(2)).join(',')).join('L') + 'Z';
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${moonName(date)}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${dim}"/><path d="${d}" fill="${lit}"/></svg>`;
}
