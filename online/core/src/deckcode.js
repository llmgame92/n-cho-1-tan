// 共有デッキのコード（1台版の「デッキを共有」と同じ形式）を読む。部屋のホストが送った文字列だけを扱い、外へは何も取りに行かない。
// 長さ・展開後の大きさ・枚数・1枚の文字数に上限があり（limits.js）、カードの文は cleanText() を通す。
// 中身は {v:1, f:{a:[追加した短所], r:[外した初期短所の番号]}, s:{a:[追加した長所], r:[…]}}
// を JSON → UTF-8 → deflate-raw（先頭 z）または無圧縮（先頭 j）→ base64url にしたもの。
import { FLAWS, STRENGTHS } from "./data.js";
import { cleanText } from "./game.js";
import {
  DECK_CODE_MAX_LEN as MAX_CODE_LEN, DECK_JSON_MAX_BYTES as MAX_JSON_BYTES,
  DECK_MAX_ADDED as MAX_ADDED, DECK_CARD_MAX_LEN as CARD_LEN
} from "./limits.js";

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

async function inflateCapped(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_JSON_BYTES) { try { await reader.cancel(); } catch (e) { /* noop */ } throw new Error("too large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// 貼り付けられた URL・コードからコード部分を取り出す
export function extractDeckCode(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/[#&?]deck=([A-Za-z0-9_-]+)/);
  const code = m ? m[1] : s;
  return /^[zj][A-Za-z0-9_-]+$/.test(code) && code.length <= MAX_CODE_LEN ? code : null;
}

// 戻り値：{ flaws:[…], strengths:[…] }（実際に使うカードの一覧）。読めなければ null。
export async function decodeDeck(raw) {
  const code = extractDeckCode(raw);
  if (!code) return null;
  try {
    let bytes = b64urlToBytes(code.slice(1));
    if (code[0] === "z") bytes = await inflateCapped(bytes);
    else if (bytes.length > MAX_JSON_BYTES) return null;
    const d = JSON.parse(new TextDecoder().decode(bytes));
    if (!d || d.v !== 1) return null;
    const build = (part, defaults) => {
      const removed = new Set((Array.isArray(part && part.r) ? part.r : []).filter(i => Number.isInteger(i) && i >= 0 && i < defaults.length));
      const base = defaults.filter((_, i) => !removed.has(i));
      const seen = new Set(base);
      const added = [];
      for (const t of (Array.isArray(part && part.a) ? part.a : []).slice(0, MAX_ADDED)) {
        const c = cleanText(t, CARD_LEN);
        if (c.replace(/＊/g, "") && !seen.has(c)) { seen.add(c); added.push(c); }
      }
      return base.concat(added);
    };
    return { flaws: build(d.f, FLAWS), strengths: build(d.s, STRENGTHS) };
  } catch (e) {
    return null;
  }
}
