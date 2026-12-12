// N長1短ゲーム（1台で遊ぶ版）: テーマ・回戦のカットインの中身（HTML の文字列と、読み上げに流す文）。
// 出し方（時間・閉じ方・音）は cutin.js。クラス名と文言は設計書の mockup.html にそろえている（オンライン版と同じ見た目）。
import { esc } from "../shared/text.js";
import { MAX_ROUNDS } from "../state.js";
import { n } from "./parts.js";

function dots(round) {
  const out = [];
  for (let i = 1; i <= MAX_ROUNDS; i++) out.push(i <= round ? "●" : "○");
  return out.join(" ");
}

// テーマのカットイン（対戦の始め・ソロの始め）
//   solo：ソロは1回きりなので「全3回戦」の代わりに「ソロ・1回きり」と出す
export function themeCutin(pos, { solo = false } = {}) {
  const html =
    '<div class="cutin-band">' +
      '<div class="cutin-kicker">今回のテーマ</div>' +
      '<div class="cutin-name"><span class="cutin-icon" aria-hidden="true">' + esc(pos.icon) + "</span> " + esc(pos.name) + "</div>" +
    "</div>" +
    '<div class="cutin-q">この人を<em>「' + esc(pos.name) + "」</em>として<br>許せるかで選ぼう<br>" +
      '<span class="cutin-desc">' + esc(pos.desc) + "</span>" +
    "</div>" +
    '<div class="cutin-q cutin-rounds">' + (solo ? "ソロ・1回きり" : "全" + n(MAX_ROUNDS) + "回戦") + "</div>";
  const text = "今回のテーマは「" + pos.name + "」。この人を「" + pos.name + "」として許せるかで選ぼう。" + (solo ? "ソロ・1回きり。" : "全" + MAX_ROUNDS + "回戦。");
  return { kind: "theme", html, text, ms: 2500 };
}

// 回戦のカットイン（対戦の毎回の始め）
export function roundCutin(round, pos, flaw) {
  const html =
    '<div class="round-title">第' + n(round) + "回戦" +
      '<div class="round-title-sub">全' + n(MAX_ROUNDS) + "回戦　" + dots(round) + "</div>" +
    "</div>" +
    '<div class="flaw-card"><div class="flaw-kicker">短所</div><div class="flaw-text">' + esc(flaw) + "</div></div>" +
    '<div class="cutin-q cutin-round-q">テーマ <em>' + esc(pos.icon) + " " + esc(pos.name) + "</em> ／ 1枚以上、少ないほど強い</div>";
  const text = "第" + round + "回戦（全" + MAX_ROUNDS + "回戦）。短所は「" + flaw + "」。テーマは「" + pos.name + "」。";
  return { kind: "round", html, text, ms: 2000 };
}
