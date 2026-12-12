// 人が入れた文の掃除 cleanText()（NFKC・制御文字と見えない文字の削除・URL の削除・一部の言葉の伏せ字・文字数の上限）。
// 正本は リポジトリの shared/text.js（1台版と共通）で、./shared/text.js はその写し（scripts/sync-shared.mjs が作る）。
// ここは今までと同じ名前で出し直すだけ。
export { cleanText, NG_WORDS, URL_RE } from "./shared/text.js";
