// N長1短ゲーム（1台で遊ぶ版）: 対戦中・ソロの画面の「上の固定の段」と「下の固定の段」。
//
// 画面は3段：上（上の帯＋回戦の帯＋テーマつきの短所）／真ん中（#app。ここだけスクロール）／下（その画面で押すボタン）。
// 上の帯は render.js の topbarHtml()。ここでは回戦の帯から下を作る。タイトル画面では null（どちらも出さない）。
import { esc } from "../shared/text.js";
import { state, MAX_ROUNDS } from "../state.js";
import { n, viewRoundStrip, viewFlaws, viewMultiFlaws, turnLimit, usableCount } from "./parts.js";
import { voteCandidates } from "../rules.js";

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
  return "最終結果";
}

// 上の固定の段（回戦の帯＋テーマつきの短所）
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
        revealing: s.revealing,
        revealAction: null,
        waitNote: ph === "solo_turn" ? "提出後にめくることができます" : "下のボタンでめくる",
        pos: s.position
      })
    );
  }
  if (!MULTI_PHASES.includes(ph)) return null;
  const round = ph === "final" ? MAX_ROUNDS + 1 : state.round;
  return viewRoundStrip({ round, phase: multiPhaseName() }) + (ph === "final" ? "" : viewMultiFlaws());
}

function btn(action, label, cls = "", attrs = "") {
  return '<button type="button" class="btn ' + cls + '" data-action="' + action + '"' + attrs + ">" + label + "</button>";
}

// 選んだ枚数（mockup.html の「選択中：N枚<br><small>少ないほど強い</small>」。対戦は「選択中：N / 最大M枚」）
function countPill(count, max = null) {
  return '<span class="pill">選択中：' + n(count) + (max === null ? "枚" : " / 最大" + n(max) + "枚") + "<br><small>少ないほど強い</small></span>";
}

// 下の固定の段（その画面で押すボタン）。無い画面は null
export function viewActionBar() {
  const ph = state.phase;
  if (ph === "solo_turn") {
    const c = state.solo.selectedIndices.length;
    return countPill(c) + btn("submit-solo", "この" + n(c) + "枚で提出する", "primary sticky-submit");
  }
  if (ph === "solo_result") {
    const s = state.solo;
    const flip = s.hiddenFlaw && !s.hiddenRevealed;
    return (flip ? btn("reveal", "🃏 2つ目の短所をめくる", "crimson", s.revealing ? " disabled" : "") : "") +
      btn("start-solo", "別のお題で遊ぶ", flip ? "" : "primary");
  }
  if (ph === "cover") return btn("show-hand", esc(state.players[state.turnIndex].name) + " です。手札を見る", "primary");
  if (ph === "vote_cover") return btn("show-vote", esc(state.players[state.voting.voterIndex].name) + " です。投票する", "primary");
  if (ph === "all_set") return btn("all-set-next", state.ui.allSetNext === "tally" ? "開票する" : "全員の回答を見る（このあと投票）", "primary");
  if (ph === "turn") {
    const p = state.players[state.turnIndex];
    if (usableCount(p) === 0) return '<span class="pill">出せるカードなし</span>' + btn("submit-turn", "パス（出せるカードなし）", "primary sticky-submit");
    const c = p.selectedIndices.length;
    return countPill(c, turnLimit(p).max) + btn("submit-turn", "この" + n(c) + "枚で決定する", "primary sticky-submit");
  }
  if (ph === "reveal") {
    const needFlip = state.setup.rule === "blackjack" && !state.flaws.revealed;
    return needFlip
      ? btn("reveal", "🃏 2つ目の短所をめくる", "crimson", state.flaws.revealing ? " disabled" : "")
      : btn("start-vote", voteCandidates(state.players).length <= 1 ? "結果へ進む（パスが多いため投票なし）" : "全員で多数決投票へ進む", "primary");
  }
  if (ph === "vote") {
    const sel = state.ui.voteSel;
    return sel === null || !state.voting.candidates.includes(sel)
      ? btn("cast-vote", "投票する回答をタップして選んでください", "primary", " disabled")
      : btn("cast-vote", esc(state.players[sel].name) + " に投票する", "primary");
  }
  if (ph === "tally") {
    const v = state.voting;
    if (!v.resolved) return btn("runoff", "決選投票を行う", "primary") + btn("tie-by-count", "原作ルール通り少ない枚数を勝者にする");
    const left = MAX_ROUNDS - state.round;
    return btn("next-round", state.round < MAX_ROUNDS ? "第" + n(state.round + 1) + "回戦へ進む（残り" + n(left) + "回戦）" : "最終結果を見る", "primary");
  }
  if (ph === "final") {
    return btn("start-multi", "もう一度遊ぶ", "primary") + btn("go-title", "タイトルに戻る");
  }
  return null;
}
