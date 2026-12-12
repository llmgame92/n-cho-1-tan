// N長1短 online の画面: 描画の土台。render() が上のバー・本体（#app）・下の決定ボタン・バナーを S から描き直す。
// 残り時間の表示は描き直さずに数字だけ更新する（startTimers）。

import { APP_VERSION } from "./config.js";
import { S, me, secondsLeft } from "./state.js";
import { SFX } from "./sfx.js";
import { renderBanner } from "./banner.js";
import { viewDown, viewQueue, viewTitle } from "./views/title.js";
import { viewRoom } from "./views/room.js";

function renderTopbar() {
  const bar = document.getElementById("topbar");
  const v = S.view;
  const inGame = S.screen === "room" && v && v.status !== "lobby";
  bar.innerHTML =
    '<div class="topbar-inner">' +
      '<div class="topbar-left">' +
        (S.screen !== "title" ? '<button type="button" class="btn subtle" data-action="leave">← 退出</button>' : '') +
        '<span class="brand-mini">◆ N長1短 online</span>' +
        (inGame && v.round ? '<span class="pill">Round ' + Number(v.round) + ' / ' + Number(v.maxRounds) + '</span>' : '') +
        (S.connState === "reconnecting" ? '<span class="pill conn-bad">再接続中…</span>' : '') +
      '</div>' +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle" data-action="open-rules">📖 ルール</button>' +
        '<button type="button" class="sound-btn ' + (SFX.enabled ? '' : 'off') + '" data-action="toggle-sound">' + (SFX.enabled ? '🔊 音 ON' : '🔇 音 OFF') + '</button>' +
      '</div>' +
    '</div>';
}

function renderStickyBar() {
  const bar = document.getElementById("sticky-bar");
  const v = S.view;
  const p = me();
  if (S.screen === "room" && v && v.status === "select" && p && !p.submitted) {
    bar.hidden = false;
    bar.innerHTML =
      '<div class="sticky-bar-inner">' +
        '<span class="pill">選択中：' + S.sel.length + '枚</span>' +
        '<button type="button" class="btn primary sticky-submit" data-action="submit-selection">この' + S.sel.length + '枚で決定する</button>' +
      '</div>';
  } else {
    bar.hidden = true;
    bar.innerHTML = "";
  }
}

function renderApp() {
  const app = document.getElementById("app");
  if (S.screen === "title") app.innerHTML = viewTitle();
  else if (S.screen === "queue") app.innerHTML = viewQueue();
  else if (S.screen === "down") app.innerHTML = viewDown();
  else app.innerHTML = viewRoom();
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
  renderApp();
  document.querySelectorAll(".app-version").forEach(el => { el.textContent = APP_VERSION; });
  renderBanner();
  animateBars();

  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) { el.focus(); try { el.setSelectionRange(selStart, selEnd); } catch (e) { /* noop */ } }
  }
}

// 開票バーの長さ（幅だけは CSSOM で入れる。CSP の style-src に触れない）
function animateBars() {
  requestAnimationFrame(() => {
    document.querySelectorAll(".bar-fill[data-pct]").forEach(el => {
      const pct = Math.max(0, Math.min(100, Number(el.getAttribute("data-pct")) || 0));
      el.style.width = pct + "%";
    });
  });
}

// 残り時間（data-deadline を持つ要素）とマッチングの残り秒数を 0.25 秒ごとに数字だけ書き換える
function tickTimers() {
  document.querySelectorAll("[data-deadline]").forEach(el => {
    const n = secondsLeft(Number(el.getAttribute("data-deadline")));
    const num = el.querySelector(".timer-num");
    if (num) num.textContent = n;
    el.classList.toggle("timer-urgent", n !== null && n <= 10);
  });
  const q = document.getElementById("queue-countdown");
  if (q && S.queue) q.textContent = Math.max(0, Math.ceil((S.queue.startAt - (Date.now() + S.offset)) / 1000));
}

export function initRender() {
  setInterval(tickTimers, 250);
  document.addEventListener("compositionstart", () => { S.composing = true; });
  document.addEventListener("compositionend", () => {
    S.composing = false;
    if (S.renderPending) { S.renderPending = false; setTimeout(render, 0); }
  });
}
