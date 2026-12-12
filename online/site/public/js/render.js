// N長1短 online の画面: 描画の土台：render()・上のバー・下の決定ボタン・残り時間の表示・ルール説明の開閉・音の ON/OFF。

import { APP_VERSION } from "./config.js";
import { S } from "./state.js";
import { esc } from "./util.js";
import { renderBanner } from "./banner.js";
import { me } from "./actions.js";
import { viewDown, viewQueue, viewTitle } from "./views/title.js";
import { viewRoom } from "./views/room.js";

export function openRuleModal() { SFX.select(); document.getElementById("rule-modal").classList.add("show"); }
export function closeRuleModal() { SFX.deselect(); document.getElementById("rule-modal").classList.remove("show"); }

export function toggleSound() {
  SFX.enabled = !SFX.enabled;
  if (SFX.enabled) SFX.select();
  render();
}

// ---------------------------------------------------------------------------
// 表示
// ---------------------------------------------------------------------------
function secondsLeft(deadline) {
  if (!deadline) return null;
  return Math.max(0, Math.ceil((deadline - (Date.now() + S.offset)) / 1000));
}
export function timerHtml(deadline, label) {
  if (!deadline) return "";
  return '<span class="pill timer-pill" data-deadline="' + deadline + '">' + esc(label || "残り") + ' <strong class="timer-num">' + secondsLeft(deadline) + '</strong>秒</span>';
}
setInterval(() => {
  document.querySelectorAll("[data-deadline]").forEach(el => {
    const n = secondsLeft(Number(el.getAttribute("data-deadline")));
    const num = el.querySelector(".timer-num");
    if (num) num.textContent = n;
    el.classList.toggle("timer-urgent", n !== null && n <= 10);
  });
  const q = document.getElementById("queue-countdown");
  if (q && S.queue) q.textContent = Math.max(0, Math.ceil((S.queue.startAt - (Date.now() + S.offset)) / 1000));
}, 250);

function renderTopbar() {
  const bar = document.getElementById("topbar");
  const v = S.view;
  const inGame = S.screen === "room" && v && v.status !== "lobby";
  bar.innerHTML =
    '<div class="topbar-inner">' +
      '<div class="topbar-left">' +
        (S.screen !== "title" ? '<button type="button" class="btn subtle" onclick="leaveRoom()">← 退出</button>' : '') +
        '<span class="brand-mini">◆ N長1短 online</span>' +
        (inGame && v.round ? '<span class="pill">Round ' + v.round + ' / ' + v.maxRounds + '</span>' : '') +
        (S.connState === "reconnecting" ? '<span class="pill conn-bad">再接続中…</span>' : '') +
      '</div>' +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle" onclick="openRuleModal()">📖 ルール</button>' +
        '<button type="button" class="sound-btn ' + (SFX.enabled ? '' : 'off') + '" onclick="toggleSound()">' + (SFX.enabled ? '🔊 音 ON' : '🔇 音 OFF') + '</button>' +
      '</div>' +
    '</div>';
}

function renderStickyBar() {
  const bar = document.getElementById("sticky-bar");
  const v = S.view;
  const p = me();
  if (S.screen === "room" && v && v.status === "select" && p && !p.submitted) {
    bar.style.display = "block";
    bar.innerHTML =
      '<div class="sticky-bar-inner">' +
        '<span class="pill">選択中：' + S.sel.length + '枚</span>' +
        '<button type="button" class="btn primary" style="flex:1; max-width:340px;" onclick="submitSelection()">この' + S.sel.length + '枚で決定する</button>' +
      '</div>';
  } else {
    bar.style.display = "none";
    bar.innerHTML = "";
  }
}

// 入力中に書き換えるとフォーカスと変換が消えるので、入力欄の状態を残して描き直す
export function render() {
  if (S.composing) { S.renderPending = true; return; }
  const active = document.activeElement;
  const focusId = active && active.id && (active.tagName === "INPUT" || active.tagName === "TEXTAREA") ? active.id : null;
  const selStart = focusId ? active.selectionStart : null;
  const selEnd = focusId ? active.selectionEnd : null;

  renderTopbar();
  renderStickyBar();
  const app = document.getElementById("app");
  if (S.screen === "title") app.innerHTML = viewTitle();
  else if (S.screen === "queue") app.innerHTML = viewQueue();
  else if (S.screen === "down") app.innerHTML = viewDown();
  else app.innerHTML = viewRoom();
  document.querySelectorAll(".app-version").forEach(el => { el.textContent = APP_VERSION; });
  renderBanner();
  animateBars();

  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) { el.focus(); try { el.setSelectionRange(selStart, selEnd); } catch (e) { /* noop */ } }
  }
}
document.addEventListener("compositionstart", () => { S.composing = true; });
document.addEventListener("compositionend", () => {
  S.composing = false;
  if (S.renderPending) { S.renderPending = false; setTimeout(render, 0); }
});

function animateBars() {
  requestAnimationFrame(() => {
    document.querySelectorAll(".bar-fill[data-pct]").forEach(el => { el.style.width = el.getAttribute("data-pct") + "%"; });
  });
}
