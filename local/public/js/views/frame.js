// N長1短ゲーム（1台で遊ぶ版）: 対戦中・ソロの画面の「上の固定の段」と「下の固定の段」。
//
// 画面は3段：上（上の帯＋回戦の帯＋テーマつきの短所）／真ん中（#app。ここだけスクロール）／下（その画面で押すボタン）。
// 上の帯は render.js の topbarHtml()。ここでは回戦の帯から下を作る。タイトル画面では null（どちらも出さない）。
import { esc } from "../shared/text.js";
import { state, MAX_ROUNDS } from "../state.js";
import { n, viewRoundStrip, viewFlaws, viewMultiFlaws, turnLimit, usableCount } from "./parts.js";
import { voteCandidates, multiShareText } from "../rules.js";
import * as UI from "../ui/parts.js";

const MULTI_PHASES = ["cover", "turn", "all_set", "reveal", "vote_cover", "vote", "tally", "final"];

function multiPhaseName() {
  const ph = state.phase;
  if (ph === "cover" || ph === "turn") return "長所を選ぶ：<strong>" + esc(state.players[state.turnIndex].name) + "</strong> の番";
  if (ph === "all_set") return state.ui.allSetNext === "tally" ? "投票：全員が投票しました" : "長所を選ぶ：全員が出しました";
  if (ph === "reveal") return "全員の回答";
  if (ph === "vote_cover" || ph === "vote") {
    const label = state.voting.isRunoff ? "決選投票" : "投票";
    return label + "：<strong>" + esc(state.players[state.voting.voterIndex].name) + "</strong> の1票";
  }
  if (ph === "tally") return "開票";
  return "全回戦が終わりました";   // オンライン版と同じ文
}

// 上の固定の段（回戦の帯＋テーマの行＋短所のカード。オンライン版と同じ並び）
export function viewGameTop() {
  const ph = state.phase;
  if (ph === "solo_turn" || ph === "solo_result") {
    const s = state.solo;
    return (
      viewRoundStrip({
        title: ph === "solo_turn" ? "長所を選ぶ" : "結果をシェア",
        sub: "／ソロ・1回きり",
        phase: ph === "solo_turn" ? "短所を許せる長所を手札から選んで提出" : "画像にして𝕏でシェアできます"
      }) +
      viewFlaws({
        visible: s.visibleFlaw,
        hidden: s.hiddenFlaw,
        revealed: s.hiddenRevealed,
        note: ph === "solo_turn" ? "提出後にオープン" : "下のボタンでオープン",
        pos: s.position
      })
    );
  }
  if (!MULTI_PHASES.includes(ph)) return null;
  // 最終結果は短所のカードを出さず、テーマの行まで（オンライン版と同じ）
  if (ph === "final") return viewRoundStrip({ round: MAX_ROUNDS + 1, phase: multiPhaseName() }) + UI.themeRow(state.position);
  return viewRoundStrip({ round: state.round, phase: multiPhaseName() }) + viewMultiFlaws();
}

function btn(action, label, cls = "", attrs = "") {
  return '<button type="button" class="btn ' + cls + '" data-action="' + action + '"' + attrs + ">" + label + "</button>";
}

// 下の固定の段（その画面で押すボタン）。無い画面は null
export function viewActionBar() {
  const ph = state.phase;
  if (ph === "solo_turn") {
    return UI.selectBar({ count: state.solo.selectedIndices.length, max: null, verb: "提出する", attrs: ' data-action="submit-solo"' });
  }
  if (ph === "solo_result") {
    const s = state.solo;
    const flip = s.hiddenFlaw && !s.hiddenRevealed;
    return (flip ? btn("reveal", "🃏 2つ目の短所をめくる", "crimson", s.revealing ? " disabled" : "") : "") +
      btn("start-solo", "別のお題で遊ぶ", flip ? "" : "primary bar-main");
  }
  if (ph === "cover") return btn("show-hand", esc(state.players[state.turnIndex].name) + " です。手札を見る", "primary bar-main");
  if (ph === "vote_cover") return btn("show-vote", esc(state.players[state.voting.voterIndex].name) + " です。投票する", "primary bar-main");
  if (ph === "all_set") return btn("all-set-next", state.ui.allSetNext === "tally" ? "開票する" : "全員の回答を見る（このあと投票）", "primary bar-main");
  if (ph === "turn") {
    const p = state.players[state.turnIndex];
    return UI.selectBar({ count: p.selectedIndices.length, max: turnLimit(p).max, pass: usableCount(p) === 0, attrs: ' data-action="submit-turn"' });
  }
  if (ph === "reveal") {
    // N長2短：短所②をめくる演出（multi.js の revealHiddenFlaw）が終わるまでは押せない表示
    if (state.setup.rule === "blackjack" && !state.flaws.revealed) return UI.barStatus("伏せられた短所②をオープンしています…");
    return btn("start-vote", voteCandidates(state.players).length <= 1 ? "結果へ進む（パスが多いため投票なし）" : "全員で多数決投票へ進む", "primary bar-main");
  }
  if (ph === "vote") {
    const sel = state.ui.voteSel;
    const ok = sel !== null && state.voting.candidates.includes(sel);
    return UI.voteButton(ok ? state.players[sel].name : null, ' data-action="cast-vote"');
  }
  if (ph === "tally") {
    const v = state.voting;
    if (!v.resolved) return btn("runoff", "決選投票を行う", "primary") + btn("tie-by-count", "原作ルール通り少ない枚数を勝者にする");
    const left = MAX_ROUNDS - state.round;
    return btn("next-round", state.round < MAX_ROUNDS ? "第" + n(state.round + 1) + "回戦へ進む（残り" + n(left) + "回戦）" : "最終結果を見る", "primary bar-main");
  }
  if (ph === "final") {
    // オンライン版と同じ並び：𝕏 で結果を共有＋もう一度（タイトルへ戻る・コピーは真ん中の段）
    return UI.shareLink(multiShareText(state.players, state.position)) + btn("start-multi", "もう一度遊ぶ", "primary bar-main");
  }
  return null;
}
