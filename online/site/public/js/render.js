// N長1短 online の画面: 描画の土台。render() が上のバー・本体（#app）・下の決定ボタン・バナーを S から描き直す。
// 残り時間の表示は描き直さずに数字だけ更新する（startTimers）。

import { APP_VERSION } from "./config.js";
import { S, me, secondsLeft } from "./state.js";
import { SFX } from "./sfx.js";
import { renderBanner } from "./banner.js";
import { viewDown, viewQueue, viewTitle } from "./views/title.js";
import { viewRoom } from "./views/room.js";

function renderTopbar() {
  const bar = document.getElementById("topbar-inner");
  const v = S.view;
  const inGame = S.screen === "room" && v && v.status !== "lobby";
  bar.innerHTML =
      '<div class="topbar-left">' +
        (S.screen !== "title" ? '<button type="button" class="btn subtle" data-action="leave">← 退出</button>' : '') +
        '<span class="brand-mini">◆ N長1短 online</span>' +
        (inGame && v.round ? '<span class="pill">Round ' + Number(v.round) + ' / ' + Number(v.maxRounds) + '</span>' : '') +
      '</div>' +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle" data-action="open-rules">📖 ルール</button>' +
        '<button type="button" class="sound-btn ' + (SFX.enabled ? '' : 'off') + '" data-action="toggle-sound">' + (SFX.enabled ? '🔊 音 ON' : '🔇 音 OFF') + '</button>' +
      '</div>';
}

// 部屋の画面の上の帯（再接続中・別のタブで開いている・通信のエラー）。上のバーの中にあるので、下へ送っても見える。
const CONN_TEXT = {
  offline: "オフラインです。回線が戻ると自動でつなぎ直します",
  limited: "サーバーの今日の上限に達しています（毎日 午前9時に戻ります）。つなぎ直しを続けます",
  server: "サーバーにつながりません。自動でつなぎ直しています"
};
function renderConnStrip() {
  const el = document.getElementById("conn-strip");
  const st = S.screen === "room" ? S.connState : "ok";
  let html = "";
  if (st === "reconnecting") {
    const reason = S.reconn.reason;
    const wait = S.reconn.nextAt > Date.now();
    html =
      '<span class="conn-strip-text">⚠ ' + (CONN_TEXT[reason] || "接続が切れました。自動でつなぎ直しています") +
        (wait && reason !== "offline" ? '<span class="conn-count">（あと <span data-retry-at="' + Number(S.reconn.nextAt) + '">' + Math.max(1, Math.ceil((S.reconn.nextAt - Date.now()) / 1000)) + '</span> 秒）</span>' : '…') +
      '</span>' +
      '<button type="button" class="btn subtle" data-action="reconnect-now">今すぐつなぐ</button>';
  } else if (st === "connecting" && S.view) {
    html = '<span class="conn-strip-text">つないでいます…</span>';
  } else if (st === "replaced") {
    html = '<span class="conn-strip-text">⚠ このゲームは別のタブ（または別の端末）で開いています</span>' +
      '<button type="button" class="btn primary" data-action="reconnect-now">このタブで続ける</button>';
  } else if (st === "failed") {
    html = '<span class="conn-strip-text">⚠ 通信でエラーが起きました（自動ではつなぎ直しません）</span>' +
      '<button type="button" class="btn subtle" data-action="reconnect-now">もう一度つなぐ</button>';
  }
  el.hidden = !html;
  el.classList.toggle("conn-strip--alert", st === "replaced" || st === "failed");
  if (el.innerHTML !== html) el.innerHTML = html;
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
  renderConnStrip();
  renderStickyBar();
  renderApp();
  document.querySelectorAll(".app-version").forEach(el => { el.textContent = APP_VERSION; });
  renderBanner();
  animateBars();
  // いまの画面を body の data 属性に出す（CSS と自動試験が読むだけ。値は決まった語と数字だけ）
  const b = document.body.dataset;
  b.screen = S.screen;
  b.status = S.view ? String(S.view.status) : "";
  b.round = S.view ? String(Number(S.view.round) || 0) : "";
  b.conn = S.screen === "room" ? S.connState : "";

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
  document.querySelectorAll("[data-retry-at]").forEach(el => {
    el.textContent = Math.max(1, Math.ceil((Number(el.getAttribute("data-retry-at")) - Date.now()) / 1000));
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
