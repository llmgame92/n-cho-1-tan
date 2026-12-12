// N長1短ゲーム（1台で遊ぶ版）: ソロモードの画面（手札を選ぶ・結果とシェア）。
import { esc } from "../shared/text.js";
import { state, COMMENT_MAX_LEN, HAND_SIZE } from "../state.js";
import { soloThemeTag, anyContradiction } from "../rules.js";
import { n, screenHeading, viewPositionBanner, viewFlaws, viewHand, viewHandBar, viewJokerPanel, viewChips } from "./parts.js";

function soloFlaws(revealAction) {
  const s = state.solo;
  return viewFlaws({
    visible: s.visibleFlaw,
    hidden: s.hiddenFlaw,
    revealed: s.hiddenRevealed,
    revealing: s.revealing,
    revealAction,
    waitNote: "提出後にめくることができます"
  });
}

export function viewSoloTurn() {
  const s = state.solo;
  const hasJoker = s.selectedIndices.some(i => s.hand[i].isJoker);
  return (
    viewPositionBanner(s.position) +
    soloFlaws(null) +
    viewHandBar(screenHeading("手札" + n(HAND_SIZE) + "枚から相殺できる長所を選択", { cls: "panel-bar-title" }), s.selectedIndices.length) +
    viewHand(s.hand, s.selectedIndices, s.visibleFlaw, "toggle-card") +
    (hasJoker ? viewJokerPanel("solo-joker-input", s.jokerText) : "")
  );
}

export function viewSoloResult() {
  const s = state.solo;
  const hasPostContra = s.hiddenFlaw && s.hiddenRevealed && anyContradiction(s.selectedCards, [s.hiddenFlaw]);
  return (
    viewPositionBanner(s.position) +
    soloFlaws("reveal") +

    '<div class="panel panel-ivory">' +
      '<div class="result-head">' +
        screenHeading("出した長所（" + n(s.selectedCards.length) + "枚）", { cls: "panel-bar-title" }) +
        '<span class="pill ivory">' + esc(soloThemeTag(s)) + "</span>" +
      "</div>" +
      viewChips(s.selectedCards, "result-chips") +
      (hasPostContra ? '<div class="contra-stamp contra-warn">⚠️ 矛盾発生！2つ目の短所と矛盾する長所があります</div>' : "") +

      '<div class="comment-head">' +
        '<label for="solo-comment" class="comment-label">ひと言コメント（画像と𝕏投稿に反映）</label>' +
        '<span id="solo-comment-cnt" class="muted-dark" aria-live="off">' + n(s.comment.length) + " / " + n(COMMENT_MAX_LEN) + "</span>" +
      "</div>" +
      '<textarea id="solo-comment" rows="2" maxlength="' + n(COMMENT_MAX_LEN) + '" inputmode="text" data-action="solo-comment" aria-describedby="solo-comment-cnt" placeholder="例：これなら短所も許せる！">' + esc(s.comment) + "</textarea>" +
    "</div>" +

    '<div class="panel">' +
      '<div class="setting-label">シェア用リザルト画像（スマホは長押しで保存できます）</div>' +
      '<img id="solo-img" class="share-img" alt="N長1短ゲーム リザルト画像（ポジション・短所・出した長所を描いた画像）" />' +

      '<div class="btn-grid share-actions">' +
        '<button type="button" class="btn primary" data-action="solo-post">𝕏 に投稿する</button>' +
        '<button type="button" class="btn navy" data-action="solo-search">同じ条件の投稿を𝕏で検索</button>' +
        '<a id="solo-dl" class="btn" href="#" download="n_cho_1_tan.png">画像を保存（PNG）</a>' +
        '<button type="button" class="btn" data-action="copy-solo-text">テキストをコピー</button>' +
      "</div>" +

      '<details id="solo-preview" class="share-preview"' + (state.ui.soloPreviewOpen ? " open" : "") + ">" +
        '<summary class="muted">投稿テキストを確認</summary>' +
        '<pre id="solo-text-preview"></pre>' +
      "</details>" +
    "</div>" +

    '<div class="btn-grid">' +
      '<button type="button" class="btn primary" data-action="start-solo">別のお題で遊ぶ</button>' +
      '<button type="button" class="btn" data-action="go-title">タイトルに戻る</button>' +
    "</div>"
  );
}
