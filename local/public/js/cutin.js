// N長1短ゲーム（1台で遊ぶ版）: テーマ・回戦のカットインと、N長2短の短所②をめくる演出を出す。
// 出し方（順番・時間・タップで次へ・Esc で閉じる・出た直後のタップの受け止め・動きを減らす設定）はオンライン版と同じ
// js/ui/cutin.js（正本は shared/ui/cutin.js）。中身は views/cutin.js。
// ・画面（#app）とは別の #cutin に出す（画面は後ろで出来上がっていて、消えたらすぐ操作できる）
// ・この版は時間制限が無いので、長さは js/ui/parts.js の CUTIN_MS（オンライン版のサーバーと同じ値）
import { SFX } from "./sfx.js";
import { announce } from "./ui.js";
import { createCutin } from "./ui/cutin.js";

const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ctl = createCutin({
  box: () => document.getElementById("cutin"),
  sfx: SFX,
  announce,
  reduced: reducedMotion
});

export function cutinActive() { return ctl.active(); }

// items：views/cutin.js の themeCutin()・roundCutin()・revealCutin() の戻り値の配列。done：全部閉じた後に呼ぶ
// opts.solid：地を塗りつぶす（後ろが「端末を渡す」画面のとき、重ねて見せない）
export function playCutins(items, done, opts = {}) { ctl.play(items, done, opts); }

// silent：次のカットインを出す前の片付け（閉じた後の処理は呼ばない）
export function closeCutins({ silent = false } = {}) { ctl.close({ silent }); }

// main.js がタップ・Enter・Space で呼ぶ：次へ（出た直後は受け止めるだけ）。戻り値：受け止めたか
export function dismissCutinByUser() { return ctl.next(); }
