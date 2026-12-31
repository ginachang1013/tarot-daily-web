// 快速解讀的「重點」和「牌的組合」：看完所有牌再寫成接得起來的段落（規則寫的，不連網、不用 AI）
import { PHRASES, BOTTOM, COURTS } from './quick-phrases.js';

const NUM = ['', '一', '兩', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五'];
const zh = (n) => NUM[n] || String(n);
const nth = (n) => `第${n === 2 ? '二' : zh(n)}張`;
const SUIT_ZH = { wands: '權杖', cups: '聖杯', swords: '寶劍', pentacles: '錢幣' };
const isMajor = (x) => x.c.arcana === 'major';
const isCourt = (x) => !isMajor(x) && x.c.number > 10;
const P = (x) => PHRASES[x.cardID][x.isReversed ? 1 : 0];
const tone = (x) => P(x)[0], state = (x) => P(x)[1], noun = (x) => P(x)[2], act = (x) => P(x)[3];
const end = (t) => (/[。！？]$/.test(t) ? t : `${t}。`);
/** 句子裡本來就有逗號時用分號隔開，才看得出哪一段講哪張牌 */
const join = (parts) => parts.join(parts.some((p) => p.includes('，')) ? '；' : '，');

// ---- 位置：照時間走的牌陣一路講下去，其他牌陣照位置的意思講 ----
const TIME_NAME = { 過去: '過去這段時間，', 現在: '現在', 現況: '現在', 目前: '現在', 未來: '接下來', 近未來: '接下來', 開始: '一開始', 過程: '過程中', 結果: '最後', 結局: '最後' };
const TIME_LIKE = /月|週|周|星期|禮拜|季|年|天|日|早上|上午|中午|下午|晚上|今|明|昨|之前|之後|以前|以後|最近|接下來|當下|階段/;
const NOT_TIME = /月亮|日常|生日|節日|年紀|天賦|天氣/;
const isTime = (name) => !!TIME_NAME[name] || (TIME_LIKE.test(name) && !NOT_TIME.test(name));
const CHOICE = /^選項\s*(.+?)\s*的(過程|結果)$/;

function placeOf(x) {
  const name = x.positionName, s = state(x), n = noun(x), t = tone(x);
  switch (name) {
    case '過去': return `過去這段時間，${s}`;
    case '現況': case '現在': case '目前': return `現在${s}`;
    case '未來': case '近未來': return `接下來${s}`;
    case '結果': case '結局': return `照這樣走下去，${s}`;
    case '阻礙': return t > 0 ? `橫在中間的反而是助力：${n}` : `卡在中間的是${n}`;
    case '根基': return `這件事的底層是${n}`;
    case '目標': return t < 0 ? `說到目標，${s}` : `你心裡想要的是${n}`;
    case '自我': return `你自己這邊，${s}`;
    case '環境': return t < 0 ? `周圍帶來的是${n}` : `周圍給你的是${n}`;
    case '希望與恐懼': return t > 0 ? `你暗自期待的是${n}` : `你放心不下的是${n}`;
    case '優點': return t < 0 ? `優勢暫時被${n}蓋住了` : `對你有利的是${n}`;
    case '缺點': return t > 0 ? `要留意的是別太依賴${n}` : `要留意的是${n}`;
    case '建議': case '指引': return `${name}這張牌要你${act(x)}`;
    default: return name && isTime(name) ? `${name}${s}` : null;
  }
}

/** 正逆位的比例，和這些牌說的事是輕鬆還是吃力，兩件事分開看 */
function balance(main) {
  const n = main.length;
  const rev = main.filter((x) => x.isReversed).length;
  const good = main.filter((x) => tone(x) > 0).length, hard = main.filter((x) => tone(x) < 0).length;
  const mood = hard * 2 > n ? -1 : good * 2 > n ? 1 : 0;
  return { n, rev, good, hard, mood, turn: rev * 2 > n ? -1 : rev * 2 < n ? 1 : 0 };
}

const big = (b, main) => {
  const k = main.filter(isMajor).length;
  return b.n >= 3 && k * 2 >= b.n ? `大牌有${zh(k)}張，這件事對你的影響比較大。` : '';
};

const SLOW = {
  感情: '比較適合先弄清楚自己的感受，不急著要一個結果', 工作: '比較適合先把手邊的事理順，不急著往前衝', 財務: '比較適合先看清楚收支，不急著做大決定',
  人際: '比較適合先顧好自己的界線，不急著改變別人', 健康: '比較適合先把作息和體力顧好，不急著加目標', 自我: '比較適合先顧好自己，不急著往前衝', '': '比較適合先整理好再往前，不用急',
};
const GO = {
  感情: '感情這塊走得比較順，照自己的步調來就好', 工作: '事情推得動，可以照現在的方向做下去', 財務: '錢的事比較穩，照原本的規劃走就好',
  人際: '跟人相處比較順，有話可以直接聊', 健康: '狀態比較好，維持現在的習慣就好', 自我: '狀態不錯，可以照自己的方向走下去', '': '整體走得比較順，照現在的方向繼續就好',
};

/** 開頭和結尾的感覺：三張以內看頭尾兩張，四五張看前後半，六張以上看第一段和最後一段（跟下面分段的講法一致） */
function trend(main) {
  const n = main.length, sum = (xs) => xs.reduce((s, x) => s + tone(x), 0);
  if (n <= 3) return [tone(main[0]), tone(main[n - 1])];
  if (n <= 5) return [sum(main.slice(0, Math.floor(n / 2))), sum(main.slice(Math.ceil(n / 2)))];
  const parts = split(main);
  return [balance(parts[0]).mood, balance(parts[parts.length - 1]).mood];
}
/** 六張以上分三段，十二張以上分四段 */
function split(main) {
  const k = main.length >= 12 ? 4 : 3, out = [];
  let at = 0;
  for (let i = 0; i < k; i++) { const size = Math.floor(main.length / k) + (i < main.length % k ? 1 : 0); out.push(main.slice(at, at + size)); at += size; }
  return out;
}

function opening(main, { seq, lean, topic, choice }) {
  const b = balance(main), [first, last] = trend(main);
  const N = zh(b.n);
  const count = b.rev === b.n ? `${N}張都是逆位` : b.rev === 0 ? `${N}張都是正位`
    : b.turn < 0 ? `${N}張裡有${zh(b.rev)}張逆位` : b.turn > 0 ? `${N}張裡有${zh(b.n - b.rev)}張正位` : '正位和逆位各半';
  if (choice && !lean) return big(b, main);
  // 正逆位和牌面說的事不同方向時，要先講清楚，不然前後會打架
  const clash = b.turn * b.mood < 0 ? (b.mood > 0 ? '說的多半是難關正在過去' : '說的卻多半是比較辛苦的事') : '';
  const path = seq && first < 0 && last > 0 ? '前面比較吃力，後面會慢慢順起來'
    : seq && first > 0 && last < 0 ? '開頭比較順，後面要多留一點心' : '';
  const body = path || (b.mood < 0 ? (seq ? '這段時間' : '這件事') + SLOW[topic] : b.mood > 0 ? GO[topic] : '有順的地方，也有要調整的地方');
  if (lean) {
    // 傾向已經講過正逆位的張數和要先處理卡點，這裡只補它沒講到的
    const more = [clash && `不過這些牌${clash}`, path].filter(Boolean).join('，');
    return lean.text + (more ? end(more) : '') + big(b, main);
  }
  const head = clash ? `${count}，${clash}` : count;
  // 牌面已經說難關正在過去，就不用再接「走得順」
  const tail = clash && b.mood > 0 && !path ? '' : body;
  return end([head, tail].filter(Boolean).join(clash ? '。' : '，')) + big(b, main);
}

/** 照順序講，語氣轉折的地方用連接詞帶過去，每種連接詞只用一次 */
function walk(cards, names) {
  const used = new Set();
  return cards.map((x, i) => {
    const prev = i ? tone(cards[i - 1]) : null, t = tone(x), name = names[i];
    if (prev !== null && prev < 0 && t > 0 && !used.has('up')) { used.add('up'); return `${name}開始好轉，${state(x)}`; }
    if (prev !== null && prev > 0 && t < 0 && !used.has('down')) { used.add('down'); return `不過${name}${state(x)}`; }
    return `${name}${state(x)}`;
  });
}

const sentences = (parts, size) => {
  const out = [];
  for (let i = 0; i < parts.length; i += size) out.push(end(join(parts.slice(i, i + size))));
  return out.join('');
};

function orderNames(n) {
  const mid = ['接著', '再來', '然後'];
  return Array.from({ length: n }, (_, i) => (i === 0 ? '一開始' : i === n - 1 ? '最後' : mid[i - 1] || '之後'));
}

/** 六張以上照時間走的牌陣：分成幾段，每段講整體感覺，再挑一兩張說明 */
function chunks(main, unnamed) {
  const parts = split(main);
  const stage = parts.length === 4 ? ['最前面', '接下來', '再往後', '最後'] : ['前面', '中間', '最後'];
  const MOOD = { '-1': ['比較吃力', '還是要慢慢來', '壓力比較大', '步調要放慢'], 0: ['有順有不順', '起伏比較多', '好壞參半', '順和卡輪流來'], 1: ['比較順', '走得比較輕鬆', '好事比較多', '狀態比較穩'] };
  const seen = { '-1': 0, 0: 0, 1: 0 };
  return parts.map((part, i) => {
    const size = part.length, m = balance(part).mood;
    const range = unnamed ? `${stage[i]}${zh(size)}張` : `${part[0].positionName}到${part[size - 1].positionName}`;
    // 先挑跟整段同一個感覺的（大牌優先），再補一張不同感覺的；最後一段一定講到最後一張
    const fit = (x) => !m || tone(x) === m;
    const one = part.find((x) => fit(x) && isMajor(x)) || part.find(fit);
    const two = i === parts.length - 1 && one !== part[size - 1] ? part[size - 1] : part.find((x) => tone(x) !== tone(one)) || part.find((x) => x !== one);
    const turn = tone(one) * tone(two) < 0;
    const picks = turn ? [one, two] : [one, two].sort((a, b) => part.indexOf(a) - part.indexOf(b));
    const tell = unnamed
      ? `講的是${noun(picks[0])}，${turn ? '不過' : ''}也會碰到${noun(picks[1])}`
      : join([`${picks[0].positionName}${state(picks[0])}`, `${turn ? '不過' : ''}${picks[1].positionName}${state(picks[1])}`]);
    return end(`${range}${MOOD[m][seen[m]++]}，${tell}`);
  }).join('');
}

/** 位置很多又沒有先後的牌陣：順的放一起講，吃力的放一起講 */
function byMood(main, label) {
  const names = (xs) => xs.map(label).join('、');
  const say = (xs, lead) => {
    if (!xs.length) return '';
    const pick = xs.find(isMajor) || xs[0];
    return xs.length === 1 ? `${lead}是${label(pick)}，${state(pick)}。` : `${lead}是${names(xs)}，其中${label(pick)}最明顯，${state(pick)}。`;
  };
  return say(main.filter((x) => tone(x) > 0), '比較順的') + say(main.filter((x) => tone(x) < 0), '比較吃力的') + say(main.filter((x) => tone(x) === 0), '還在觀察的');
}

function choiceText(main) {
  const now = main.filter((x) => !CHOICE.test(x.positionName));
  const groups = new Map();
  for (const x of main) {
    const m = CHOICE.exec(x.positionName || '');
    if (m) groups.set(m[1], [...(groups.get(m[1]) || []), { x, kind: m[2] }]);
  }
  const lines = [...groups].map(([key, xs]) => {
    const [a, b] = xs.map(({ x }) => tone(x));
    return end(`選 ${key} 的話，${join(xs.map(({ x, kind }, i) => (kind === '過程' ? `過程中${state(x)}` : `${i && a * b < 0 ? '不過' : ''}結果${state(x)}`)))}`);
  });
  const score = [...groups].map(([key, xs]) => ({ key, v: xs.reduce((s, { x, kind }) => s + tone(x) * (kind === '結果' ? 1.5 : 1), 0) })).sort((a, b) => b.v - a.v);
  const verdict = score.length < 2 ? '' : score[0].v > score[1].v
    ? (score[0].v > 0 ? `只看牌面，${score[0].key} 這條路比較順。` : `兩邊都不輕鬆，${score[0].key} 稍微好一點。`)
    : score[0].v > 0 ? '兩邊都走得通，選你比較想要的就好。' : '兩邊差不多，就看你比較願意面對哪一種情況。';
  return (now.length ? end(join(now.map((x) => placeOf(x) || `${x.positionName}${state(x)}`))) : '') + lines.join('') + verdict;
}

export function keyPointText({ main, jumpers = [], bottom = null, lean = null, topic = '' }) {
  const base = bottom ? `底牌${bottom.c.nameZh}提醒你，${BOTTOM[bottom.cardID]}。` : '';
  if (!main.length) {
    const jump = jumpers.length ? `跳出來的${jumpers[0].c.nameZh}${jumpers[0].isReversed ? '逆位' : ''}說的是${noun(jumpers[0])}。` : '';
    return `這次沒有主要的牌，可以把它當成整件事的基調來看。${jump}${base}`;
  }
  if (main.length === 1) {
    const x = main[0], t = tone(x), up = x.isReversed ? -1 : 1;
    const name = `${x.c.nameZh}${x.isReversed ? '逆位' : '正位'}`;
    // 傾向和牌面說的事不同方向時補一句
    const clash = lean && lean.dir * t < 0 ? (t > 0 ? '不過這張逆位說的是難關正在過去。' : '不過這張牌說的是比較辛苦的事，過程不會太輕鬆。') : '';
    const lead = lean ? '' : t && t !== up ? (t > 0 ? '，在這裡是好消息：' : '，說的卻是比較辛苦的事：') : '';
    const place = x.positionName && !['指引', '建議'].includes(x.positionName) ? `「${x.positionName}」` : '這次';
    const top = lean ? `${lean.text}${clash}${name}說的是${noun(x)}，也就是${state(x)}。` : `${place}抽到${name}${lead || '，說的是'}${state(x)}。`;
    return `${top}${now(x)}${base}`;
  }

  const unnamed = main.every((x) => !x.positionName);
  const choice = main.filter((x) => CHOICE.test(x.positionName || '')).length >= 2;
  const seq = !choice && (unnamed || main.every((x) => x.positionName && isTime(x.positionName)));
  const head = opening(main, { seq, lean, topic, choice });
  const last = main[main.length - 1];
  const guide = main.find((x) => ['建議', '指引'].includes(x.positionName));

  if (choice) {
    const cur = main.find((x) => !CHOICE.test(x.positionName || ''));
    return `${head}${choiceText(main)}${cur ? `做決定之前，${act(cur)}。` : ''}${base}`;
  }
  if (seq) {
    const raw = main.map((x) => TIME_NAME[x.positionName] || x.positionName);
    const names = unnamed ? orderNames(main.length) : new Set(raw).size === raw.length ? raw : main.map((x) => x.positionName);
    const body = main.length >= 6 ? chunks(main, unnamed) : sentences(walk(main, names), 2);
    return `${head}${body}${now(last)}${base}`;
  }
  const label = (x) => (x.positionName ? `「${x.positionName}」` : nth(main.indexOf(x) + 1));
  // 建議或指引這張留到最後講，當成收尾
  const rest = main.filter((x) => x !== guide);
  const known = rest.filter((x) => placeOf(x)).length;
  let body;
  if (rest.length >= 6 && known * 2 < rest.length) body = byMood(rest, (x) => label(x));
  else {
    const parts = rest.map((x, i) => placeOf(x) || (i % 2 ? `${label(x)}這邊，${state(x)}` : `${label(x)}說的是${noun(x)}`));
    body = sentences(parts, 2);
  }
  return `${head}${body}${guide ? end(placeOf(guide)) : now(last)}${base}`;
}

/** 最後收在一件可以做的事 */
const now = (x) => (tone(x) < 0 ? `${act(x)}。` : `這時候可以${act(x)}。`);

// ---- 牌的組合 ----
const EL = {
  fire: { zh: '火', is: '行動力', up: '有動力', down: '動力不穩' },
  water: { zh: '水', is: '心情', up: '心情穩', down: '心情低' },
  air: { zh: '風', is: '想法', up: '想得清楚', down: '想法亂' },
  earth: { zh: '土', is: '實際的事', up: '實際的事做得穩', down: '實際的事不順' },
};
const PULL = { 'fire-water': '一邊想快點行動，一邊還在顧感受', 'air-earth': '一邊在講道理，一邊要看實際條件' };
const DOMINANT = {
  fire: ['重心在行動和熱情，衝勁足夠，記得留一點力氣給後面', '重心在行動和熱情，這方面最近比較耗力，先把步調放慢'],
  water: ['重心在感情和心情，感受說得出來，事情就比較好談', '重心在感情和心情，這方面最近比較累，先把心情安頓好'],
  air: ['重心在想法和溝通，把話講清楚就能省掉很多力氣', '重心在想法和溝通，最近容易想太多或說錯話，重要的話先想過再說'],
  earth: ['重心在錢、身體和日常的事，照計畫一步一步做就會有累積', '重心在錢、身體和日常的事，這方面最近比較吃緊，先把基本的顧好'],
};
const NUMBERS = {
  1: ['起點', '有新的事可以開始，一次開一件就好', '想開始的事還沒準備好，不用急著全部啟動'],
  2: ['平衡與選擇', '有兩邊要兼顧，目前拿捏得還不錯', '有兩邊要兼顧，拿捏得有點累，可以先放一邊'],
  3: ['成長與合作', '跟別人一起做會比自己來更快', '跟別人配合的地方要多花時間溝通'],
  4: ['穩定', '基礎夠穩，可以安心待著', '太想維持原樣，反而不太敢動'],
  5: ['變動與衝突', '衝突過了，關係或情況有機會修好', '有些衝突或失去要消化，不用一次解決'],
  6: ['和諧與調整', '關係和步調正在調回來', '付出和得到不太平均，需要調整'],
  7: ['評估與考驗', '停下來檢查一次，方向會更清楚', '會懷疑這樣做對不對，先確認再繼續'],
  8: ['推進', '事情在往前走，跟上就好', '前進得不太順，先找出卡在哪裡'],
  9: ['接近完成', '快要到了，照原本的做法走完', '快到終點時最累，記得留體力'],
  10: ['循環的結束', '一段路走完了，可以準備下一段', '一段路走到底，先收拾好再開始新的'],
};
const worn = (xs) => xs.filter((x) => tone(x) < 0).length * 2 > xs.length;

export function singleNotes(x) {
  if (isMajor(x)) return ['這是一張大牌，講的是人生裡比較大的課題，不一定今天就有答案，可以多放在心上幾天。'];
  const e = EL[x.c.element], out = [`${SUIT_ZH[x.c.suit]}屬${e.zh}，講的是${e.is}。`];
  if (isCourt(x)) out.push(`這也是一張宮廷牌，講的是人：可能是身邊某個${COURTS[x.cardID][x.isReversed ? 1 : 0]}，也可能是你自己的這一面。`);
  else { const [name, up, down] = NUMBERS[x.c.number]; out.push(`數字 ${x.c.number} 代表${name}，${tone(x) < 0 ? down : up}。`); }
  return out;
}

export function relations(main) {
  const out = [];
  const choice = main.filter((x) => CHOICE.test(x.positionName || '')).length >= 2;
  const unnamed = main.every((x) => !x.positionName);
  const seq = !choice && (unnamed || main.every((x) => x.positionName && isTime(x.positionName)));
  const label = (i) => (unnamed || !main[i].positionName ? nth(i + 1) : seq ? main[i].positionName : `「${main[i].positionName}」`);
  const minors = main.filter((x) => !isMajor(x));

  // 相鄰小牌的元素：火風、水土相生；火水、風土相剋。各講一組，先挑兩張都吃力的
  const pairs = [];
  for (let i = 0; !choice && i + 1 < main.length; i++) {
    const a = main[i], b = main[i + 1];
    if (isMajor(a) || isMajor(b)) continue;
    const key = [a.c.element, b.c.element].sort().join('-');
    if (key === 'air-fire' || key === 'earth-water') pairs.push({ i, kind: 'support' });
    else if (PULL[key]) pairs.push({ i, kind: 'conflict', key });
  }
  const weight = ({ i }) => tone(main[i]) + tone(main[i + 1]);
  for (const kind of ['support', 'conflict']) {
    const p = pairs.filter((x) => x.kind === kind).sort((a, b) => weight(a) - weight(b) || a.i - b.i)[0];
    if (!p) continue;
    const a = main[p.i], b = main[p.i + 1], A = label(p.i), B = label(p.i + 1), ea = EL[a.c.element], eb = EL[b.c.element];
    const ba = tone(a) < 0, bb = tone(b) < 0;
    const both = a.isReversed && b.isReversed ? '兩張都是逆位，' : '';
    const who = `${A}的${SUIT_ZH[a.c.suit]}（${ea.zh}，講${ea.is}）和${B}的${SUIT_ZH[b.c.suit]}（${eb.zh}，講${eb.is}）`;
    if (kind === 'support') {
      const how = ba && bb ? `${both}${ea.is}不順的時候，${eb.is}也容易跟著受影響，先把其中一邊理出頭緒，另一邊會跟著鬆一點`
        : ba ? `${ea.is}這邊比較卡，可以靠${eb.is}那邊補回來`
          : bb ? `${eb.is}這邊比較卡，可以靠${ea.is}那邊拉一把`
            : `${ea.is}顧好了，${eb.is}也會跟著順`;
      out.push(`${who}相生，意思是兩邊會互相帶動：${how}。`);
    } else {
      const how = ba && bb ? `${both}兩邊都卡的時候，先停一下，不要同時處理`
        : ba || bb ? `先顧比較卡的${ba ? ea.is : eb.is}，另一邊可以等`
          : '兩邊都顧得到，輪流來就好，不用二選一';
      out.push(`${who}相剋，意思是兩邊想要的不一樣，${PULL[p.key]}。${how}。`);
    }
  }

  if (minors.length >= 3) {
    const dom = Object.keys(EL).find((e) => minors.filter((x) => x.c.element === e).length * 2 > minors.length);
    if (dom) {
      const xs = minors.filter((x) => x.c.element === dom);
      out.push(`${SUIT_ZH[xs[0].c.suit]}（${EL[dom].zh}）最多，${DOMINANT[dom][worn(xs) ? 1 : 0]}。`);
    }
  }

  const pips = minors.filter((x) => !isCourt(x));
  const same = [...new Set(pips.map((x) => x.c.number))].map((n) => pips.filter((x) => x.c.number === n)).filter((xs) => xs.length >= 2).sort((a, b) => b.length - a.length)[0];
  if (same) {
    const [name, up, down] = NUMBERS[same[0].c.number];
    out.push(`數字 ${same[0].c.number} 出現${zh(same.length)}次，代表${name}：${worn(same) ? down : up}。`);
  }

  const courts = minors.filter(isCourt);
  if (courts.length >= 2) {
    const pick = courts.slice(0, 2);
    out.push(`${pick.map((x) => x.c.nameZh).join('和')}是宮廷牌，講的是人，可能是身邊的人，也可能是你的某一面：${pick.map((x, i) => `${i ? '另一個' : '一個'}像${COURTS[x.cardID][x.isReversed ? 1 : 0]}`).join('，')}。`);
  }

  const majors = main.length - minors.length;
  if (main.length >= 3 && majors === 0) out.push('沒有大牌，都是講日常的小牌，表示這些事從生活裡的小地方調整就有用。');
  else if (main.length >= 3 && majors * 2 >= main.length) out.push('大牌講的是人生裡比較大的課題，短時間內不一定有答案，可以多給自己一點時間。');
  return out;
}
