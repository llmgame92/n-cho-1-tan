// N長1短ゲーム（1台で遊ぶ版）: ゲームの決まり（DOM を使わない純粋な関数。online/test/local-rules.test.js で確かめる）。
import { isContradicting } from "./shared/cards.js";
import { cleanMultiline } from "./shared/text.js";
import { HAND_SIZE, MAX_ROUNDS, COMMENT_MAX_LEN } from "./state.js";

export function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

export function strengthCard(text) {
  return { text, isJoker: false };
}
export function jokerCard() {
  return { text: "", isJoker: true };
}

// 手札のカードが、短所の一覧と矛盾して選べないか（JOKER は自由に書くので矛盾しない）
export function cardBlocked(card, flaws) {
  return !card.isJoker && isContradicting(card.text, flaws);
}

// 出したカード（{text,isJoker}）のどれかが、短所の一覧と矛盾するか
export function anyContradiction(cards, flaws) {
  return cards.some(c => cardBlocked(c, flaws));
}

// ゲームを始めるのに要る枚数（1人10枚・短所は1回戦に1枚、N長2短は2枚）
export function deckRequirement(setup, mode) {
  const flawPerRound = setup.rule === "blackjack" ? 2 : 1;
  if (mode === "solo") return { flaws: flawPerRound, strengths: setup.soloJoker ? HAND_SIZE - 1 : HAND_SIZE };
  return { flaws: flawPerRound * MAX_ROUNDS, strengths: (setup.multiJoker ? HAND_SIZE - 1 : HAND_SIZE) * setup.playerCount };
}

// 足りなければ「デッキが足りません（…）」の文、足りていれば ""
export function deckShortage(setup, mode, counts) {
  const need = deckRequirement(setup, mode);
  const msgs = [];
  if (counts.flaws < need.flaws) msgs.push("短所があと" + (need.flaws - counts.flaws) + "枚");
  if (counts.strengths < need.strengths) msgs.push("長所があと" + (need.strengths - counts.strengths) + "枚");
  return msgs.length ? "デッキが足りません（" + msgs.join("・") + "必要です）" : "";
}

// プレイヤー名の既定値。人間は P1 が「あなた」、ほかは「プレイヤーN」。
// CPU は「CPU A〜D」のうち、ほかの席で使っていない最初のもの（P1 を CPU にしても「あなた」のままにしない）。
export function defaultPlayerName(i, isAI, players = []) {
  if (!isAI) return i === 0 ? "あなた" : "プレイヤー" + (i + 1);
  const used = new Set(players.filter((_, k) => k !== i).map(p => p.name));
  for (const c of "ABCD") if (!used.has("CPU " + c)) return "CPU " + c;
  return "CPU";
}

export function isDefaultName(name, i, players) {
  const n = String(name || "").trim();
  if (!n || n === "あなた" || n === "プレイヤー" + (i + 1)) return true;
  if (/^CPU( [A-D])?$/.test(n)) return true;
  return n === defaultPlayerName(i, players[i] && players[i].isAI, players);
}

// ハッシュタグに入れられる文字（文字・数字・結合文字・_）だけを残す。「、」「。」や記号でタグが切れないように
export function hashtagPart(str, max = 18) {
  return Array.from(String(str == null ? "" : str).replace(/[^\p{L}\p{M}\p{N}_]/gu, "")).slice(0, max).join("");
}

export function soloThemeTag(solo) {
  return "#N長1短_" + hashtagPart(solo.position.name) + "_" + hashtagPart(solo.visibleFlaw);
}

// ソロの投稿文に入れるコメント（改行は残し、見えない文字などは cleanText と同じく掃除する）
export function soloComment(solo) {
  return cleanMultiline(solo.comment, COMMENT_MAX_LEN);
}

export function soloShareText(solo) {
  const lines = ["【N長1短ゲーム】", "ポジション：" + solo.position.name, "短所：" + solo.visibleFlaw];
  if (solo.hiddenFlaw && solo.hiddenRevealed) lines.push("短所②：" + solo.hiddenFlaw);
  lines.push("出した長所（" + solo.selectedCards.length + "枚）：");
  solo.selectedCards.forEach(c => lines.push("・" + (c.isJoker ? "[JOKER] " : "") + c.text));
  const comment = soloComment(solo);
  if (comment) lines.push("「" + comment + "」");
  lines.push("#N長1短ゲーム " + soloThemeTag(solo));
  return lines.join("\n");
}

// 最終結果の順位。同点は同じ順位（1位・1位・3位 のように数える）
export function rankPlayers(players) {
  const sorted = players.slice().sort((a, b) => b.score - a.score);
  const top = sorted.length ? sorted[0].score : 0;
  return sorted.map(p => ({ player: p, rank: 1 + sorted.filter(q => q.score > p.score).length, isTop: p.score === top }));
}

export function winnersText(players) {
  const max = Math.max(...players.map(p => p.score));
  return players.filter(p => p.score === max).map(p => p.name).join("・");
}

export function multiShareText(players, position) {
  const scoreLines = players.map(p => p.name + "：" + p.score + "pt").join(" / ");
  return "【N長1短ゲーム 3回戦結果】\nポジション：" + position.name + "\n優勝：" + winnersText(players) + "\nスコア：" + scoreLines + "\n#N長1短ゲーム";
}

// 投票を数える。候補にない投票先は数えない
export function countVotes(candidates, votes) {
  const counts = {};
  candidates.forEach(c => { counts[c] = 0; });
  votes.forEach(v => { if (counts[v.targetIdx] !== undefined) counts[v.targetIdx] += 1; });
  const max = Math.max(...candidates.map(c => counts[c]));
  return { counts, max, tops: candidates.filter(c => counts[c] === max) };
}

// 同票を「出した枚数が少ない人」で決める。winners が1人なら勝者、2人以上なら引き分け。
// パス（出したカードが無い人）は投票の候補に入らないが、念のためここでも外す（0枚が「一番少ない」にならないように）
export function tieBreakByCardCount(tied, players) {
  const live = tied.filter(i => !isPass(players[i]));
  if (!live.length) return { minLen: 0, winners: [] };
  const minLen = Math.min(...live.map(i => players[i].selected.length));
  return { minLen, winners: live.filter(i => players[i].selected.length === minLen) };
}

// 対戦で1回に出せる枚数の上限：手札の枚数 −（残りの回戦の数 − 1）。残りの回戦の数は今の回を含む。
// 残りの回戦に1枚ずつは残す決まり（第1回戦・手札10枚なら8枚まで、最終回戦は手札すべて）。最低でも1枚
export function maxPlayable(handSize, roundsLeft) {
  const hand = Math.max(0, Math.floor(Number(handSize)) || 0);
  const left = Math.max(1, Math.floor(Number(roundsLeft)) || 1);
  return Math.max(1, hand - (left - 1));
}

// 上限の説明（「あと2回戦あるので、今回は8枚まで」。最終回戦は「最終回戦なので、今回は手札すべて（N枚）まで」）
export function maxPlayableText(handSize, roundsLeft) {
  const max = maxPlayable(handSize, roundsLeft);
  return roundsLeft > 1
    ? "あと" + (roundsLeft - 1) + "回戦あるので、今回は" + max + "枚まで"
    : "最終回戦なので、今回は手札すべて（" + max + "枚）まで";
}

// パス（出せるカードが1枚も無かった人。出したカードが0枚）
export function isPass(player) {
  return !player || !player.selected || player.selected.length === 0;
}

// 投票の候補（パスした人は外す。パスした人も投票はできる）
export function voteCandidates(players) {
  return players.map((_, i) => i).filter(i => !isPass(players[i]));
}
