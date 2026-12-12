// N長1短 online の画面: 描画の土台。render() が上のバー・本体（#app）・下の決定ボタン・バナーを S から描き直す。
// 残り時間の表示は描き直さずに数字だけ更新する（startTimers）。

import { APP_VERSION } from "./config.js";
import { S, me, secondsLeft } from "./state.js";
import { SFX } from "./sfx.js";
import { renderBanner } from "./banner.js";
import { findByKey, focusQuietly, keyOf } from "./focus.js";
import { viewDown, viewQueue, viewTitle } from "./views/title.js";
import { viewRoom } from "./views/room.js";

function renderTopbar() {
  const bar = document.getElementById("topbar-inner");
  const v = S.view;
  const inGame = S.screen === "room" && v && v.status !== "lobby";
  // 狭い幅でも1行に収める：ロゴは部屋の中では隠し、ボタンの文字は読み上げだけにする（online.css）
  bar.innerHTML =
      '<div class="topbar-left">' +
        (S.screen !== "title" ? '<button type="button" class="btn subtle tb-btn" data-action="leave"><span aria-hidden="true">←</span> 退出</button>' : '') +
        '<span class="brand-mini">◆ N長1短 online</span>' +
        (inGame && v.round ? '<span class="pill round-pill">Round ' + Number(v.round) + ' / ' + Number(v.maxRounds) + '</span>' : '') +
      '</div>' +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle tb-btn" data-action="open-rules" data-key="rules-top"><span aria-hidden="true">📖</span><span class="tb-label"> ルール</span></button>' +
        '<button type="button" class="sound-btn tb-btn ' + (SFX.enabled ? '' : 'off') + '" aria-pressed="' + SFX.enabled + '" data-action="toggle-sound"><span aria-hidden="true">' + (SFX.enabled ? '🔊' : '🔇') + '</span><span class="tb-label"> ' + (SFX.enabled ? '音 ON' : '音 OFF') + '</span></button>' +
      '</div>';
}

// 部屋の画面の上の帯（再接続中・別のタブで開いている・通信のエラー）。上のバーの中にあるので、下へ送っても見える。
const CONN_TEXT = {
  offline: "オフラインです。回線が戻ると自動でつなぎ直します",
  limited: "サーバーの今日の上限に達しています（毎日 午前9時に戻ります）。つなぎ直しを続けます",
  rate: "接続の回数が多すぎます。少し待ってからつなぎ直します",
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
    document.body.classList.add("has-sticky");
    bar.innerHTML =
      '<div class="sticky-bar-inner">' +
        '<span class="pill">選択中：' + S.sel.length + '枚</span>' +
        '<button type="button" class="btn primary sticky-submit" data-action="submit-selection"' + (S.pending.select ? ' aria-disabled="true" aria-busy="true"' : '') + '>この' + S.sel.length + '枚で決定する</button>' +
      '</div>';
  } else {
    bar.hidden = true;
    bar.innerHTML = "";
    document.body.classList.remove("has-sticky");
  }
}

function renderApp() {
  const app = document.getElementById("app");
  if (S.screen === "title") app.innerHTML = viewTitle();
  else if (S.screen === "queue") app.innerHTML = viewQueue();
  else if (S.screen === "down") app.innerHTML = viewDown();
  else app.innerHTML = viewRoom();
}

// 描き直す範囲（この中のフォーカスは、描き直した後に同じ名前の要素へ戻す。focus.js）
const REDRAWN = ["topbar-inner", "conn-strip", "app", "sticky-bar"];
function inRedrawn(el) { return !!el && REDRAWN.some(id => { const r = document.getElementById(id); return r && r.contains(el); }); }

// 入力中に書き換えるとフォーカスと変換が消えるので、変換中は描き直しを後回しにし、フォーカスと選択範囲を戻す
let renderedScreen = "";   // 前に描いた画面（段階と回まで）。S は render() を呼ぶ前に書き換わっているので、ここで覚えて比べる
export function render() {
  if (S.composing) { S.renderPending = true; return; }
  const active = document.activeElement;
  const had = inRedrawn(active);
  const key = had ? keyOf(active) : null;
  const isText = had && (active.tagName === "INPUT" || active.tagName === "TEXTAREA");
  const selStart = isText ? active.selectionStart : null;
  const selEnd = isText ? active.selectionEnd : null;

  renderTopbar();
  renderConnStrip();
  renderStickyBar();
  renderApp();
  document.querySelectorAll(".app-version").forEach(el => { el.textContent = APP_VERSION; });
  renderBanner();
  animateBars();
  revealFlip();
  // いまの画面を body の data 属性に出す（CSS と自動試験が読むだけ。値は決まった語と数字だけ）
  const b = document.body.dataset;
  b.screen = S.screen;
  b.status = S.view ? String(S.view.status) : "";
  b.round = S.view ? String(Number(S.view.round) || 0) : "";
  b.conn = S.screen === "room" ? S.connState : "";

  const screen = S.screen + "/" + (S.view ? S.view.status + S.view.round : "");
  const screenChanged = renderedScreen !== "" && screen !== renderedScreen;   // 開いた直後（1回目）は移さない
  renderedScreen = screen;
  const h = document.querySelector("#app h1");
  if (!had) {
    // フォーカスがどこにも無い（Safari はボタンを押してもフォーカスしない）まま画面が変わった：その画面の見出しへ
    const now = document.activeElement;
    if (h && screenChanged && (!now || now === document.body)) focusQuietly(h);
    return;
  }
  const el = findByKey(key);
  if (el && !el.disabled) {
    focusQuietly(el);
    if (isText) { try { el.setSelectionRange(selStart, selEnd); } catch (e) { /* noop */ } }
    return;
  }
  // 押したボタンが無くなった（提出した・段階が進んだ）：その画面の見出しへ移す（読み上げの位置を見失わない）
  if (h && (screenChanged || document.activeElement === document.body)) focusQuietly(h);
}

// 開票バーの長さ（幅だけは CSSOM で入れる。CSP の style-src に触れない）。
// 伸びる動きはその開票で1回だけ（描き直しのたびに 0 から伸び直さない）
function animateBars() {
  const bars = document.querySelectorAll(".bar-fill[data-pct]");
  if (!bars.length) return;
  const tag = S.view ? S.view.round + "/" + S.view.status : "";
  const first = S.barsShown !== tag;
  S.barsShown = tag;
  bars.forEach(el => {
    const pct = Math.max(0, Math.min(100, Number(el.getAttribute("data-pct")) || 0));
    if (!first) { el.style.transition = "none"; el.style.width = pct + "%"; return; }
    void el.offsetWidth; // 幅 0 の状態をいったん確定させてから伸ばす（でないと動かない）
    requestAnimationFrame(() => { el.style.width = pct + "%"; });
  });
}

// N長2短の2枚目の短所：めくれる動きを見せるため、裏向きで描いてから次の描画で flipped を付ける（その回で1回だけ）
function revealFlip() {
  const f = document.querySelector(".flip-inner[data-flip-pending]");
  if (!f || !S.view) return;
  S.flipShown = S.view.round;
  void f.offsetWidth;
  requestAnimationFrame(() => requestAnimationFrame(() => f.classList.add("flipped")));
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
  // 下の決定ボタンの実際の高さを --sticky-h に入れる（トーストと本文の下の余白をその上に置く。CSSOM なので CSP に触れない）
  const sticky = document.getElementById("sticky-bar");
  const fit = () => document.body.style.setProperty("--sticky-h", (sticky.hidden ? 0 : sticky.offsetHeight) + "px");
  if (window.ResizeObserver) new ResizeObserver(fit).observe(sticky);
  window.addEventListener("resize", fit);
  fit();
  setInterval(tickTimers, 250);
  document.addEventListener("compositionstart", () => { S.composing = true; });
  document.addEventListener("compositionend", () => {
    S.composing = false;
    if (S.renderPending) { S.renderPending = false; setTimeout(render, 0); }
  });
}
