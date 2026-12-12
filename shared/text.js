// 文字の小道具（どれも DOM を使わない純粋な関数）：HTML エスケープ esc() と、人が入れた文の掃除 cleanText()。
//
// 正本はこのファイル（shared/text.js）。local/public/js/shared/ と online/core/src/shared/ にある
// 同じ名前のファイルは scripts/sync-shared.mjs が作るバイト単位の写しなので、直すときはここを直して
// `node scripts/sync-shared.mjs` を実行する。

// HTML に入れる前に必ず通す：& < > " ' を実体参照にする。
export function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// 伏せ字にする言葉（大文字・小文字を問わない）。言い換え・当て字は防げない。
export const NG_WORDS = Object.freeze([
  "死ね", "しね", "殺す", "ころす", "ちんこ", "ちんちん", "まんこ", "セックス", "レイプ", "強姦",
  "きちがい", "キチガイ", "ガイジ", "かたわ", "チョン", "支那", "sex", "fuck", "shit", "nigger", "ニガー"
]);

// URL らしい部分。2つ目の選択肢は「[\w-] の続きの途中から始めない」ために直前の1文字（または先頭）を
// 先頭のグループで受け、置き換えのときに戻す。こうすると "a-a-a-…" のような入力でも長さに比例する時間で終わる
// （以前の \b[\w-]+\. は、続きの途中の各位置から末尾まで読み直すので長さの二乗かかった）。
// 先読み・後読み（(?<!…)）は古い Safari で文法エラーになり、1台版の画面がまるごと動かなくなるので使わない。
export const URL_RE = /(https?:\/\/|www\.)\S*|(^|[^\w-])(-*)\w[\w-]*\.(?:com|net|org|jp|io|me|ly|gg|xyz)\b\S*/gi;

// 制御文字・見えない文字（ゼロ幅文字・方向制御文字・BOM・ソフトハイフン・ハングルの埋め字・タグ文字・異体字セレクタなど、
// Unicode の Default_Ignorable_Code_Point すべて）。名前の重なりの判定と伏せ字をすり抜けないように消す。
// NFKC で見えない文字に変わるもの（U+3164・U+FFA0 → U+1160 など）もあるので、NFKC の前と後の両方で消す。
// \p{…} は u フラグが要る（Safari 11.1 以降。先読み・後読みと違い、1台版の対象のブラウザで使える）。
const INVISIBLE_RE = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\u{e0000}-\u{e007f}\p{Default_Ignorable_Code_Point}]/gu;

// 1語ずつ、元の文字列の上で大文字・小文字を問わずに探す（toLowerCase した別の文字列で位置を探すと、
// "İ" のように小文字にすると長さが変わる文字の後ろで位置がずれ、伏せ字をすり抜けた）。
// 見つけた位置はすべて伏せる（"ちんちんこ" のように語が重なっていれば、重なった全体が伏せ字になる）。
const NG_RES = NG_WORDS.map(w => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"));

function maskNgWords(s) {
  let hit = null;
  for (const re of NG_RES) {
    re.lastIndex = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      if (!hit) hit = new Uint8Array(s.length);
      hit.fill(1, m.index, m.index + m[0].length);
    }
  }
  if (!hit) return s;
  const out = [];
  for (let i = 0; i < s.length; i++) out.push(hit[i] ? "＊" : s[i]);
  return out.join("");
}

// 処理の前に、入力をこの倍数（× maxLen 文字）で切る。NFKC で1文字が最大18文字に増えても、
// 正規表現が読む長さは入力の長さによらず一定になる（巨大な名前やカードでサーバーが止まらないように）。
const RAW_CAP_FACTOR = 8;

// 人が入れた文（名前・自作カード・JOKER の文・共有デッキの追加カード）の掃除：
// 先に長さを切る → 制御文字・見えない文字を削除 → NFKC → もう一度削除 → URL らしい部分を削除 → 空白をまとめて前後を削る
// → 決まった言葉を同じ長さの「＊」に置き換え → 文字数（コードポイント単位）で切る。
// HTML の記号は消さない（画面に出すときに esc() で無害にする）。
export function cleanText(raw, maxLen) {
  let s = String(raw == null ? "" : raw);
  const cap = maxLen * RAW_CAP_FACTOR;
  if (s.length > cap) s = s.slice(0, cap);
  s = s.replace(INVISIBLE_RE, "");
  s = s.normalize("NFKC");
  s = s.replace(INVISIBLE_RE, "");
  s = s.replace(URL_RE, (m, scheme, before, hyphens) => (scheme === undefined ? before + hyphens : ""));
  s = s.replace(/\s+/g, " ").trim();
  s = maskNgWords(s);
  return Array.from(s).slice(0, maxLen).join("");
}

// 改行を残す版（1台版のソロのひと言コメント）。行ごとに cleanText() と同じ掃除をして、
// 空の行は1つにまとめ、全体を maxLen 文字（コードポイント単位）で切る。
export function cleanMultiline(raw, maxLen) {
  let s = String(raw == null ? "" : raw);
  const cap = maxLen * RAW_CAP_FACTOR;
  if (s.length > cap) s = s.slice(0, cap);
  const lines = s.split(/\r\n|[\r\n\u2028\u2029\u0085]/).map(line => cleanText(line, cap));
  const out = [];
  for (const line of lines) {
    if (line === "" && (out.length === 0 || out[out.length - 1] === "")) continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return Array.from(out.join("\n")).slice(0, maxLen).join("");
}
