// カードのデータ。正本は リポジトリの shared/cards.js（1台版と共通）で、./shared/cards.js はその写し
// （scripts/sync-shared.mjs が作る）。ここは今までと同じ名前で出し直すだけ。サーバーだけが使い、画面へは viewFor() で必要な分だけ渡す。
export {
  POSITIONS, FLAWS, STRENGTHS, CONTRADICTIONS, JOKER_IDEAS, HEAVY_FLAWS, STRONG_KEYWORDS, isContradicting
} from "./shared/cards.js";
