// お問い合わせ（board.js）の入力の掃除と、要求の本文を上限つきで読む小道具。Durable Object に依らないので単体で試験できる。
// game の cleanText()（text.js）は URL の削除と伏せ字をするので使わない（権利者の方が書いた URL やメールアドレスのドメインを消さないため）。
// ここでするのは NFKC・制御文字と見えない文字（ゼロ幅・方向制御など）の削除・文字数の上限だけ。本文だけ改行を残す。
// 制御文字（改行を除く）・ゼロ幅文字・方向制御文字（LRE/RLE/PDF/LRO/RLO・LRI/RLI/FSI/PDI・LRM/RLM/ALM）・BOM
const INVISIBLE_KEEP_NL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

// お問い合わせの文の掃除。文字列でなければ ""。
export function cleanContact(raw, maxLen, multiline) {
  if (typeof raw !== "string") return "";
  let s = raw.normalize("NFKC").replace(/\r\n?/g, "\n");
  s = s.replace(multiline ? INVISIBLE_KEEP_NL : INVISIBLE, "");
  return Array.from(s.trim()).slice(0, maxLen).join("");
}

// 本文を上限まで読む。超えたら null。
export async function readCapped(request, max) {
  const len = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(len) && len > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { try { await reader.cancel(); } catch (e) { /* noop */ } return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  return new TextDecoder().decode(out);
}
