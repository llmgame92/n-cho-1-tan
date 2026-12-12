// N長1短 online の画面: ルール説明と確認（どちらも <dialog>）の開け閉め。
// showModal() で開くので、外の画面は操作できず、Esc で閉じられ、Tab は中だけを回る。
// 閉じたら開いたボタンへフォーカスを戻す（そのボタンが描き直されていても、同じ名前の要素へ戻す。focus.js）。

import { SFX } from "./sfx.js";
import { findByKey, focusQuietly, keyOf } from "./focus.js";

let openerKey = null;

function dialog() { return document.getElementById("rule-modal"); }

export function openRuleModal() {
  const d = dialog();
  if (!d || d.open) return;
  openerKey = keyOf(document.activeElement);
  SFX.select();
  d.showModal();
  d.scrollTop = 0;
}

export function closeRuleModal() {
  const d = dialog();
  if (d && d.open) d.close();
}

export function initModal() {
  const d = dialog();
  if (!d) return;
  // 枠の外（背景）を押したら閉じる。枠の内側の余白を押したときは閉じない
  d.addEventListener("click", ev => {
    if (ev.target !== d) return;
    const r = d.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) closeRuleModal();
  });
  // 閉じた（ボタン・Esc・背景のどれでも）
  d.addEventListener("close", () => {
    SFX.deselect();
    const el = findByKey(openerKey);
    openerKey = null;
    if (el) focusQuietly(el);
  });
}

// ---------------------------------------------------------------------------
// 確認（退出など）。最初のフォーカスは「続ける」（取り消せない側を既定にしない）。Esc・背景は「続ける」と同じ
// ---------------------------------------------------------------------------
let onYes = null;
let confirmOpenerKey = null;

export function openConfirm(message, yesLabel, yes) {
  const d = document.getElementById("confirm-dialog");
  if (!d || d.open) return;
  confirmOpenerKey = keyOf(document.activeElement);
  document.getElementById("confirm-msg").textContent = message;
  document.getElementById("confirm-yes").textContent = yesLabel;
  onYes = yes;
  SFX.select();
  d.showModal();
}

export function answerConfirm(yes) {
  const d = document.getElementById("confirm-dialog");
  const fn = yes ? onYes : null;
  onYes = null;
  if (d && d.open) d.close();
  if (fn) fn();
}

export function initConfirm() {
  const d = document.getElementById("confirm-dialog");
  if (!d) return;
  d.addEventListener("click", ev => {
    if (ev.target !== d) return;
    const r = d.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) answerConfirm(false);
  });
  d.addEventListener("close", () => {
    onYes = null;
    const el = findByKey(confirmOpenerKey);
    confirmOpenerKey = null;
    if (el) focusQuietly(el);
  });
}
