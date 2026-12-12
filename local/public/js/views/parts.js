// N長1短ゲーム（1台で遊ぶ版）: ソロと対戦で共通の画面部品。
// HTML の文字列を返すだけ。人が入れた文・カードの文はすべて esc() を通し、数は Number() を通してから入れる。
// ボタンには onclick を書かず、data-action（と data-index など）を付ける。押したときの処理は main.js が受ける。
import { esc } from "../shared/text.js";
import { cardBlocked } from "../rules.js";
import { state, MAX_ROUNDS } from "../state.js";

export const n = v => String(Number(v));

// 画面ごとの見出し（読み上げで今どの画面かが分かるように。画面が変わると、ここにフォーカスを移す）
export function screenHeading(text, { tag = "h2", cls = "sr-only" } = {}) {
  return "<" + tag + ' class="' + cls + '" tabindex="-1" data-screen-heading>' + text + "</" + tag + ">";
}

export function viewPositionBanner(pos) {
  return (
    '<section class="position-banner ' + esc(pos.cls) + '" aria-label="ポジション">' +
      '<div class="position-icon" aria-hidden="true">' + esc(pos.icon) + "</div>" +
      '<div class="position-body">' +
        '<div class="position-kicker">POSITION / 許容ライン</div>' +
        '<div class="position-name">' + esc(pos.name) + "</div>" +
        '<div class="position-sub">' + esc(pos.desc) + "</div>" +
      "</div>" +
    "</section>"
  );
}

export function viewScoreStrip() {
  return (
    '<ul class="score-strip" aria-label="得点">' +
      state.players.map((p, i) => {
        const isActive = (state.phase === "turn" || state.phase === "cover") && state.turnIndex === i;
        return (
          '<li class="score-chip' + (isActive ? " active" : "") + '"' + (isActive ? ' aria-current="true"' : "") + ">" +
            "<span><strong>" + esc(p.name) + '</strong> <span class="muted">(' + n(p.hand.length) + "枚)</span></span>" +
            '<strong class="score-pt">' + n(p.score) + "pt</strong>" +
          "</li>"
        );
      }).join("") +
    "</ul>"
  );
}

// 短所の欄（ソロ・対戦で共通）。
// N長2短の2つ目の短所は、めくるまでは HTML に入れない（裏面の文が DOM・選択・読み上げから見えないように）。
//   f.visible   表の短所
//   f.hidden    2つ目の短所（N長2短でなければ null）
//   f.revealed  めくったか
//   f.revealing めくっている途中（0.75秒の溜め）
//   f.revealAction  めくるボタンを出すときの data-action（出さないときは null）
//   f.waitNote  ボタンを出さないときの説明
export function viewFlaws(f) {
  const isBJ = f.hidden != null;
  let html =
    '<div class="flaw-grid">' +
      '<div class="flaw-card">' +
        '<div class="flaw-kicker">短所 ' + (isBJ ? "①" : "") + "</div>" +
        '<div class="flaw-text">' + esc(f.visible) + "</div>" +
      "</div>";
  if (isBJ) {
    const animate = f.revealed && state.ui.flipPending;
    html +=
      '<div class="flip-wrap' + (f.revealing ? " suspense" : "") + '">' +
        '<div class="flip-inner' + (f.revealed && !animate ? " flipped" : "") + '"' + (animate ? " data-flip-pending" : "") + ">" +
          '<div class="flip-face flip-front"' + (f.revealed ? ' aria-hidden="true"' : "") + ">" +
            '<div class="flip-label">◆ 短所 ②（裏向き） ◆</div>' +
            (f.revealed
              ? ""
              : f.revealAction
                ? '<button type="button" class="btn crimson flip-btn" data-action="' + esc(f.revealAction) + '"' + (f.revealing ? " disabled" : "") + ">🃏 2つ目の短所をめくる</button>"
                : '<div class="flip-note">' + esc(f.waitNote) + "</div>") +
          "</div>" +
          (f.revealed
            ? '<div class="flip-face flip-back">' +
                '<div class="flaw-kicker">短所 ②（オープン）</div>' +
                '<div class="flaw-text">' + esc(f.hidden) + "</div>" +
              "</div>"
            : "") +
        "</div>" +
      "</div>";
  }
  return html + "</div>";
}

// 対戦の短所の欄（state.flaws から）
export function viewMultiFlaws(revealAction) {
  return viewFlaws({
    visible: state.flaws.visible,
    hidden: state.setup.rule === "blackjack" ? state.flaws.hidden : null,
    revealed: state.flaws.revealed,
    revealing: state.flaws.revealing,
    revealAction,
    waitNote: "全員の提出後にオープン"
  });
}

// 手札（ソロ・対戦で共通）。hand は { text, isJoker } の配列
export function viewHand(hand, selectedIndices, flaw, action) {
  return (
    '<div class="hand-grid">' +
      hand.map((card, i) => {
        const order = selectedIndices.indexOf(i);
        const isSel = order >= 0;
        const isBlk = cardBlocked(card, [flaw]);
        return (
          '<button type="button" class="card-btn' + (card.isJoker ? " joker" : "") + (isSel ? " selected" : "") + (isBlk ? " blocked" : "") + '"' +
            ' data-action="' + esc(action) + '" data-index="' + n(i) + '" aria-pressed="' + (isSel ? "true" : "false") + '"' +
            (isBlk ? ' aria-disabled="true"' : "") + ">" +
            '<span class="card-top">' +
              "<span>" + (card.isJoker ? "👑 JOKER" : "長所") + "</span>" +
              (isSel ? '<span class="order-badge"><span class="sr-only">選んだ順：</span>' + n(order + 1) + "</span>" : "") +
            "</span>" +
            '<span class="card-text">' + (card.isJoker ? "自由入力の切り札" : esc(card.text)) + "</span>" +
            (isBlk ? '<span class="contra-stamp">矛盾NG</span>' : "") +
          "</button>"
        );
      }).join("") +
    "</div>"
  );
}

// 手札の上の帯（「手札10枚から…」・選択中の枚数）
export function viewHandBar(headingHtml, count) {
  return (
    '<div class="panel panel-bar">' +
      headingHtml +
      '<span class="pill">選択中：' + n(count) + "枚</span>" +
    "</div>"
  );
}

// JOKER の文を入れる欄
export function viewJokerPanel(inputId, value) {
  return (
    '<div class="panel panel-joker">' +
      '<div class="joker-head">' +
        '<label class="setting-label joker-label" for="' + esc(inputId) + '">👑 JOKER：オリジナル長所を入力</label>' +
        '<button type="button" class="btn subtle" data-action="summon-joker">🎲 切り札アイデアを召喚</button>' +
      "</div>" +
      '<input id="' + esc(inputId) + '" type="text" maxlength="40" autocomplete="off" data-action="joker-text" value="' + esc(value) + '" placeholder="例：短所すら愛嬌に見える圧倒的な人柄" />' +
    "</div>"
  );
}

// 出したカードの一覧（チップ）
export function viewChips(cards, extraClass = "") {
  return (
    '<div class="chip-list' + (extraClass ? " " + extraClass : "") + '">' +
      (cards.length ? "" : '<span class="muted-dark">カードなし</span>') +
      cards.map(c => '<span class="chip' + (c.isJoker ? " joker" : "") + '">' + (c.isJoker ? "👑 " : "") + esc(c.text) + "</span>").join("") +
    "</div>"
  );
}

// 対戦の回答カード（プレゼン一覧・投票で共通）。vote を渡すと投票できるカードになる
export function viewPresCard(p, { contra, vote = null, isSelf = false }) {
  const body =
    "<div>" +
      '<div class="pres-head">' +
        '<strong class="pres-name">' + esc(p.name) + (isSelf ? ' <span class="muted">（自分）</span>' : "") + "</strong>" +
        '<span class="pill ivory">' + n(p.selected.length) + "枚</span>" +
      "</div>" +
      viewChips(p.selected) +
      (contra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : "") +
    "</div>";
  if (vote === null) return '<div class="pres-card">' + body + "</div>";
  return (
    '<div class="pres-card votable" data-action="vote" data-index="' + n(vote) + '">' +
      body +
      '<button type="button" class="btn primary block vote-btn" data-action="vote" data-index="' + n(vote) + '">' + esc(p.name) + " に投票する</button>" +
    "</div>"
  );
}

export function roundsLeft() {
  return MAX_ROUNDS - state.round + 1;
}
