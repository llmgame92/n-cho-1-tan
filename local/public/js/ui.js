// N長1短ゲーム（1台で遊ぶ版）: 画面の小道具（トースト・読み上げ・コピー・ダイアログ・フォーカスの戻し先）。
import { esc } from "./shared/text.js";
import { SFX } from "./sfx.js";

// ---------------------------------------------------------------------------
// フォーカスの戻し先。描き直すと要素が作り直されるので、要素そのものではなく「同じ要素を探す鍵」を持つ。
// 鍵は id、無ければ data-action と data-index / data-value / data-kind の組。
// ---------------------------------------------------------------------------
export function focusKey(el) {
  if (!el || el === document.body || !(el instanceof Element)) return null;
  if (el.id) return "#" + CSS.escape(el.id);
  const action = el.getAttribute("data-action");
  if (!action) return null;
  let sel = '[data-action="' + CSS.escape(action) + '"]';
  for (const a of ["data-index", "data-value", "data-kind"]) {
    const v = el.getAttribute(a);
    if (v !== null) sel += "[" + a + '="' + CSS.escape(v) + '"]';
  }
  // 同じボタンが上の帯と本文の両方にある（「ルール」など）ので、どの領域のものかも鍵に入れる
  const region = el.closest("#topbar, #app, #sticky-bar, dialog[id]");
  return region ? "#" + CSS.escape(region.id) + " " + sel : sel;
}

export function focusByKey(key, root = document) {
  if (!key) return false;
  let el = null;
  try {
    el = root.querySelector(key);
  } catch (e) {
    return false;
  }
  if (!el || el.disabled || el.closest("[hidden], [inert]")) return false;
  el.focus({ preventScroll: true });
  return document.activeElement === el;
}

// ---------------------------------------------------------------------------
// トーストと読み上げ。
// 開いているダイアログがあれば、その中のトーストに出す（ダイアログの外は操作も読み上げもできなくなるので）。
// 見た目のトーストは aria-hidden にし、読み上げは常に置いてある role="status" の欄に書く。
// ---------------------------------------------------------------------------
let toastTimer = null;
let toastEl = null;

function topDialog() {
  const open = Array.from(document.querySelectorAll("dialog[open]"));
  return open.length ? open[open.length - 1] : null;
}

export function announce(msg) {
  const scope = topDialog() || document;
  const live = scope.querySelector(".sr-status");
  if (!live) return;
  live.textContent = "";
  // 同じ文を続けて出しても読み上げられるように、いったん空にしてから入れる
  requestAnimationFrame(() => { live.textContent = msg; });
}

export function hideToast() {
  clearTimeout(toastTimer);
  document.querySelectorAll(".toast.show").forEach(el => el.classList.remove("show"));
  toastEl = null;
}

export function showToast(msg) {
  const scope = topDialog() || document;
  const el = scope.querySelector(".toast");
  if (!el) return;
  hideToast();
  el.textContent = msg;
  el.classList.add("show");
  toastEl = el;
  toastTimer = setTimeout(() => { if (toastEl) toastEl.classList.remove("show"); toastEl = null; }, 2300);
  announce(msg);
}

// ---------------------------------------------------------------------------
// ダイアログ（<dialog> を showModal() で開く。Esc で閉じる・フォーカスは中に閉じ込められる・閉じたら元の場所へ戻る）
// ---------------------------------------------------------------------------
const returnKeys = new Map();     // ダイアログの id → 開く前にフォーカスがあった要素の鍵
const closeHandlers = new Map();  // ダイアログの id → 閉じたときに呼ぶもの

export function onDialogClose(id, fn) {
  closeHandlers.set(id, fn);
}

// 最後に押されたボタン。Safari（macOS・iOS）はボタンを押してもフォーカスを移さないので、
// ダイアログを閉じた後に戻す先として、フォーカスのある要素が無いときはこれを使う
let lastActivated = null;
export function noteActivation(el) {
  lastActivated = el;
}

export function openDialog(id, { focus } = {}) {
  const dlg = document.getElementById(id);
  if (!dlg || dlg.open) return;
  const active = document.activeElement;
  const from = active && active !== document.body && !(active instanceof HTMLDialogElement) ? active : lastActivated;
  returnKeys.set(id, focusKey(from));
  hideToast();   // 外のトーストがダイアログに重ならないように
  dlg.showModal();
  if (focus) focusByKey(focus, dlg);
}

export function closeDialog(id) {
  const dlg = typeof id === "string" ? document.getElementById(id) : id;
  if (dlg && dlg.open) dlg.close();
}

// main.js がダイアログごとに 'close' イベントで呼ぶ（ボタン・Esc・外側のタップのどれで閉じてもここを通る）
export function handleDialogClosed(dlg) {
  const fn = closeHandlers.get(dlg.id);
  if (fn) fn();
  const key = returnKeys.get(dlg.id);
  returnKeys.delete(dlg.id);
  if (topDialog()) return;
  if (!focusByKey(key)) focusScreenHeading();
}

export function focusScreenHeading() {
  const h = document.querySelector("#app [data-screen-heading]");
  if (h) h.focus({ preventScroll: true });
}

// 確認のダイアログ（window.confirm の代わり）。bodyHtml は esc() を通した HTML。戻り値は Promise<boolean>。
let confirmResolve = null;
export function confirmDialog({ title, bodyHtml = "", okLabel = "OK", cancelLabel = "やめる", danger = false, focusOk = false }) {
  const dlg = document.getElementById("confirm-dialog");
  if (confirmResolve) confirmResolve(false);
  document.getElementById("confirm-title").textContent = title;
  document.getElementById("confirm-body").innerHTML = bodyHtml;
  const ok = document.getElementById("confirm-ok");
  ok.textContent = okLabel;
  ok.classList.toggle("crimson", danger);
  ok.classList.toggle("primary", !danger);
  document.getElementById("confirm-cancel").textContent = cancelLabel;
  return new Promise(resolve => {
    confirmResolve = resolve;
    dlg.returnValue = "";
    openDialog("confirm-dialog", { focus: focusOk ? "#confirm-ok" : "#confirm-cancel" });
  });
}
onDialogClose("confirm-dialog", () => {
  const dlg = document.getElementById("confirm-dialog");
  const r = confirmResolve;
  confirmResolve = null;
  if (r) r(dlg.returnValue === "ok");
});
export function answerConfirm(ok) {
  const dlg = document.getElementById("confirm-dialog");
  dlg.returnValue = ok ? "ok" : "";
  closeDialog(dlg);
}

// ---------------------------------------------------------------------------
// コピー。navigator.clipboard → document.execCommand("copy") の順に試し、どちらもだめなら
// 「選んでコピーしてください」の欄を開く（黙って失敗しない）。
// クリックの直後に呼ぶこと（await の後だと、Safari ではコピーさせてもらえない）。
// ---------------------------------------------------------------------------
function legacyCopy(text) {
  const holder = topDialog() || document.body;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.className = "copy-buffer";
  holder.appendChild(ta);
  const prev = document.activeElement;
  let ok = false;
  try {
    ta.select();
    ta.setSelectionRange(0, text.length);
    ok = document.execCommand("copy") === true;
  } catch (e) {
    ok = false;
  }
  ta.remove();
  if (prev && prev.focus) prev.focus({ preventScroll: true });
  return ok;
}

export function copyText(text, msg) {
  const done = () => { SFX.select(); showToast(msg || "コピーしました"); };
  const fallback = () => {
    if (legacyCopy(text)) done();
    else openCopyFallback(text);
  };
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function" && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(done, fallback);
  } else {
    fallback();
  }
}

export function openCopyFallback(text) {
  const field = document.getElementById("copy-field");
  field.value = text;
  openDialog("copy-dialog", { focus: "#copy-field" });
  field.select();
}

// 置き換えのない HTML の断片（確認ダイアログ用）
export function listHtml(items) {
  return '<ul class="confirm-list">' + items.map(t => "<li>" + esc(t) + "</li>").join("") + "</ul>";
}
