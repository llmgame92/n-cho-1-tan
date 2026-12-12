// CPU の考え方（元の1台版の CPU をそのまま移したもの）。時間切れの人の代わりに出すときにも使う。
// 名前・出すカード・JOKER の文・投票先を決めるだけで、状態は変えない。
import { JOKER_IDEAS, HEAVY_FLAWS, STRONG_KEYWORDS } from "./data.js";
import { isContradicting, activeFlaws, maxPick, candidates } from "./rules.js";

// 使われていない "CPU A"〜"CPU D"（人は CPU の名前を名乗れない：phases.js の isReservedName()）
export function cpuName(st) {
  const used = new Set(st.players.map(p => p.name));
  for (const c of "ABCD") { if (!used.has("CPU " + c)) return "CPU " + c; }
  return "CPU";
}

const JOKER_BY_POSITION = {
  "採用面接": f => "「" + f + "」を補って余りある圧倒的な実績と即戦力",
  "友達": f => "「" + f + "」すら笑い話にできる最高のノリと優しさ",
  "恋人": f => "「" + f + "」が気にならないほど一途に愛してくれる",
  "ルームメイト": () => "家賃と光熱費を全額負担してくれる神のような寛大さ",
  "仕事相手": () => "どんなトラブルも即座に解決してくれる頼もしさ"
};

export function cpuJokerText(st) {
  const shortFlaw = Array.from(st.flaws.visible).slice(0, 8).join("");
  const name = st.position && st.position.name;
  if (typeof name === "string" && Object.hasOwn(JOKER_BY_POSITION, name)) return JOKER_BY_POSITION[name](shortFlaw);
  return JOKER_IDEAS[Math.floor(Math.random() * JOKER_IDEAS.length)];
}

// 出すカード：{ indices: [手札の番号], jokerText }
export function cpuMove(st, p) {
  const visible = st.flaws.visible;
  const remRounds = st.settings.rounds - st.round + 1;
  const isHeavy = HEAVY_FLAWS.has(visible) || st.settings.rule === "blackjack";
  const cands = p.hand.map((c, index) => {
    if (!c.j && isContradicting(c.t, [visible])) return null;
    let score = 20 + Math.random() * 20;
    if (c.j) score = (remRounds === 1 || isHeavy) ? 90 : 30;
    else if (STRONG_KEYWORDS.some(k => c.t.includes(k))) score += 28;
    return { index, c, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  if (!cands.length) return { indices: [], jokerText: "" };
  let count = isHeavy ? 2 : 1;
  if (remRounds === 1) count = Math.min(cands.length, Math.max(2, Math.min(4, p.hand.length)));
  else if (isHeavy && Math.random() < 0.35) count = 3;
  else if (!isHeavy && Math.random() < 0.45) count = 2;
  count = Math.max(1, Math.min(count, cands.length, maxPick(st, p)));   // 残りの回戦の分は残す（rules.js の maxPick()）
  const chosen = cands.slice(0, count);
  return { indices: chosen.map(c => c.index), jokerText: chosen.some(c => c.c.j) ? cpuJokerText(st) : "" };
}

// 投票先の参加者 ID
export function cpuVote(st) {
  const flaws = activeFlaws(st);
  let best = null, bestScore = -999;
  // パスした人（出せるカードなし）は候補にしない。候補がいなければ投票しない（null）
  candidates(st).forEach(p => {
    let score = 45;
    const n = p.selected.length;
    if (n === 0) score -= 50;
    else if (n === 1) score += 26;
    else if (n === 2) score += 18;
    else if (n === 3) score += 6;
    else score -= (n - 3) * 8;
    p.selected.forEach(c => {
      if (c.j) score += 22;
      else {
        if (STRONG_KEYWORDS.some(k => c.t.includes(k))) score += 14;
        if (isContradicting(c.t, flaws)) score -= 50;
      }
    });
    score += Math.random() * 14 - 7;
    if (score > bestScore) { bestScore = score; best = p.id; }
  });
  return best;
}
