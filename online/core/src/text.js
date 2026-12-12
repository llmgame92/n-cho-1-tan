// 人が入れた文（名前・自作カード・JOKER の文・共有デッキのカード）の掃除。
// NFKC・制御文字と見えない文字の削除・URL の削除・一部の言葉の伏せ字・文字数の上限。
// （game.js にあったものを中身を変えずに移したもの。1台版と共通の shared/text.js ができたら、そちらの re-export に置き換える）
const NG_WORDS = [
  "死ね", "しね", "殺す", "ころす", "ちんこ", "ちんちん", "まんこ", "セックス", "レイプ", "強姦",
  "きちがい", "キチガイ", "ガイジ", "かたわ", "チョン", "支那", "sex", "fuck", "shit", "nigger", "ニガー"
];
const URL_RE = /(https?:\/\/|www\.)\S*|\b[\w-]+\.(com|net|org|jp|io|me|ly|gg|xyz)\b\S*/gi;

export function cleanText(raw, maxLen) {
  let s = String(raw == null ? "" : raw).normalize("NFKC");
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "");
  s = s.replace(URL_RE, "");
  s = s.replace(/\s+/g, " ").trim();
  const lower = s.toLowerCase();
  for (const w of NG_WORDS) {
    let idx = lower.indexOf(w.toLowerCase());
    while (idx >= 0) {
      s = s.slice(0, idx) + "＊".repeat(w.length) + s.slice(idx + w.length);
      idx = s.toLowerCase().indexOf(w.toLowerCase(), idx + w.length);
    }
  }
  return Array.from(s).slice(0, maxLen).join("");
}
