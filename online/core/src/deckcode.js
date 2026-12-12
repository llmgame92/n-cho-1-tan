// 共有デッキのコード（1台版の「このデッキを共有」と同じ形式）を読む。部屋のホストが送った文字列だけを扱い、外へは何も取りに行かない。
// 正本は リポジトリの shared/deckcode.js（1台版と共通）で、./shared/deckcode.js はその写し（scripts/sync-shared.mjs が作る）。
// 長さ・展開後の大きさ・枚数・1枚の文字数の上限は limits.js（./shared/limits.js はそこから作る写し）、カードの文は cleanText() を通す。
//   extractDeckCode(raw) … 貼り付けられた URL・コードからコード部分を取り出す（形が違えば null）
//   decodeDeck(raw)      … { flaws:[…], strengths:[…] }（実際に使うカードの一覧）。読めなければ null
export { extractDeckCode, decodeDeck } from "./shared/deckcode.js";
