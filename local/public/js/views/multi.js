// N長1短ゲーム（1台で遊ぶ版）: 対戦モードの画面（交代のカバー・手札・プレゼン・投票・開票・最終結果）。
import { esc } from "../shared/text.js";
import { state, MAX_ROUNDS } from "../state.js";
import { anyContradiction, rankPlayers, winnersText, multiShareText } from "../rules.js";
import { n, screenHeading, roundsLeft, viewPositionBanner, viewScoreStrip, viewMultiFlaws, viewHand, viewHandBar, viewJokerPanel, viewPresCard } from "./parts.js";

function activeFlaws() {
  return [state.flaws.visible, state.flaws.revealed ? state.flaws.hidden : null].filter(Boolean);
}

// 端末を次の人に渡すときのカバー（手札・投票を前の人に見られないように）
function viewCoverBox(emblem, title, action, label) {
  return (
    '<div class="panel cover-box">' +
      '<div class="hero-emblem">◆ ' + emblem + " ◆</div>" +
      screenHeading(title, { cls: "cover-title" }) +
      '<button type="button" class="btn primary" data-action="' + action + '">' + label + "</button>" +
    "</div>"
  );
}

export function viewCover() {
  const p = state.players[state.turnIndex];
  return (
    viewPositionBanner(state.position) +
    viewScoreStrip() +
    viewCoverBox("NEXT PLAYER", esc(p.name) + " の番です", "show-hand", "タップして手札を表示")
  );
}

export function viewTurn() {
  const p = state.players[state.turnIndex];
  const hasJoker = p.selectedIndices.some(i => p.hand[i].isJoker);
  return (
    viewPositionBanner(state.position) +
    viewScoreStrip() +
    viewMultiFlaws(null) +
    viewHandBar(
      screenHeading("<strong>" + esc(p.name) + '</strong> の手札 <span class="muted">（残り' + n(roundsLeft()) + "回戦で配分）</span>", { cls: "panel-bar-text" }),
      p.selectedIndices.length
    ) +
    viewHand(p.hand, p.selectedIndices, state.flaws.visible, "toggle-card") +
    (hasJoker ? viewJokerPanel("multi-joker-input", p.jokerText) : "")
  );
}

export function viewReveal() {
  const needFlip = state.setup.rule === "blackjack" && !state.flaws.revealed;
  return (
    viewPositionBanner(state.position) +
    viewScoreStrip() +
    screenHeading("第" + n(state.round) + "回戦：全員の回答") +
    viewMultiFlaws("reveal") +
    '<div class="pres-grid">' +
      state.players.map(p => viewPresCard(p, { contra: state.flaws.revealed && anyContradiction(p.selected, [state.flaws.hidden]) })).join("") +
    "</div>" +
    (needFlip
      ? '<button type="button" class="btn crimson block" data-action="reveal"' + (state.flaws.revealing ? " disabled" : "") + ">🃏 2つ目の短所をめくる</button>"
      : '<button type="button" class="btn primary block" data-action="start-vote">全員で多数決投票へ進む</button>')
  );
}

export function viewVoteCover() {
  const voter = state.players[state.voting.voterIndex];
  return (
    viewPositionBanner(state.position) +
    viewCoverBox(state.voting.isRunoff ? "決選投票" : "多数決投票", esc(voter.name) + " の投票です", "show-vote", "タップして投票画面を開く")
  );
}

export function viewVote() {
  const voterIdx = state.voting.voterIndex;
  const voter = state.players[voterIdx];
  const flaws = activeFlaws();
  return (
    viewPositionBanner(state.position) +
    viewMultiFlaws(null) +
    '<div class="panel panel-note">' +
      screenHeading("<strong>" + esc(voter.name) + "</strong> の1票：一番「これなら許せる」と思う回答をタップしてください。", { cls: "panel-bar-text" }) +
    "</div>" +
    '<div class="pres-grid">' +
      state.voting.candidates.map(idx => viewPresCard(state.players[idx], {
        contra: anyContradiction(state.players[idx].selected, flaws),
        vote: idx,
        isSelf: idx === voterIdx
      })).join("") +
    "</div>"
  );
}

export function viewTally() {
  const v = state.voting;
  const total = v.votes.length || 1;
  return (
    viewPositionBanner(state.position) +
    viewMultiFlaws(null) +
    (v.resolved ? '<div class="brass-banner" role="status">' + esc(v.summary) + "</div>" : "") +

    '<div class="panel">' +
      screenHeading("◆ 開票結果（全" + n(total) + "票）", { cls: "panel-title" }) +
      v.candidates.map(idx => {
        const p = state.players[idx];
        const c = Number(v.counts[idx] || 0);
        const pct = Math.round((c / total) * 100);
        const isWin = v.winnerIdx === idx;
        return (
          '<div class="tally-row' + (isWin ? " win" : "") + '">' +
            '<div class="tally-head">' +
              "<span>" + (isWin ? "👑 " : "") + "<strong>" + esc(p.name) + '</strong> <span class="muted">（' + n(p.selected.length) + "枚）</span></span>" +
              '<strong class="gold-strong">' + n(c) + "票</strong>" +
            "</div>" +
            '<div class="bar-track" aria-hidden="true"><div class="bar-fill" data-pct="' + n(pct) + '"></div></div>' +
          "</div>"
        );
      }).join("") +

      '<div class="tally-breakdown">' +
        '<div class="setting-label">投票内訳</div>' +
        '<ul class="vote-list">' +
          v.votes.map(x => (
            '<li class="vote-item">' + esc(x.voterName) + ' → <strong class="gold-strong">' + esc(state.players[x.targetIdx].name) + "</strong></li>"
          )).join("") +
        "</ul>" +
      "</div>" +
    "</div>" +

    '<div class="panel">' +
      (!v.resolved
        ? '<div class="tie-summary" role="status">' + esc(v.summary) + "</div>" +
          '<div class="btn-grid">' +
            '<button type="button" class="btn primary" data-action="runoff">決選投票を行う</button>' +
            '<button type="button" class="btn" data-action="tie-by-count">原作ルール通り少ない枚数を勝者にする</button>' +
          "</div>"
        : '<button type="button" class="btn primary block" data-action="next-round">' +
            (state.round < MAX_ROUNDS ? "第" + n(state.round + 1) + "回戦へ進む" : "最終結果を見る") +
          "</button>") +
    "</div>"
  );
}

export function viewFinal() {
  const ranked = rankPlayers(state.players);
  const shareText = multiShareText(state.players, state.position);
  return (
    viewPositionBanner(state.position) +
    screenHeading("👑 総合優勝：" + esc(winnersText(state.players)) + " 👑", { cls: "brass-banner big" }) +

    '<div class="panel">' +
      '<ol class="rank-grid" aria-label="順位">' +
        ranked.map(({ player: p, rank, isTop }) => (
          '<li class="pres-card rank-card' + (isTop ? " winner-glow" : "") + '">' +
            '<div class="muted-dark rank-label">' + (isTop ? "👑 " : "") + n(rank) + "位</div>" +
            '<div class="rank-name">' + esc(p.name) + "</div>" +
            '<div class="rank-score">' + n(p.score) + "pt</div>" +
          "</li>"
        )).join("") +
      "</ol>" +
    "</div>" +

    '<div class="panel">' +
      '<h3 class="panel-subtitle">◆ 余った手札で誕生した謎の人物像</h3>' +
      '<p class="muted leftover-note">3回戦で使われずに残った長所を合体させた人物</p>' +
      '<div class="pres-grid leftover-grid">' +
        state.players.map(p => (
          '<div class="pres-card leftover">' +
            '<div class="leftover-title">' + esc(p.name) + " の余り手札（" + n(p.hand.length) + "枚）</div>" +
            (p.hand.length === 0
              ? '<div class="muted-dark">すべて使い切りました！</div>'
              : '<div class="chip-list">' + p.hand.map(c => '<span class="chip' + (c.isJoker ? " joker" : "") + '">' + (c.isJoker ? "👑 未使用JOKER" : esc(c.text)) + "</span>").join("") + "</div>") +
          "</div>"
        )).join("") +
      "</div>" +
    "</div>" +

    '<div class="panel">' +
      '<div class="btn-grid">' +
        '<a class="btn primary" target="_blank" rel="noopener noreferrer" href="' + esc("https://twitter.com/intent/tweet?text=" + encodeURIComponent(shareText)) + '">𝕏 に結果を投稿</a>' +
        '<button type="button" class="btn" data-action="copy-multi-text">結果テキストをコピー</button>' +
        '<button type="button" class="btn navy" data-action="start-multi">もう一度遊ぶ</button>' +
        '<button type="button" class="btn" data-action="go-title">タイトルに戻る</button>' +
      "</div>" +
    "</div>"
  );
}

