// N長1短ゲーム（1台で遊ぶ版）: 遊び方ガイド（紙芝居4枚）の中身。
// 1・2枚目はオンライン版と同じ文（js/ui/parts.js の GUIDE_COMMON）。3枚目は題と1行目が同じで、2行目だけこの版の決まり（1台を回す・決選投票）。
// 4枚目はこの版にだけある仕組み（ソロとデッキ編集）。
// 長いルールの文（index.html の rule-modal）は、最後のページの「くわしいルール」から開く。
import { state } from "../state.js";
import * as UI from "../ui/parts.js";

export const GUIDE_PAGES = [
  ...UI.GUIDE_COMMON,
  UI.guideVotePage("同票なら決選投票か、出した枚数が少ない人の勝ち。2〜4人（CPU も可）で1台を順に回して選び、投票します。"),
  {
    title: "ソロとデッキ編集",
    ill: UI.guideIllSteps(["🙋 ソロ：1回きり", "𝕏 画像でシェア", "🃏 デッキ編集"]),
    text: [
      "<strong>ソロは1回きり</strong>。1人で1回答え、結果を画像にして𝕏でシェアできます。",
      "タイトルの<strong>デッキ編集</strong>でカードを足したり外したりできます（このブラウザに保存）。"
    ]
  }
];

function page() { return Math.max(0, Math.min(GUIDE_PAGES.length - 1, state.ui.guidePage)); }

// 中身（#guide-body。ここだけスクロールする）
export function viewGuideBody() {
  const i = page();
  return UI.guideBody(GUIDE_PAGES[i], i, GUIDE_PAGES.length);
}
// 下の固定の段（#guide-foot）
export function viewGuideFoot() {
  return UI.guideFoot(page(), GUIDE_PAGES.length);
}
