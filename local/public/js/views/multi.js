// N長1短ゲーム（1台で遊ぶ版）: 対戦モードの画面（交代のカバー・手札・プレゼン・投票・開票・最終結果）。
// 回戦・テーマ・短所は上の固定の段、押すボタンは下の固定の段（views/frame.js）。ここは真ん中（スクロールする段）だけ。
// ただし端末を渡すときのカバー（「〇〇 の番です」）は、今までどおりボタンを箱の中に置く。
import { esc } from "../shared/text.js";
import { state } from "../state.js";
import { anyContradiction, rankPlayers, winnersText, isPass } from "../rules.js";
import { n, screenHeading, turnLimit, usableCount, viewScoreStrip, viewHand, viewHandHead, viewHint, viewJokerPanel, viewPresCard, cardOf } from "./parts.js";
import { pickHintHtml } from "./solo.js";
import * as UI from "../ui/parts.js";

function activeFlaws() {
  return [state.flaws.visible, state.flaws.revealed ? state.flaws.hidden : null].filter(Boolean);
}

// 呼び名（「あなた」はそのまま、ほかは「〇〇 さん」）
export function honorific(name) {
  return name === "あなた" ? name : name + " さん";
}

// 端末を次の人に渡す画面（手札・投票を前の人に見られないように）。誰に渡すかを大きく出す。
// 押すボタン（「〇〇 です。手札を見る」）は下の固定の段（views/frame.js）
function viewHandoff(name, purpose) {
  const who = esc(honorific(name));
  const done = state.ui.handoffDone;
  return (
    '<div class="panel cover-box handoff">' +
      (done ? '<p class="handoff-done">✅ ' + esc(done) + "</p>" : "") +
      '<div class="handoff-icon" aria-hidden="true">📱</div>' +
      screenHeading("端末を" + (done ? "次の " : " ") + "<strong>" + who + "</strong> に渡してください", { cls: "cover-title" }) +
      '<p class="handoff-note">' + who + " 以外は画面を見ないでね</p>" +
      '<p class="handoff-note">' + who + " が受け取ったら、下のボタンを押して" + (purpose === "vote" ? "投票の画面を開きます" : "手札を表示") + "</p>" +
    "</div>"
  );
}

export function viewCover() {
  const p = state.players[state.turnIndex];
  return viewScoreStrip() + viewHandoff(p.name, "hand");
}

// 全員が出し終えた（投票し終えた）：端末をみんなが見える所に置く
export function viewAllSet() {
  const tally = state.ui.allSetNext === "tally";
  return (
    viewScoreStrip() +
    '<div class="panel cover-box handoff">' +
      '<div class="handoff-icon" aria-hidden="true">🙌</div>' +
      screenHeading(tally ? "全員投票しました" : "全員出しました", { cls: "cover-title" }) +
      '<p class="handoff-note">端末を<strong>みんなが見える所</strong>に置いてください</p>' +
      '<p class="handoff-note">' + (tally ? "下のボタンで開票します" : "下のボタンで全員の回答を開きます（このあと投票）") + "</p>" +
    "</div>"
  );
}

// 長所を選ぶ（オンライン版と同じ並び：ヒント → 参加者 → 手札の見出し → パスの知らせ → 手札 → JOKER）
export function viewTurn() {
  const p = state.players[state.turnIndex];
  const hasJoker = p.selectedIndices.some(i => p.hand[i].isJoker);
  return (
    viewHint("pick", pickHintHtml(state.position)) +
    viewScoreStrip() +
    viewHandHead("<strong>" + esc(p.name) + "</strong> の手札", turnLimit(p).text) +
    (usableCount(p) === 0 ? UI.passNote() : "") +
    viewHand(p.hand, p.selectedIndices, state.flaws.visible, "toggle-card", { max: turnLimit(p).max }) +
    (hasJoker ? viewJokerPanel("multi-joker-input", p.jokerText) : "")
  );
}

// 全員の回答（投票の前に、端末をみんなで見る。回答のカードは投票と同じ形）
export function viewReveal() {
  return (
    viewScoreStrip() +
    screenHeading("第" + n(state.round) + "回戦：全員の回答", { cls: "vote-question" }) +
    UI.voteList(state.players.map(p => viewPresCard(p, { contra: state.flaws.revealed && anyContradiction(p.selected, [state.flaws.hidden]) })).join(""), false)
  );
}

export function viewVoteCover() {
  const voter = state.players[state.voting.voterIndex];
  return viewHandoff(voter.name, "vote");
}

// 投票（オンライン版と同じ並び：ヒント → 問い → 誰の1票か → 回答（パスした人も同じ一覧に、選べない形で） → 参加者）
export function viewVote() {
  const voterIdx = state.voting.voterIndex;
  const voter = state.players[voterIdx];
  const flaws = activeFlaws();
  const picks = state.voting.candidates.map(idx => viewPresCard(state.players[idx], {
    contra: anyContradiction(state.players[idx].selected, flaws),
    vote: idx,
    isSelf: idx === voterIdx,
    selected: state.ui.voteSel === idx
  })).join("");
  const passed = state.voting.isRunoff ? "" : state.players.filter(p => isPass(p)).map(p => viewPresCard(p, { contra: false })).join("");
  return (
    viewHint("vote", UI.hintVoteHtml("決選投票か、枚数が少ない人の勝ち")) +
    UI.voteQuestion(state.position.name, ' tabindex="-1" data-screen-heading') +
    UI.voteSub(voter.name) +
    UI.voteList(picks + passed, true) +
    viewScoreStrip()
  );
}

export function viewTally() {
  const v = state.voting;
  const total = v.votes.length || 1;
  if (v.noVote) {
    // 候補が1人以下（ほかはパス）：投票はしていない
    return (
      UI.summaryBanner(v.summary) +
      UI.tallyPanel("◆ この回は投票なし",
        '<p class="muted">パス（出せるカードなし）の人は投票の候補に入りません。</p>' +
        UI.voteList(state.players.map(p => viewPresCard(p, { contra: false })).join(""), false),
        ' tabindex="-1" data-screen-heading')
    );
  }
  return (
    (v.resolved ? UI.summaryBanner(v.summary) : "") +
    UI.tallyPanel("◆ 開票結果（全" + n(v.votes.length) + "票）",
      v.candidates.map(idx => {
        const p = state.players[idx];
        const c = Number(v.counts[idx] || 0);
        return UI.tallyRow({ name: p.name, count: p.selected.length, votes: c, win: v.winnerIdx === idx, pct: Math.round((c / total) * 100), cards: p.selected.map(cardOf) });
      }).join("") +
      UI.tallyBreakdown(v.votes.map(x => ({ from: x.voterName, to: state.players[x.targetIdx].name }))),
      ' tabindex="-1" data-screen-heading') +
    (!v.resolved ? '<div class="panel"><div class="tie-summary" role="status">' + esc(v.summary) + "</div></div>" : "")
  );
}

// 最終結果（オンライン版と同じ並び：優勝 → 順位 → 余った手札 → タイトルへ。𝕏 の共有ともう一度は下の固定の段）
export function viewFinal() {
  return (
    UI.finalBanner(winnersText(state.players), ' tabindex="-1" data-screen-heading') +
    UI.rankGrid(rankPlayers(state.players).map(({ player: p, rank, isTop }) => ({ rank, name: p.name, score: p.score, top: isTop }))) +
    UI.leftoverPanel(state.players.map(p => ({ name: p.name, cards: p.hand.map(cardOf) }))) +
    '<div class="final-actions">' +
      '<button type="button" class="btn" data-action="copy-multi-text">結果テキストをコピー</button>' +
      '<button type="button" class="btn" data-action="go-title">タイトルに戻る</button>' +
    "</div>"
  );
}
