// N長1短 online の画面: ブラウザ（localStorage）に保存するもの。localStorage を読み書きするのはこのファイルだけ。Cookie・sessionStorage は使わない。
//   n1on.name              … 自分で入れた名前（前後の空白を除いて12文字まで）
//   n1on.tok.<部屋コード>   … その部屋に入り直すための合言葉。JSON {t: サーバーが発行した UUID, at: 保存した時刻}
//                            起動時に、12時間より古いもの・形の違うもの・20件を超えた古いものを消す
//   n1on.banner.closedAt   … 画面下のバナーの × を押した時刻（ミリ秒）。未来の時刻・数でないものは起動時に消す
//   n1on.guide.seen        … 遊び方ガイドを一度閉じたか（"1" だけ。初めて開いた人に自動で1回だけ出すため。views/guide.js）
//   n1on.hint.select / n1on.hint.vote … 長所を選ぶ・投票の画面の「初回だけのヒント」を一度出したか（"1" だけ）
//                            "1" でない値は起動時に消す
// 書きかけの自作カード・選んでいるカードは、ブラウザでなくサーバーの下書き（draft）に置く（draft.js）。
// 読んだ値は形を確かめてから使う（手で書き換えられていても画面が壊れないように）。
// 保存できないブラウザ（プライベートモードなど）でも動くよう、失敗は黙って無視する。

import { isRoomCode } from "./config.js";

const NAME_KEY = "n1on.name";
const TOKEN_PREFIX = "n1on.tok.";
const BANNER_KEY = "n1on.banner.closedAt";
const GUIDE_KEY = "n1on.guide.seen";
const HINT_PREFIX = "n1on.hint.";
const HINT_KINDS = ["select", "vote"];

const NAME_MAX = 12;   // 名前の入力欄の maxlength（views/title.js）と同じ
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const TOKEN_MAX = 20;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function get(store, key) { try { return store.getItem(key); } catch (e) { return null; } }
function set(store, key, value) { try { store.setItem(key, value); } catch (e) { /* noop */ } }
function del(store, key) { try { store.removeItem(key); } catch (e) { /* noop */ } }
function local() { try { return window.localStorage; } catch (e) { return null; } }

// 名前：制御文字を除き、前後の空白（全角の空白も）を除いて、12文字まで
export function cleanName(raw) {
  const s = String(raw == null ? "" : raw).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return Array.from(s).slice(0, NAME_MAX).join("");
}
export function loadName() {
  const ls = local();
  if (!ls) return "";
  const raw = get(ls, NAME_KEY);
  if (raw == null) return "";
  const name = cleanName(raw);
  if (name !== raw) { if (name) set(ls, NAME_KEY, name); else del(ls, NAME_KEY); }
  return name;
}
export function saveName(name) {
  const ls = local();
  if (!ls) return;
  const n = cleanName(name);
  if (n) set(ls, NAME_KEY, n); else del(ls, NAME_KEY);
}

// 合言葉
function readToken(raw) {
  if (typeof raw !== "string") return null;
  if (UUID_RE.test(raw)) return { t: raw, at: 0, legacy: true };   // 以前の形（文字列だけ）
  try {
    const o = JSON.parse(raw);
    if (o && typeof o.t === "string" && UUID_RE.test(o.t) && Number.isFinite(o.at) && o.at > 0) return { t: o.t, at: o.at };
  } catch (e) { /* 形が違う */ }
  return null;
}
export function getToken(code) {
  const ls = local();
  if (!ls || !isRoomCode(code)) return "";
  const tok = readToken(get(ls, TOKEN_PREFIX + code));
  return tok ? tok.t : "";
}
export function setToken(code, token) {
  const ls = local();
  if (!ls || !isRoomCode(code) || typeof token !== "string" || !UUID_RE.test(token)) return;
  set(ls, TOKEN_PREFIX + code, JSON.stringify({ t: token, at: Date.now() }));
}
// 起動時に1回：古い・形の違う合言葉を消し（以前の形の文字列は、いまの時刻を付けて残す）、読めないバナーの時刻も消す
export function pruneStorage() {
  const ls = local();
  if (!ls) return;
  loadBannerClosedAt();
  [GUIDE_KEY, ...HINT_KINDS.map(k => HINT_PREFIX + k)].forEach(k => { const v = get(ls, k); if (v != null && v !== "1") del(ls, k); });
  const now = Date.now();
  const keep = [];
  let keys = [];
  try { keys = Object.keys(ls).filter(k => k.startsWith(TOKEN_PREFIX)); } catch (e) { return; }
  for (const k of keys) {
    const tok = readToken(get(ls, k));
    const code = k.slice(TOKEN_PREFIX.length);
    if (!tok || !isRoomCode(code) || tok.at > now || (!tok.legacy && now - tok.at > TOKEN_TTL_MS)) { del(ls, k); continue; }
    if (tok.legacy) { tok.at = now; set(ls, k, JSON.stringify({ t: tok.t, at: now })); }
    keep.push({ k, at: tok.at });
  }
  keep.sort((a, b) => b.at - a.at).slice(TOKEN_MAX).forEach(x => del(ls, x.k));
}

// バナーの × を押した時刻（無い・読めない・未来・数でないときは 0 で、その値は消す）
export function loadBannerClosedAt() {
  const ls = local();
  if (!ls) return 0;
  const raw = get(ls, BANNER_KEY);
  if (raw == null) return 0;
  const at = Number(raw);
  if (Number.isFinite(at) && at > 0 && at <= Date.now()) return at;
  del(ls, BANNER_KEY);
  return 0;
}
export function saveBannerClosedAt(at) {
  const ls = local();
  if (ls) set(ls, BANNER_KEY, String(Math.floor(at)));
}


// 遊び方ガイドを一度閉じたか・初回だけのヒントを一度出したか（値は "1" だけ。読めないものは「まだ」として扱う）
function seen(key) { const ls = local(); return !!ls && get(ls, key) === "1"; }
function markSeen(key) { const ls = local(); if (ls) set(ls, key, "1"); }
export function loadGuideSeen() { return seen(GUIDE_KEY); }
export function saveGuideSeen() { markSeen(GUIDE_KEY); }
export function loadHintSeen(kind) { return HINT_KINDS.includes(kind) && seen(HINT_PREFIX + kind); }
export function saveHintSeen(kind) { if (HINT_KINDS.includes(kind)) markSeen(HINT_PREFIX + kind); }
