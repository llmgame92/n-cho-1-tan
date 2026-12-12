// N長1短ゲーム（1台で遊ぶ版）: 遊び方ガイド（紙芝居4枚）の中身。
// 1台版の流れに合わせている：テーマと短所 → 長所を選ぶ → 対戦は1台を回して投票 → ソロ・デッキ編集。
// 長いルールの文（index.html の rule-modal）は、最後のページの「くわしいルール」から開く。
import { state } from "../state.js";
import { n } from "./parts.js";

const mini = (kind, text) =>
  '<div class="mini-card' + (kind === "短所" ? " flaw" : "") + '"><span class="k">' + kind + "</span>" + text + "</div>";

export const GUIDE_PAGES = [
  {
    title: "テーマと短所が出る",
    ill: '<span class="theme-chip">🤝 テーマ：友達</span>' + mini("短所", "首が臭う"),
    text: [
      "毎回<b>テーマ</b>（例：友達）と、強烈な<b>短所</b>が1枚出ます。",
      "この短所の人を、そのテーマとして許せるかが勝負です。"
    ]
  },
  {
    title: "「これなら許せる」長所を選ぶ",
    ill: mini("短所", "首が臭う") + '<span class="plus" aria-hidden="true">＋</span>' + mini("長所", "年収10億") + mini("長所", "強運"),
    text: [
      "テーマ（例：<b>友達</b>）として、この短所の人を許せるようになる長所を、手札から選びます。",
      "<b>少ない枚数ほど強い。</b>対戦は<b>全3回戦</b>。手札10枚を3回戦で使い切ります（あと○回戦あるぶんは残す）。"
    ]
  },
  {
    title: "対戦：1台を回して投票（全3回戦）",
    ill: '<div class="guide-steps"><span>📱 順に渡す</span><span>🗳️ 1人1票</span><span>🏆 3回戦の合計</span></div>',
    text: [
      "2〜4人（CPU も可）で1台を順に回して長所を選び、一番許せる人に投票（<b>自分にも入れられる</b>）。",
      "勝った人に1点。同票なら決選投票か、枚数の少ない人。<b>全3回戦</b>の合計点で優勝。出せるカードが無い回はパス。"
    ]
  },
  {
    title: "ソロとデッキ編集",
    ill: '<div class="guide-steps"><span>🙋 ソロ：1回きり</span><span>𝕏 画像でシェア</span><span>🃏 デッキ編集</span></div>',
    text: [
      "<b>ソロは1回きり</b>。1人で1回答え、結果を画像にして𝕏でシェアできます。",
      "タイトルの<b>デッキ編集</b>でカードを足したり外したりできます（このブラウザに保存）。"
    ]
  }
];

export function viewGuideBody() {
  const i = Math.max(0, Math.min(GUIDE_PAGES.length - 1, state.ui.guidePage));
  const p = GUIDE_PAGES[i];
  const last = i === GUIDE_PAGES.length - 1;
  return (
    '<div class="guide-page" aria-live="polite">' +
      '<div class="guide-step">STEP ' + n(i + 1) + " / " + n(GUIDE_PAGES.length) + "</div>" +
      '<h3 class="guide-title">' + p.title + "</h3>" +
      '<div class="guide-ill" aria-hidden="true">' + p.ill + "</div>" +
      p.text.map(t => '<p class="guide-text">' + t + "</p>").join("") +
      (last ? '<button type="button" class="btn subtle guide-rules" data-action="guide-rules">📖 くわしいルール</button>' : "") +
    "</div>" +
    '<div class="guide-foot">' +
      '<div class="dots" aria-hidden="true">' + GUIDE_PAGES.map((_, k) => "<i" + (k === i ? ' class="on"' : "") + "></i>").join("") + "</div>" +
      '<div class="btn-grid guide-nav">' +
        '<button type="button" class="btn" data-action="guide-prev"' + (i === 0 ? " disabled" : "") + ">戻る</button>" +
        (last
          ? '<button type="button" class="btn primary" data-action="close-dialog">はじめる</button>'
          : '<button type="button" class="btn primary" data-action="guide-next">次へ</button>') +
      "</div>" +
    "</div>"
  );
}
