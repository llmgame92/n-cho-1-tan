// N長1短ゲーム（1台で遊ぶ版）: ソロと対戦で共通の画面部品。
// HTML の文字列を返すだけ。人が入れた文・カードの文はすべて esc() を通し、数は Number() を通してから入れる。
// ボタンには onclick を書かず、data-action（と data-index など）を付ける。押したときの処理は main.js が受ける。
import { esc } from "../shared/text.js";
import { cardBlocked, maxPlayable, maxPlayableText } from "../rules.js";
import { state, MAX_ROUNDS } from "../state.js";
import { saveHintSeen } from "../storage.js";

export const n = v => String(Number(v));

// 画面ごとの見出し（読み上げで今どの画面かが分かるように。画面が変わると、ここにフォーカスを移す）
export function screenHeading(text, { tag = "h2", cls = "sr-only" } = {}) {
  return "<" + tag + ' class="' + cls + '" tabindex="-1" data-screen-heading>' + text + "</" + tag + ">";
}

// テーマ（ポジション）を「〇〇として」の形にする（問い・カットインの文に使う）
export function themeAs(pos) {
  return pos.name + "として";
}

// 短所のカードにつけるテーマの札
export function themeChip(pos) {
  return '<span class="theme-chip">' + esc(pos.icon) + " テーマ：" + esc(pos.name) + "</span>";
}

// 上の固定の段：回戦の帯。
//   対戦：「第N回戦／全3回戦」＋3つの目盛り＋今の段
//   ソロ：1回きりなので、回戦の代わりに今の段を大きく出す（round を渡さない）
//   o.title  大きく出す文（対戦では省く）
//   o.phase  今の段（「長所を選ぶ」など）
//   o.round  対戦の今の回戦（終わった後は MAX_ROUNDS + 1）
export function viewRoundStrip(o) {
  const multi = o.round != null;
  let dots = "";
  if (multi) {
    for (let i = 1; i <= MAX_ROUNDS; i++) {
      const cls = i < o.round ? "done" : i === o.round ? "on" : "";
      dots += "<i" + (cls ? ' class="' + cls + '"' : "") + "></i>";
    }
  }
  const big = multi
    ? (o.round > MAX_ROUNDS
        ? "全" + n(MAX_ROUNDS) + "回戦<small>／終了</small>"
        : "第" + n(o.round) + "回戦<small>／全" + n(MAX_ROUNDS) + "回戦</small>")
    : esc(o.title) + (o.sub ? "<small>" + esc(o.sub) + "</small>" : "");
  return (
    '<div class="round-strip">' +
      "<div>" +
        '<div class="round-now">' + big + "</div>" +
        (o.phase ? '<div class="phase-name">' + o.phase + "</div>" : "") +
      "</div>" +
      (multi
        ? '<div class="round-dots" role="img" aria-label="全' + n(MAX_ROUNDS) + "回戦のうち" + (o.round > MAX_ROUNDS ? "すべて終了" : "第" + n(o.round) + "回戦") + '">' + dots + "</div>"
        : "") +
    "</div>"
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
//   f.pos       テーマ（渡すと、1枚目の短所のカードに「テーマ：〇〇」の札をつける）
// 上の固定の段に置く小さな形（mockup.html の flaw-compact）。N長2短の2つ目（めくる札）は今までの形のまま並べる
export function viewFlaws(f) {
  const isBJ = f.hidden != null;
  let html =
    '<div class="flaw-grid flaw-row' + (isBJ ? " two" : "") + '">' +
      '<div class="flaw-compact">' +
        (f.pos ? themeChip(f.pos) : "") +
        '<span class="flaw-kicker">短所' + (isBJ ? " ①" : "") + "</span>" +
        '<span class="flaw-text">' + esc(f.visible) + "</span>" +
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

// 対戦の短所の欄（state.flaws から。上の固定の段に置く。めくるボタンは下の固定の段にあるので、札の中には出さない）
export function viewMultiFlaws() {
  return viewFlaws({
    visible: state.flaws.visible,
    hidden: state.setup.rule === "blackjack" ? state.flaws.hidden : null,
    revealed: state.flaws.revealed,
    revealing: state.flaws.revealing,
    revealAction: null,
    waitNote: state.phase === "reveal" ? "下のボタンでめくる" : "全員の提出後にオープン",
    pos: state.position
  });
}

// 手札（ソロ・対戦で共通）。hand は { text, isJoker } の配列
// max：1回に出せる枚数の上限（対戦）。達したら、選んでいないカードは押せない見た目にする（押すとトースト）
export function viewHand(hand, selectedIndices, flaw, action, { max = null } = {}) {
  const full = max !== null && selectedIndices.length >= max;
  return (
    '<div class="hand-grid">' +
      hand.map((card, i) => {
        const order = selectedIndices.indexOf(i);
        const isSel = order >= 0;
        const isBlk = cardBlocked(card, [flaw]);
        const capped = full && !isSel && !isBlk;
        return (
          '<button type="button" class="card-btn' + (card.isJoker ? " joker" : "") + (isSel ? " selected" : "") + (isBlk ? " blocked" : "") + (capped ? " capped" : "") + '"' +
            ' data-action="' + esc(action) + '" data-index="' + n(i) + '" aria-pressed="' + (isSel ? "true" : "false") + '"' +
            (isBlk || capped ? ' aria-disabled="true"' : "") + ">" +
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

// 手札の上の帯（「手札10枚から…」など。選んだ枚数は下の固定の段に出す）
export function viewHandBar(headingHtml) {
  return '<div class="panel panel-bar">' + headingHtml + "</div>";
}

// 初回だけのヒント。name ごとに、初めて出た画面でだけ出す（同じ画面の描き直しでは出し続ける。× で消える）
export function viewHint(name, html) {
  const ui = state.ui;
  if (ui.hintScreen[name] !== ui.screenSeq) {
    if (ui.hintsSeen.has(name)) return "";
    ui.hintsSeen.add(name);
    saveHintSeen(name);
    ui.hintScreen[name] = ui.screenSeq;
  }
  return (
    '<div class="coach" role="note" aria-label="はじめての人へのヒント">' +
      '<button type="button" class="x" data-action="close-hint" data-value="' + esc(name) + '" aria-label="ヒントを閉じる">×</button>' +
      "<b>やること：</b>" + html +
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
export function viewChips(cards, extraClass = "", tag = "div") {
  return (
    "<" + tag + ' class="chip-list' + (extraClass ? " " + extraClass : "") + '">' +
      (cards.length ? "" : '<span class="muted-dark">カードなし</span>') +
      cards.map(c => '<span class="chip' + (c.isJoker ? " joker" : "") + '">' + (c.isJoker ? "👑 " : "") + esc(c.text) + "</span>").join("") +
    "</" + tag + ">"
  );
}

// 対戦の回答カード（プレゼン一覧・投票で共通）。
// vote を渡すと、投票で選ぶカード（role="radio"）になる。選んだ後、下の固定のボタンで投票する
export function viewPresCard(p, { contra, vote = null, isSelf = false, selected = false }) {
  if (vote === null) {
    const pass = p.selected.length === 0;
    return (
      '<div class="pres-card' + (pass ? " pass" : "") + '"><div>' +
        '<div class="pres-head">' +
          '<strong class="pres-name">' + esc(p.name) + "</strong>" +
          '<span class="pill ivory">' + (pass ? "パス" : n(p.selected.length) + "枚") + "</span>" +
        "</div>" +
        (pass ? '<div class="pass-note">パス（出せるカードなし）<span class="muted-dark">　投票の候補には入りません</span></div>' : viewChips(p.selected)) +
        (contra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : "") +
      "</div></div>"
    );
  }
  // 投票で選ぶカード（mockup.html の vote-pick）
  return (
    '<button type="button" role="radio" class="vote-pick' + (selected ? " sel" : "") + '" aria-checked="' + (selected ? "true" : "false") + '"' +
      ' data-action="pick-vote" data-index="' + n(vote) + '">' +
      '<span class="vp-head">' +
        '<span><span class="radio" aria-hidden="true"></span>' + esc(p.name) + (isSelf ? '<span class="vp-self">（自分）</span>' : "") + "</span>" +
        '<span class="pill">' + n(p.selected.length) + "枚</span>" +
      "</span>" +
      '<span class="vp-chips">' +
        (p.selected.length ? "" : '<span class="muted-dark">カードなし</span>') +
        p.selected.map(c => '<span class="chipg' + (c.isJoker ? " joker" : "") + '">' + (c.isJoker ? "👑 " : "") + esc(c.text) + "</span>").join("") +
      "</span>" +
      (contra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : "") +
    "</button>"
  );
}

// 対戦：今の人が今回出せる枚数の上限と、その説明（「あと2回戦あるので、今回は8枚まで」）
export function turnLimit(p = state.players[state.turnIndex]) {
  const left = MAX_ROUNDS - state.round + 1;
  return { max: maxPlayable(p.hand.length, left), text: maxPlayableText(p.hand.length, left) };
}

// 対戦：今の人が出せるカード（短所と矛盾しないもの）の枚数。0 ならパス（出せるカードなし）
export function usableCount(p = state.players[state.turnIndex]) {
  return p.hand.filter(c => !cardBlocked(c, [state.flaws.visible])).length;
}

export function roundsLeft() {
  return MAX_ROUNDS - state.round + 1;
}
