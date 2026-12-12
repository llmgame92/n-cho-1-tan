// N長1短ゲーム（1台で遊ぶ版）: テーマ・回戦のカットインを出す。
//
// ・画面（#app）とは別の #cutin に出す（画面は後ろで出来上がっていて、消えたらすぐ操作できる）
// ・1つずつ順に出し、時間が来たら次へ。タップ（クリック）・Esc で残りもまとめて閉じる
// ・出た直後の 0.4 秒のタップは無視する（前の画面のボタンを連打したときに、すぐ閉じてしまわないように）
// ・「動きを減らす」設定の端末では、動かさずに1つ1秒だけ出す
// ・文は読み上げにも流す（#cutin 自体は aria-hidden）。効果音は SFX（音 OFF なら鳴らない）
import { SFX } from "./sfx.js";
import { announce } from "./ui.js";

const TAP_GUARD_MS = 400;
const REDUCED_MS = 1000;

const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let queue = [];
let timer = null;
let shownAt = 0;
let onDone = null;
let solid = false;

function el() {
  return document.getElementById("cutin");
}

export function cutinActive() {
  const c = el();
  return !!c && !c.hidden;
}

function showNext() {
  const c = el();
  clearTimeout(timer);
  timer = null;
  const item = queue.shift();
  if (!c || !item) { finish(); return; }
  const still = reducedMotion();
  c.className = "cutin" + (item.kind === "round" ? " round-cut" : "") + (solid ? " solid" : "") + (still ? " still" : "");
  c.innerHTML = '<div class="cutin-body">' + item.html + '</div><div class="cutin-skip">タップで閉じる</div>';
  c.hidden = false;
  shownAt = performance.now();
  SFX.cutin();
  announce(item.text);
  timer = setTimeout(showNext, still ? REDUCED_MS : item.ms);
}

function finish() {
  clearTimeout(timer);
  timer = null;
  queue = [];
  const c = el();
  if (c) {
    c.hidden = true;
    c.innerHTML = "";
  }
  const fn = onDone;
  onDone = null;
  if (fn) fn();
}

// items：views/cutin.js の themeCutin()・roundCutin() の戻り値の配列。done：全部閉じた後に呼ぶ
// opts.solid：地を塗りつぶす（後ろが「端末を渡す」画面のとき、重ねて見せない）
export function playCutins(items, done, opts = {}) {
  closeCutins({ silent: true });
  solid = !!opts.solid;
  queue = items.slice();
  onDone = done || null;
  showNext();
}

// silent：次のカットインを出す前の片付け（閉じた後の処理は呼ばない）
export function closeCutins({ silent = false } = {}) {
  if (silent) onDone = null;
  if (!cutinActive() && !queue.length) { if (!silent) finish(); return; }
  finish();
}

// main.js がタップ・Esc で呼ぶ。出た直後なら何もしない（戻り値：閉じたか）
export function dismissCutinByUser() {
  if (!cutinActive()) return false;
  if (performance.now() - shownAt < TAP_GUARD_MS) return true;   // 受け止めるが閉じない
  finish();
  return true;
}
