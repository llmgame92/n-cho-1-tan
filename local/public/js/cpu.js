// N長1短ゲーム（1台で遊ぶ版）: CPU の考え方（出す長所と投票先を決める）。DOM を使わない純粋な関数。
// 乱数は rnd（既定は Math.random）から取る。テストでは決まった乱数を渡す。
import { HEAVY_FLAWS, STRONG_KEYWORDS, JOKER_IDEAS } from "./shared/cards.js";
import { cardBlocked, maxPlayable } from "./rules.js";

// ポジションごとの JOKER の文（ポジション名は shared/cards.js の POSITIONS のもの）
const JOKER_LINES = new Map([
  ["採用面接", f => "「" + f + "」を補って余りある圧倒的な実績と即戦力"],
  ["友達", f => "「" + f + "」すら笑い話にできる最高のノリと優しさ"],
  ["恋人", f => "「" + f + "」が気にならないほど一途に愛してくれる"],
  ["ルームメイト", () => "家賃と光熱費を全額負担してくれる神のような寛大さ"],
  ["仕事相手", () => "どんなトラブルも即座に解決してくれる頼もしさ"]
]);

export function cpuJokerText(positionName, flaw, rnd = Math.random) {
  const make = JOKER_LINES.get(positionName);
  if (make) return make(Array.from(String(flaw)).slice(0, 8).join(""));
  return JOKER_IDEAS[Math.floor(rnd() * JOKER_IDEAS.length)];
}

// 出すカードを決める。hand は { text, isJoker } の配列。戻り値：{ indices, jokerText }
export function cpuMove({ hand, flaw, isBlackjack, roundsLeft, positionName }, rnd = Math.random) {
  const isHeavy = HEAVY_FLAWS.has(flaw) || isBlackjack;

  const candidates = hand
    .map((card, index) => {
      if (cardBlocked(card, [flaw])) return null;
      let score = 20 + rnd() * 20;
      if (card.isJoker) {
        score = roundsLeft === 1 || isHeavy ? 90 : 30;
      } else if (STRONG_KEYWORDS.some(k => card.text.includes(k))) {
        score += 28;
      }
      return { index, card, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) return { indices: [], jokerText: "" };

  let count = isHeavy ? 2 : 1;
  if (roundsLeft === 1) {
    count = Math.min(candidates.length, Math.max(2, Math.min(4, hand.length)));
  } else if (isHeavy && rnd() < 0.35) {
    count = 3;
  } else if (!isHeavy && rnd() < 0.45) {
    count = 2;
  }
  // 残りの回戦に1枚ずつ残す上限（rules.js の maxPlayable）を守る
  count = Math.max(1, Math.min(count, candidates.length, maxPlayable(hand.length, roundsLeft)));

  const chosen = candidates.slice(0, count);
  const usedJoker = chosen.some(c => c.card.isJoker);
  return { indices: chosen.map(c => c.index), jokerText: usedJoker ? cpuJokerText(positionName, flaw, rnd) : "" };
}

// 投票先を決める。players は { selected: [{ text, isJoker }] } の配列、candidates は投票できる人の番号。
// 自分の回答にも投票できる（ルールどおり）。
export function cpuVote({ players, candidates, activeFlaws }, rnd = Math.random) {
  let bestIdx = candidates[0];
  let bestScore = -Infinity;

  candidates.forEach(idx => {
    const p = players[idx];
    let score = 45;
    const n = p.selected.length;
    if (n === 0) score -= 50;
    else if (n === 1) score += 26;
    else if (n === 2) score += 18;
    else if (n === 3) score += 6;
    else score -= (n - 3) * 8;

    p.selected.forEach(c => {
      if (c.isJoker) score += 22;
      else {
        if (STRONG_KEYWORDS.some(k => c.text.includes(k))) score += 14;
        if (cardBlocked(c, activeFlaws)) score -= 50;
      }
    });

    score += rnd() * 14 - 7;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  return bestIdx;
}
