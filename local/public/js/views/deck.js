// N長1短ゲーム（1台で遊ぶ版）: デッキ編集のダイアログの中身。
import { esc } from "../shared/text.js";
import { defaultCards } from "../shared/deckcode.js";
import { DECK_CARD_MAX_LEN, DECK_MAX_ADDED } from "../shared/limits.js";
import { state, deckCounts } from "../state.js";
import { deckShortage } from "../rules.js";
import { n } from "./parts.js";

export function viewDeckBody() {
  const kind = state.ui.deckTab;
  const e = state.deck[kind];
  const removed = new Set(e.removed);
  const label = kind === "flaws" ? "短所" : "長所";
  const counts = deckCounts();
  const warn = deckShortage(state.setup, state.setup.mode, counts);
  const placeholder = kind === "flaws" ? "例：LINEの返信が3日後" : "例：誕生日を絶対に忘れない";
  const share = state.ui.share;
  const defs = defaultCards(kind);

  const tab = (k, text) =>
    '<button type="button" class="deck-tab' + (kind === k ? " active" : "") + '" data-action="deck-tab" data-value="' + k + '" aria-pressed="' + (kind === k ? "true" : "false") + '">' + text + "</button>";

  let html =
    '<div class="deck-tabs" role="group" aria-label="編集するカードの種類">' +
      tab("flaws", "短所（" + n(counts.flaws) + "枚）") +
      tab("strengths", "長所（" + n(counts.strengths) + "枚）") +
    "</div>" +
    '<form class="deck-add" data-action="deck-add">' +
      '<input id="deck-add-input" type="text" maxlength="' + n(DECK_CARD_MAX_LEN) + '" autocomplete="off" enterkeyhint="done" data-action="deck-draft"' +
        ' aria-label="追加する' + label + 'カードの文" placeholder="' + esc(placeholder) + '" value="' + esc(state.ui.deckDraft) + '" />' +
      '<button type="submit">追加</button>' +
    "</form>" +
    '<button type="button" class="btn block deck-share-btn" data-action="share-deck">🔗 このデッキを共有（URL を作る）</button>' +
    (share && !share.ok
      ? '<p class="deck-note warn">追加したカードが多すぎて、共有 URL が長くなりすぎます。追加したカードをあと' + n(share.removeCount) + "枚減らすと共有できます。</p>"
      : "") +
    '<p class="deck-note">' + label + "カードを" + n(DECK_CARD_MAX_LEN) + "文字まで、" + n(DECK_MAX_ADDED) + "枚まで追加できます。初期カードは「外す」でデッキから抜き、「戻す」で戻せます。編集はこのブラウザにだけ保存されます。</p>" +
    (state.ui.loadFailed ? '<p class="deck-note warn">保存されていたデッキを読み込めなかったため、初期状態から始めています。</p>' : "") +
    (state.ui.saveFailed ? '<p class="deck-note warn">このブラウザでは保存できないため、ページを閉じると編集が元に戻ります。</p>' : "") +
    (warn ? '<p class="deck-note warn">今の設定では' + esc(warn) + "</p>" : "");

  if (e.added.length) {
    html +=
      '<h3 class="rule-section-title">追加したカード（' + n(e.added.length) + "枚）</h3>" +
      '<ul class="deck-list">' +
        e.added.map((c, i) => (
          '<li class="deck-item"><span class="deck-tag">追加</span><span class="deck-text">' + esc(c) + "</span>" +
          '<button type="button" data-action="deck-delete" data-kind="' + kind + '" data-index="' + n(i) + '" aria-label="「' + esc(c) + '」を削除">削除</button></li>'
        )).join("") +
      "</ul>";
  }
  html +=
    '<h3 class="rule-section-title">初期カード（' + n(defs.length - defs.filter(c => removed.has(c)).length) + " / " + n(defs.length) + "枚）</h3>" +
    '<ul class="deck-list">' +
      defs.map((c, i) => {
        const off = removed.has(c);
        return (
          '<li class="deck-item' + (off ? " removed" : "") + '"><span class="deck-text">' + esc(c) + "</span>" +
          '<button type="button" data-action="deck-toggle" data-kind="' + kind + '" data-index="' + n(i) + '" aria-label="「' + esc(c) + "」を" + (off ? "戻す" : "外す") + '">' + (off ? "戻す" : "外す") + "</button></li>"
        );
      }).join("") +
    "</ul>" +
    '<div class="deck-actions">' +
      '<button type="button" class="btn" data-action="deck-reset">' + label + "を初期状態に戻す</button>" +
      '<button type="button" class="btn primary" data-action="close-dialog">閉じる</button>' +
    "</div>";
  return html;
}
