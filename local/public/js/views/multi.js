// N長1短ゲーム（1台で遊ぶ版）: 対戦モードの画面（交代のカバー・手札・プレゼン・投票・開票・最終結果）。
// 回戦・テーマ・短所は上の固定の段、押すボタンは下の固定の段（views/frame.js）。ここは真ん中（スクロールする段）だけ。
// ただし端末を渡すときのカバー（「〇〇 の番です」）は、今までどおりボタンを箱の中に置く。
import { esc } from "../shared/text.js";
import { state } from "../state.js";
import { anyContradiction, rankPlayers, winnersText, multiShareText, isPass } from "../rules.js";
import { n, screenHeading, themeAs, turnLimit, usableCount, viewScoreStrip, viewHand, viewHandBar, viewHint, viewJokerPanel, viewPresCard } from "./parts.js";
import { pickHintHtml } from "./solo.js";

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

export function viewTurn() {
  const p = state.players[state.turnIndex];
  const hasJoker = p.selectedIndices.some(i => p.hand[i].isJoker);
  return (
    viewHint("pick", pickHintHtml(state.position)) +
    viewScoreStrip() +
    viewHandBar(
      screenHeading("<strong>" + esc(p.name) + "</strong> の手札", { cls: "panel-bar-text" }) +
      '<span class="limit-note">' + esc(turnLimit(p).text) + "</span>"
    ) +
    (usableCount(p) === 0
      ? '<div class="panel panel-note pass-panel" role="note">出せるカードがありません（どれも短所と矛盾します）。この回は<strong>パス（出せるカードなし）</strong>です。下のボタンで次へ進みます。</div>'
      : "") +
    viewHand(p.hand, p.selectedIndices, state.flaws.visible, "toggle-card", { max: turnLimit(p).max }) +
    (hasJoker ? viewJokerPanel("multi-joker-input", p.jokerText) : "")
  );
}

export function viewReveal() {
  return (
    viewScoreStrip() +
    screenHeading("第" + n(state.round) + "回戦：全員の回答") +
    '<div class="pres-grid">' +
      state.players.map(p => viewPresCard(p, { contra: state.flaws.revealed && anyContradiction(p.selected, [state.flaws.hidden]) })).join("") +
    "</div>"
  );
}

export function viewVoteCover() {
  const voter = state.players[state.voting.voterIndex];
  return viewHandoff(voter.name, "vote");
}

export function viewVote() {
  const voterIdx = state.voting.voterIndex;
  const voter = state.players[voterIdx];
  const flaws = activeFlaws();
  return (
    viewHint("vote", "一番「許せる」と思った人に1票。<b>自分にも入れられます。</b>同票なら決選投票か、枚数が少ない人の勝ち。") +
    screenHeading("どれが一番「" + esc(themeAs(state.position)) + "」許せる？", { cls: "vote-question" }) +
    '<p class="muted vote-sub"><strong>' + esc(voter.name) + "</strong> の1票：回答をタップして選び、下のボタンで投票します。</p>" +
    '<div class="pres-grid" role="radiogroup" aria-label="投票する回答">' +
      state.voting.candidates.map(idx => viewPresCard(state.players[idx], {
        contra: anyContradiction(state.players[idx].selected, flaws),
        vote: idx,
        isSelf: idx === voterIdx,
        selected: state.ui.voteSel === idx
      })).join("") +
    "</div>" +
    viewPassList()
  );
}

// 投票の画面：パス（出せるカードなし）の人は候補の外に「パス」として並べる（選べない）
function viewPassList() {
  if (state.voting.isRunoff) return "";
  const passed = state.players.filter(p => isPass(p));
  if (!passed.length) return "";
  return (
    '<div class="pres-grid pass-list" role="group" aria-label="パスした人（投票の候補外）">' +
      passed.map(p => viewPresCard(p, { contra: false })).join("") +
    "</div>"
  );
}

export function viewTally() {
  const v = state.voting;
  const total = v.votes.length || 1;
  if (v.noVote) {
    // 候補が1人以下（ほかはパス）：投票はしていない
    return (
      '<div class="brass-banner" role="status">' + esc(v.summary) + "</div>" +
      '<div class="panel">' +
        screenHeading("◆ この回は投票なし", { cls: "panel-title" }) +
        '<p class="muted">パス（出せるカードなし）の人は投票の候補に入りません。</p>' +
        '<div class="pres-grid">' + state.players.map(p => viewPresCard(p, { contra: false })).join("") + "</div>" +
      "</div>"
    );
  }
  return (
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

    (!v.resolved ? '<div class="panel"><div class="tie-summary" role="status">' + esc(v.summary) + "</div></div>" : "")
  );
}

export function viewFinal() {
  const ranked = rankPlayers(state.players);
  const shareText = multiShareText(state.players, state.position);
  return (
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
      "</div>" +
    "</div>"
  );
}

