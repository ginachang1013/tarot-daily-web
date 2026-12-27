// 排盤：跟另外算好的標準答案比（四柱：壽星萬年曆；行星、宮位、逆行：瑞士星曆；紫微：iztro 2.7.1；時差：IANA）
import fs from 'fs';
import { B, S, Z, A, lib, place, check, done } from './env.mjs';
const R = JSON.parse(fs.readFileSync(new URL('refs.json', import.meta.url)));
const P = await import('../../js/places.js');
let bad = [];
for (const [date, time, city, gender, p, off, shift] of R.bazi) {
  const b = { date, time, gender, place: { ...place(city) } }, m = P.birthMoment(b);
  const got = B.natalChart(lib, b).pillars.map((x) => x.gan + x.zhi).join(' ');
  if (got !== p || m.shift !== shift || (Date.parse(`${date}T${time}:00Z`) - m.utc) / 6e4 !== off) bad.push(`${date} ${time} ${city} ${got} 應為 ${p}`);
}
check(`四柱和時差（${R.bazi.length} 個生日，${R.bazi.filter((x) => x[6]).length} 個碰到日光節約）`, !bad.length, bad.slice(0, 3).join('；'));
// 真太陽時：跟 astronomy-engine 算的太陽時角比；沒打開時排盤不變，打開後時柱要跟真太陽時的時辰一樣
let md = 0; bad = [];
for (const [date, time, city, gender] of R.bazi) {
  const b = { date, time, gender, place: { ...place(city) } }, m = P.birthMoment(b);
  const ha = A.HourAngle(A.Body.Sun, A.MakeTime(m.utc), new A.Observer(b.place.lat, b.place.lon, 0));
  const d = ((((ha + 12) * 60 - (m.sun.hh * 60 + m.sun.mi + 0.5)) % 1440) + 2160) % 1440 - 720; md = Math.max(md, Math.abs(d));
  const c = B.natalChart(lib, { ...b, trueSolar: true }), z = Z.natalChart(lib, { ...b, trueSolar: true }), h = '子丑寅卯辰巳午未申酉戌亥'[Math.floor((m.sun.hh + 1) / 2) % 12];
  const plain = B.natalChart(lib, b);
  if (c.pillars[3].zhi !== h || z.hourZhi !== h || c.pillars[0].gan !== plain.pillars[0].gan || c.pillars[1].zhi !== plain.pillars[1].zhi) bad.push(`${date} ${time} ${city}`);
}
check('真太陽時', md < 1 && !bad.length, `最多差 ${md.toFixed(1)} 分鐘${bad.length ? '；' + bad.slice(0, 3).join('；') : ''}`);
const w = (x) => ((x + 540) % 360) - 180;
let mp = 0, mc = 0, rb = 0;
for (const [date, time, city, bodies, cusps] of R.sky) {
  const n = S.natalAstro(A, { date, time, place: { ...place(city) } });
  n.bodies.forEach((x, k) => { mp = Math.max(mp, Math.abs(w(x.lon - bodies[k][0]))); if (k > 1 && x.retro !== !!bodies[k][1]) rb++; });
  n.cusps.forEach((x, k) => { mc = Math.max(mc, Math.abs(w(x - cusps[k]))); });
}
check(`行星位置（${R.sky.length} 張）`, mp < 0.01, `最多差 ${(mp * 3600).toFixed(1)} 角秒`);
check('普拉西度宮位', mc < 0.01, `最多差 ${(mc * 3600).toFixed(1)} 角秒`);
check('本命逆行', rb <= 1, `${rb} 個不同`);
const ev = [];
for (let y = 2015; y < 2040; y++) for (let m = 0; m < 12; m++) ev.push(...S.skyEvents(A, new Date(y, m, 1), new Date(y, m + 1, 1)).filter((e) => e.body));
const miss = R.stations.filter(([b, t, k]) => !ev.some((e) => e.body === b && e.kind === k && Math.abs(e.date / 6e4 - t) < 360));
check(`逆行起訖 2015–2039（${R.stations.length} 次）`, !miss.length && ev.length === R.stations.length, `漏 ${miss.length}，列出 ${ev.length}`);
bad = [];
for (const [date, time, city, gender, pal, ho] of R.ziwei) {
  const c = Z.natalChart(lib, { date, time, gender, place: { ...place(city) } });
  const got = c.palaces.map((p) => p.name.replace('宮', '') + p.gan + p.zhi + p.stars.map((s) => s.name + s.hua).sort().join('') + p.decadal.from).join('|');
  const h = Z.horoscope(c, lib, new Date(2030, 5, 15, 12));
  if (got !== pal || h.yearly.idx !== ho[1] || h.monthly.idx !== ho[2] || (!h.decadal.childhood && h.decadal.idx !== ho[0])) bad.push(`${date} ${time} ${city}`);
}
check(`紫微（${R.ziwei.length} 張，本命和 2030 年運限）`, !bad.length, bad.slice(0, 5).join('；'));
done();
