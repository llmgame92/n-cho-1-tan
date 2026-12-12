// N長1短ゲーム（1台で遊ぶ版）: ソロと対戦で共通の画面部品。オンライン版と同じ役割の部品は js/ui/parts.js（正本は shared/ui/parts.js）で作り、ここはこの版の state を渡す形にするだけ。
// HTML の文字列を返すだけ。人が入れた文・カードの文はすべて esc() を通し、数は Number() を通してから入れる。
// ボタンには onclick を書かず、data-action（と data-index など）を付ける。押したときの処理は main.js が受ける。
import { esc } from "../shared/text.js";
import { cardBlocked, maxPlayable, maxPlayableText } from "../rules.js";
import { state, MAX_ROUNDS, JOKER_MAX_LEN } from "../state.js";
import * as UI from "../ui/parts.js";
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

// 上の固定の段：回戦の帯（オンライン版と同じ部品。js/ui/parts.js）。
//   対戦：「第N回戦／全3回戦」＋3つの目盛り＋今の段。終わった後は「最終結果／全3回戦」
//   ソロ：1回きりなので、回戦の代わりに今の段を大きく出す（round を渡さない）
//   o.title・o.sub  ソロで大きく出す文と横の小さな文
//   o.phase  今の段（esc 済みの HTML）
//   o.round  対戦の今の回戦（終わった後は MAX_ROUNDS + 1）
export function viewRoundStrip(o) {
  if (o.round == null) return UI.roundStrip({ titleHtml: esc(o.title), subHtml: o.sub ? esc(o.sub) : "", phaseHtml: o.phase });
  const final = o.round > MAX_ROUNDS;
  return UI.roundStrip({
    titleHtml: final ? "最終結果" : "第" + n(o.round) + "回戦",
    subHtml: "／全" + n(MAX_ROUNDS) + "回戦",
    phaseHtml: o.phase,
    dots: { max: MAX_ROUNDS, round: final ? MAX_ROUNDS : o.round, final }
  });
}

// 参加者のチップ（名前・状態・点数。オンライン版と同じ部品）。
// 長所を選ぶあいだ：出した人は ✓、今の人は「考え中」、まだの人は「待ち」。投票のあいだ：入れた人は「投票済」、今の人は「投票中」
export function viewScoreStrip() {
  const ph = state.phase;
  const picking = ph === "turn" || ph === "cover";
  const voting = (ph === "vote" || ph === "vote_cover") && state.voting;
  return UI.scoreStrip(state.players.map((p, i) => {
    let kind = "";
    if (picking) kind = i < state.turnIndex ? "done" : i === state.turnIndex ? "thinking" : "wait";
    else if (voting) kind = state.voting.votes.some(x => x.voterIdx === i) ? "voted" : i === state.voting.voterIndex ? "voting" : "wait";
    return { name: p.name, score: p.score, active: (picking && i === state.turnIndex) || (voting && i === state.voting.voterIndex), flagHtml: UI.flag(kind) };
  }));
}

// テーマの行と短所のカード（ソロ・対戦で共通。オンライン版と同じ部品）。
// N長2短の2つ目の短所は、めくるまでは HTML に入れない（裏面の文が DOM・選択・読み上げから見えないように）。
//   f.visible   表の短所
//   f.hidden    2つ目の短所（N長2短でなければ null）
//   f.revealed  めくったか（めくる演出のあいだは false のまま＝裏のまま）
//   f.note      裏のときの説明
//   f.pos       テーマ
export function viewFlaws(f) {
  const two = f.hidden != null;
  return UI.themeRow(f.pos) + UI.flawCards({ visible: f.visible, two, open: two && f.revealed, hidden: f.revealed ? f.hidden : "", note: f.note });
}

// 対戦の短所の欄（state.flaws から。上の固定の段に置く）
export function viewMultiFlaws() {
  return viewFlaws({
    visible: state.flaws.visible,
    hidden: state.setup.rule === "blackjack" ? state.flaws.hidden : null,
    revealed: state.flaws.revealed,
    note: "全員の提出後にオープン",
    pos: state.position
  });
}

// 手札（ソロ・対戦で共通。オンライン版と同じ部品）。hand は { text, isJoker } の配列
// max：1回に出せる枚数の上限（対戦）。達したら、選んでいないカードは押せない見た目にする（押すとトースト）
export function viewHand(hand, selectedIndices, flaw, action, { max = null } = {}) {
  const full = max !== null && selectedIndices.length >= max;
  return UI.handGrid(hand.map((card, i) => {
    const order = selectedIndices.indexOf(i);
    const sel = order >= 0;
    const blocked = cardBlocked(card, [flaw]);
    return UI.handCard({ text: card.text, joker: card.isJoker, sel, order: order + 1, blocked, capped: full && !sel && !blocked },
      ' data-action="' + esc(action) + '" data-index="' + n(i) + '"');
  }).join(""));
}

// 手札の見出し（「あなたの手札」と上限の文。オンライン版と同じ部品）。見出しは画面の見出し（フォーカスの移り先）を兼ねる
export function viewHandHead(titleHtml, capText) {
  return UI.handHead(titleHtml, capText, ' tabindex="-1" data-screen-heading');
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
  return UI.coach(html, ' data-action="close-hint" data-value="' + esc(name) + '"');
}

// JOKER の文を入れる欄（オンライン版と同じ部品。文字数の上限はこの版の値）
export function viewJokerPanel(inputId, value) {
  return UI.jokerPanel({ id: inputId, value, max: JOKER_MAX_LEN, inputAttrs: ' data-action="joker-text"' });
}

// 出したカードの一覧（チップ）
export function viewChips(cards, extraClass = "", tag = "div") {
  return (
    "<" + tag + ' class="chip-list' + (extraClass ? " " + extraClass : "") + '">' +
      (cards.length ? UI.chips(cards.map(cardOf)) : '<span class="muted-dark">カードなし</span>') +
    "</" + tag + ">"
  );
}
export const cardOf = c => ({ text: c.text, joker: !!c.isJoker });

// 対戦の回答カード（全員の回答・投票で共通。オンライン版と同じ部品）。
// vote を渡すと、投票で選ぶカード（role="radio"）になる。選んだ後、下の固定のボタンで投票する
export function viewPresCard(p, { contra, vote = null, isSelf = false, selected = false }) {
  const q = { name: p.name, self: isSelf, passed: p.selected.length === 0, cards: p.selected.map(cardOf), contra };
  return vote === null
    ? UI.votePick(q, { mode: "static" })
    : UI.votePick(q, { mode: "pick", sel: selected, attrs: ' data-action="pick-vote" data-index="' + n(vote) + '"' });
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
