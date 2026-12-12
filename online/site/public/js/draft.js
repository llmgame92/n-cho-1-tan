// N長1短 online の画面: 書きかけ（自作カードの入力・選んでいる手札・JOKER の文）をサーバーへ下書き（draft）として送り、
// 読み込み直したとき・つなぎ直したときに state の you.draft から戻す。
// 締め切りまでに出さなかったときは、サーバーが CPU より先にこの下書きを使う（docs/PROTOCOL.md・core の handlers.js）。
// 送るのは1秒に1回まで（回数制限：1秒10通・1分120通）。最後の変更は必ず送る（後ろにまとめる）。

import { S, blankCustom, me } from "./state.js";
import * as net from "./net.js";

const DRAFT_MIN_MS = 1200;
const CARD_MAX = 30;
let lastSent = 0;
let timer = null;

function draftMessage() {
  const v = S.view;
  const p = me();
  if (!v || !p) return null;
  if (v.status === "custom" && !p.customDone) return { type: "draft", cards: S.custom.map(c => ({ kind: c.kind, text: c.text })) };
  if (v.status === "select" && !p.submitted) return { type: "draft", indices: S.sel.slice(), jokerText: S.jokerText };
  return null;
}

function flush() {
  timer = null;
  const msg = draftMessage();
  if (msg && net.send(msg)) lastSent = Date.now();
}

// 入力・選択が変わったら呼ぶ
export function keepDraft() {
  if (timer) return;   // 送る予定がある：そのときの最新を送る
  timer = setTimeout(flush, Math.max(0, lastSent + DRAFT_MIN_MS - Date.now()));
}

// ページを離れる・隠れるとき：待たずに最新を送る（読み込み直しの直前の入力を落とさない。1通だけなので回数制限に触れない）
export function flushDraftNow() { if (timer) { clearTimeout(timer); flush(); } }

// 段階が変わった・部屋を出た：送る予定を捨てる（前の段階の内容を次の段階へ送らない）
export function dropDraft() { clearTimeout(timer); timer = null; }

// 段階が変わった直後（読み込み直し・つなぎ直しを含む）に呼ぶ。サーバーの下書きがあれば入力欄と選択へ戻す
export function restoreDraft(v) {
  const d = v.you && v.you.draft;
  if (!d || typeof d !== "object") return false;
  const clip = s => Array.from(String(s || "")).slice(0, CARD_MAX).join("");
  if (v.status === "custom" && Array.isArray(d.cards) && d.cards.length) {
    const base = blankCustom();
    S.custom = base.map((c, i) => {
      const x = d.cards[i];
      return x && typeof x === "object" ? { kind: x.kind === "flaw" ? "flaw" : "strength", text: clip(x.text) } : c;
    });
    return true;
  }
  if (v.status === "select" && Array.isArray(d.indices)) {
    const hand = v.you.hand || [];
    S.sel = d.indices.filter((i, k) => Number.isInteger(i) && i >= 0 && i < hand.length && !hand[i].contra && d.indices.indexOf(i) === k)
      .slice(0, Number(v.you.maxPick) || hand.length);   // 今回の上限（残りの回戦の分を残す）まで
    S.jokerText = clip(d.jokerText);
    return true;
  }
  return false;
}
