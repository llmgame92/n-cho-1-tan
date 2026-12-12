// デッキ編集の中身と、それを URL（#deck=）に入れる共有コードの作り方・読み方。1台版とオンライン版で同じものを使う。
//
// 正本はこのファイル（shared/deckcode.js）。local/public/js/shared/ と online/core/src/shared/ にある
// 同じ名前のファイルは scripts/sync-shared.mjs が作るバイト単位の写しなので、直すときはここを直して
// `node scripts/sync-shared.mjs` を実行する。
//
// デッキ編集の中身（edit）は { flaws: { added, removed }, strengths: { added, removed } } の形で、
//   removed … 外した初期カードの文（shared/cards.js の FLAWS / STRENGTHS にあるもの）
//   added   … 追加したカードの文
// 実際に使うデッキは「初期カードから removed を除いたもの（元の順）＋ added」。
//
// コードの中身は {v:1, f:{a:[追加した短所], r:[外した初期短所の番号]}, s:{a:[追加した長所], r:[…]}} を
// JSON → UTF-8 → deflate-raw（先頭 z）または無圧縮（先頭 j）→ base64url にしたもの（形式 v1）。
// 読むときの上限（コードの長さ・展開後の大きさ・枚数・1枚の文字数）は limits.js。
//
// 読み方の決まり（1台版とオンライン版で同じ URL が同じデッキになるように、ここで1つに決めている）：
//   - 外す番号は、整数で範囲内のものだけ・重複は1つに
//   - 追加カードは文字列と数値だけを受け取り、cleanText() で掃除して40文字まで。空・「＊」だけになったものは捨てる
//   - 追加カードが初期カードと同じ文（掃除したあとで比べる）なら、追加ではなく「その初期カードを外さない」として扱う
//   - 追加カードどうしの重複は1つに。各200枚まで
import { FLAWS, STRENGTHS } from "./cards.js";
import { cleanText } from "./text.js";
import { DECK_CODE_MAX_LEN, DECK_JSON_MAX_BYTES, DECK_MAX_ADDED, DECK_CARD_MAX_LEN } from "./limits.js";

export const DECK_KINDS = Object.freeze(["flaws", "strengths"]);
const CODE_KEY = { flaws: "f", strengths: "s" };

export function defaultCards(kind) {
  return kind === "flaws" ? FLAWS : STRENGTHS;
}

export function emptyDeckEdit() {
  return { flaws: { added: [], removed: [] }, strengths: { added: [], removed: [] } };
}

// 初期カードの「掃除したあとの文」→ 番号。人が入れた文と初期カードを比べるときに使う。
const DEFAULT_INDEX = {};
for (const kind of DECK_KINDS) {
  const m = new Map();
  defaultCards(kind).forEach((t, i) => {
    if (!m.has(t)) m.set(t, i);
    const c = cleanText(t, Infinity);
    if (!m.has(c)) m.set(c, i);
  });
  DEFAULT_INDEX[kind] = m;
}

// 追加カード1枚の掃除。使えないときは ""。
export function cleanCardText(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return "";
  const t = cleanText(raw, DECK_CARD_MAX_LEN);
  return t.replace(/＊/g, "").trim() ? t : "";
}

// 文 text が初期カードなら、その番号（無ければ -1）。text は cleanCardText() を通したものでも元の文でもよい。
export function defaultIndexOf(kind, text) {
  const i = DEFAULT_INDEX[kind].get(text);
  return i === undefined ? -1 : i;
}

// どこから来たか分からない edit（localStorage・共有コード）を、上の決まりどおりの形に直す。
// removedIndices を渡すと、removed の文の代わりにその番号を使う（共有コード用）。
function normalizePart(kind, rawAdded, rawRemoved, removedIndices) {
  const defs = defaultCards(kind);
  const removed = new Set();
  if (removedIndices) {
    for (const i of removedIndices) if (Number.isInteger(i) && i >= 0 && i < defs.length) removed.add(i);
  } else {
    for (const t of Array.isArray(rawRemoved) ? rawRemoved : []) {
      const i = typeof t === "string" ? defs.indexOf(t) : -1;
      if (i >= 0) removed.add(i);
    }
  }
  const added = [];
  const seen = new Set();
  for (const raw of (Array.isArray(rawAdded) ? rawAdded : []).slice(0, DECK_MAX_ADDED)) {
    const t = cleanCardText(raw);
    if (!t) continue;
    const di = defaultIndexOf(kind, t);
    if (di >= 0) { removed.delete(di); continue; }   // 初期カードと同じ文は「外さない」
    if (seen.has(t)) continue;
    seen.add(t);
    added.push(t);
  }
  return { added, removed: defs.filter((_, i) => removed.has(i)) };
}

export function normalizeDeckEdit(raw) {
  const out = emptyDeckEdit();
  for (const kind of DECK_KINDS) {
    const part = raw && typeof raw === "object" ? raw[kind] : null;
    out[kind] = normalizePart(kind, part && part.added, part && part.removed);
  }
  return out;
}

// 実際に使うカードの一覧
export function activeCards(edit, kind) {
  const removed = new Set(edit[kind].removed);
  return defaultCards(kind).filter(c => !removed.has(c)).concat(edit[kind].added);
}

export function deckFromEdit(edit) {
  return { flaws: activeCards(edit, "flaws"), strengths: activeCards(edit, "strengths") };
}

// ---------------------------------------------------------------------------
// base64url と deflate-raw
// ---------------------------------------------------------------------------
function bytesToB64url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

// stream を読み切る。cap を超えたら途中で止めて例外（圧縮爆弾よけ）。
async function readAll(stream, cap) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (cap && total > cap) { try { await reader.cancel(); } catch (e) { /* noop */ } throw new Error("too large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// ---------------------------------------------------------------------------
// 書き出し
// ---------------------------------------------------------------------------
function codeObject(edit) {
  const obj = { v: 1 };
  for (const kind of DECK_KINDS) {
    const defs = defaultCards(kind);
    const r = edit[kind].removed.map(t => defs.indexOf(t)).filter(i => i >= 0).sort((a, b) => a - b);
    obj[CODE_KEY[kind]] = { a: edit[kind].added.slice(), r };
  }
  return obj;
}

// edit（normalizeDeckEdit() を通したもの）からコードを作る。長さの確認はしない（fitDeckCode() を使う）。
// compress が true で、この環境に CompressionStream があれば圧縮（z）、なければ無圧縮（j）。
export async function encodeDeckCode(edit, { compress = true } = {}) {
  const bytes = new TextEncoder().encode(JSON.stringify(codeObject(edit)));
  if (compress && typeof CompressionStream === "function") {
    try {
      return "z" + bytesToB64url(await readAll(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))));
    } catch (e) { /* 圧縮できない環境は無圧縮にする */ }
  }
  return "j" + bytesToB64url(bytes);
}

// 共有できる大きさか（読み込む側の上限に収まるか）
export function deckCodeFits(code) {
  return typeof code === "string" && code.length <= DECK_CODE_MAX_LEN;
}

// 共有コードを作り、読み込む側の上限に収まるかを確かめる。
// 戻り値：{ ok:true, code } または { ok:false, code, removeCount }（removeCount は、追加カードを
// 後ろから何枚減らせば収まるか。長所の追加カードの後ろから減らし、足りなければ短所の追加カードの後ろから）。
export async function fitDeckCode(edit, opts) {
  const code = await encodeDeckCode(edit, opts);
  if (deckCodeFits(code)) return { ok: true, code };
  const all = edit.flaws.added.map(t => ["flaws", t]).concat(edit.strengths.added.map(t => ["strengths", t]));
  const withFirst = async n => {
    const e = emptyDeckEdit();
    for (const kind of DECK_KINDS) e[kind].removed = edit[kind].removed.slice();
    for (const [kind, t] of all.slice(0, n)) e[kind].added.push(t);
    return deckCodeFits(await encodeDeckCode(e, opts));
  };
  // 収まる最大の枚数を2分探索で探す（0枚でも収まらないことは無い：外す番号だけなら数百文字）
  let lo = 0, hi = all.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (await withFirst(mid)) lo = mid; else hi = mid - 1;
  }
  return { ok: false, code, removeCount: all.length - lo };
}

// ---------------------------------------------------------------------------
// 読み込み
// ---------------------------------------------------------------------------

// 貼り付けられた URL・コードからコード部分を取り出す。形が違えば null。
export function extractDeckCode(raw) {
  const s = String(raw == null ? "" : raw).trim();
  const m = s.match(/[#&?]deck=([A-Za-z0-9_-]+)/);
  const code = m ? m[1] : s;
  return /^[zj][A-Za-z0-9_-]+$/.test(code) && code.length <= DECK_CODE_MAX_LEN ? code : null;
}

// コード（または URL）を読み、上の決まりどおりの edit にする。読めなければ null。
export async function decodeDeckEdit(raw) {
  const code = extractDeckCode(raw);
  if (!code) return null;
  try {
    let bytes = b64urlToBytes(code.slice(1));
    if (code[0] === "z") {
      if (typeof DecompressionStream !== "function") return null;
      bytes = await readAll(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")), DECK_JSON_MAX_BYTES);
    } else if (bytes.length > DECK_JSON_MAX_BYTES) {
      return null;
    }
    const d = JSON.parse(new TextDecoder().decode(bytes));
    if (!d || typeof d !== "object" || d.v !== 1) return null;
    const edit = emptyDeckEdit();
    for (const kind of DECK_KINDS) {
      const part = d[CODE_KEY[kind]];
      const p = part && typeof part === "object" ? part : {};
      edit[kind] = normalizePart(kind, p.a, null, Array.isArray(p.r) ? p.r : []);
    }
    return edit;
  } catch (e) {
    return null;
  }
}

// オンライン版の部屋で使う形：{ flaws:[…], strengths:[…] }（実際に使うカードの一覧）。読めなければ null。
export async function decodeDeck(raw) {
  const edit = await decodeDeckEdit(raw);
  return edit ? deckFromEdit(edit) : null;
}
