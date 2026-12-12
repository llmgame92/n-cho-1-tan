// ゲームのルールのうち、状態を進めない判定と配り方：矛盾の判定・手札の枚数・必要な短所の数・デッキの不足・配る処理。
// カードのデータ（data.js）は人が入れた文と突き合わせるので、引くときは必ず Object.hasOwn で確かめる
// （"constructor" や "__proto__" という短所でも Object.prototype の値を拾わない）。
import { POSITIONS, FLAWS, STRENGTHS, CONTRADICTIONS } from "./data.js";
import { HAND_SIZE, HAND_SIZE_JOKER } from "./limits.js";

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// その短所と矛盾する長所の一覧（無ければ空）
export function contradictionsOf(flaw) {
  return typeof flaw === "string" && Object.hasOwn(CONTRADICTIONS, flaw) ? CONTRADICTIONS[flaw] : [];
}

export function isContradicting(text, flawList) {
  return flawList.some(f => contradictionsOf(f).includes(text));
}

// いま効いている短所（伏せた2枚目は、めくられてから）
export function activeFlaws(st) {
  return [st.flaws.visible, st.flaws.revealed ? st.flaws.hidden : null].filter(Boolean);
}

// 残りの回戦の分を残させる上限（対戦版の決まり。1台版も同じ式）
// 今の回を含めた残りの回戦の数を R とすると、1回に出せるのは「手札の枚数 −（R − 1）」枚まで。最低でも1枚。
// 例：第1回戦（全3回戦）・手札10枚なら8枚まで。最終回戦は手札すべて
export function restRounds(st) {
  return Math.max(0, (Number(st.settings.rounds) || 0) - (Number(st.round) || 0));   // 今の回のあとに残る回戦の数（R − 1）
}
export function maxPick(st, p) {
  return Math.max(1, p.hand.length - restRounds(st));
}
export function maxPickError(st, p) {
  return "今回は" + maxPick(st, p) + "枚まで（あと" + restRounds(st) + "回戦あるため）";
}

// 投票の候補（その回に長所を1枚以上出した人）。出せるカードが無くてパスした人（selected が空）は外す
export function candidates(st) {
  return st.players.filter(p => p.selected.length > 0);
}

export function handSize(settings) {
  return settings.joker ? HAND_SIZE_JOKER : HAND_SIZE;
}

export function flawsPerRound(settings) {
  return settings.rule === "blackjack" ? 2 : 1;
}

// 1対戦で使う短所の枚数（= お題に出る短所の数）
export function flawsNeeded(settings) {
  return settings.rounds * flawsPerRound(settings);
}

// 自作の短所を全員で何枚まで受け付けるか。表に出す短所の数（= 回数）まで（それを超えると「必ずお題に出る」を守れない）。
// N長2短でも、伏せる2枚目の短所には自作の短所を使わない（伏せた方が誰の短所か、作った本人に分かってしまうため。
// 表の短所が別の人の作なら、伏せた方は自分の作だと言い当てられる）。伏せる短所は、いつも標準・共有デッキの短所から出す
export function customFlawLimit(st) {
  return st.settings.rounds;
}

// 出し終えた人（customDone）の自作の短所の数。exceptPid の分は数えない（出し直しのとき）
export function customFlawsUsed(st, exceptPid) {
  return st.players
    .filter(p => p.id !== exceptPid && p.customDone)
    .reduce((n, p) => n + p.custom.filter(c => c.kind === "flaw").length, 0);
}

// pid の人が、あと何枚自作の短所を入れられるか
export function customFlawsLeft(st, pid) {
  return Math.max(0, customFlawLimit(st) - customFlawsUsed(st, pid));
}

export function deckCards(st) {
  return st.deck ? { flaws: st.deck.flaws, strengths: st.deck.strengths } : { flaws: FLAWS, strengths: STRENGTHS };
}

// 今の人数・ルールで足りないカード。足りていれば ""。
export function deckShortage(st) {
  const { flaws, strengths } = deckCards(st);
  const needF = flawsNeeded(st.settings);
  const needS = handSize(st.settings) * st.players.length;
  const msgs = [];
  if (flaws.length < needF) msgs.push("短所があと" + (needF - flaws.length) + "枚");
  if (strengths.length < needS) msgs.push("長所があと" + (needS - strengths.length) + "枚");
  return msgs.length ? "デッキが足りません（" + msgs.join("・") + "必要です）" : "";
}

// 手札を配り、短所の山（自作の短所が先）とポジションを決める
export function deal(st) {
  const { joker } = st.settings;
  const size = handSize(st.settings);
  const { flaws, strengths } = deckCards(st);
  const deck = shuffle(strengths).map(t => ({ t, by: null, j: false }));
  st.players.forEach(p => {
    p.hand = deck.splice(0, size);
    if (joker) p.hand.push({ t: "", by: null, j: true });
  });
  // 自作の長所は、なるべく作った本人以外の手札へ1枚ずつ入れる（必ず誰かの手に渡る）
  const customStrengths = shuffle(st.players.flatMap(p => p.custom.filter(c => c.kind === "strength").map(c => ({ t: c.t, by: p.name, owner: p.id }))));
  customStrengths.forEach(c => {
    const others = st.players.filter(p => p.id !== c.owner);
    const pool = others.length ? others : st.players;
    const target = pool.slice().sort((a, b) => a.hand.filter(x => x.by).length - b.hand.filter(x => x.by).length || Math.random() - 0.5)[0];
    const replaceable = target.hand.map((x, k) => (!x.by && !x.j ? k : -1)).filter(k => k >= 0);
    const k = replaceable[Math.floor(Math.random() * replaceable.length)];
    if (k !== undefined) target.hand[k] = { t: c.t, by: c.by, j: false };
  });
  st.players.forEach(p => { p.hand = shuffle(p.hand); });
  // 自作の短所は先に使う（customFlawLimit() = 回数 までしか受け付けないので、全部がどこかの回の表の短所として出る。
  // 伏せる2枚目は phases.js の setupRound() が、山の中の自作でない短所（by が null）から取る）
  const customFlaws = shuffle(st.players.flatMap(p => p.custom.filter(c => c.kind === "flaw").map(c => ({ t: c.t, by: p.name }))));
  st.flawDeck = customFlaws.concat(shuffle(flaws).map(t => ({ t, by: null })));
  st.position = shuffle(POSITIONS)[0];
}
