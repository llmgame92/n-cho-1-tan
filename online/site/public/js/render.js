// N長1短 online の画面: 描画の土台。render() が上のバー・本体（#app）・下の決定ボタン・バナーを S から描き直す。
// 残り時間の表示は描き直さずに数字だけ更新する（startTimers）。
//
// 部屋の画面（ロビー〜最終結果）は3段（body.shell。online.css）：
//   上（固定）  #topbar（退出・遊び方・音）＋ #fixed-top（回戦の帯・テーマの札つきの短所）
//   真ん中      #app（ここだけスクロール。下に続きがあれば下端をぼかし、「↓ 手札はあとN枚」の札 #scroll-cue を出す）
//   下（固定）  #sticky-bar（その画面で押すボタン）
// キーボードが開いたら（visualViewport の高さが縮んだら）固定を外す（body.kb-open）。入力欄にボタンが重ならないように。

import { APP_VERSION } from "./config.js";
import { S, secondsLeft } from "./state.js";
import { SFX } from "./sfx.js";
import { renderBanner } from "./banner.js";
import { findByKey, focusQuietly, keyOf } from "./focus.js";
import { viewDown, viewQueue, viewTitle } from "./views/title.js";
import { viewRoom } from "./views/room.js";
import { esc } from "./util.js";

function renderTopbar() {
  const bar = document.getElementById("topbar-inner");
  // 狭い幅でも1行に収める：ロゴは部屋の中では隠し、ボタンの文字は読み上げだけにする（online.css）
  bar.innerHTML =
      '<div class="topbar-left">' +
        (S.screen !== "title" ? '<button type="button" class="btn subtle tb-btn" data-action="leave"><span aria-hidden="true">←</span> 退出</button>' : '') +
        '<span class="brand-mini">◆ N長1短 online</span>' +
      '</div>' +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle tb-btn" data-action="open-guide" data-key="guide-top"><span aria-hidden="true">🔰</span><span class="tb-label"> 遊び方</span></button>' +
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

// 部屋の画面は views が { top, main, bar, cue } を返す。タイトル・マッチング・つながらない画面は本体だけ
function screenParts() {
  if (S.screen === "title") return { main: viewTitle() };
  if (S.screen === "queue") return { main: viewQueue() };
  if (S.screen === "down") return { main: viewDown() };
  return viewRoom();
}

let cueKind = "";
let lastTopHtml = "";
function renderScreen() {
  const parts = screenParts();
  const shell = S.screen === "room" && !!S.view;
  document.body.classList.toggle("shell", shell);
  const top = document.getElementById("fixed-top");
  top.hidden = !parts.top;
  const topHtml = parts.top ? '<div class="fixed-top-inner">' + parts.top + '</div>' : "";
  // 上の固定の段は、中身が変わったときだけ作り直す（2枚目の短所をめくる動きなどを、描き直しで途中で切らない）
  if (lastTopHtml !== topHtml) { top.innerHTML = topHtml; lastTopHtml = topHtml; }
  const app = document.getElementById("app");
  app.classList.toggle("scroll", shell);   // mockup.html の3段の骨組みと同じ名前（.shell / .fixed-top / .scroll / .action-bar）
  app.innerHTML = parts.main || "";
  const bar = document.getElementById("sticky-bar");
  if (parts.bar) {
    bar.hidden = false;
    bar.innerHTML = '<div class="sticky-bar-inner">' + parts.bar + '</div>';
    document.body.classList.add("has-sticky");
  } else {
    bar.hidden = true;
    bar.innerHTML = "";
    document.body.classList.remove("has-sticky");
  }
  cueKind = shell ? (parts.cue || "more") : "";
}

// 真ん中の段の下に続きがあるか。あれば下端をぼかし、「↓ 手札はあとN枚」「↓ 回答はあとN人」の札を出す
const CUE = {
  hand: { sel: ".hand-grid .card-btn", text: n => "手札はあと" + n + "枚" },
  answers: { sel: ".vote-pick", text: n => "回答はあと" + n + "人" },
  settings: { sel: "", text: () => "" },
  more: { sel: "", text: () => "" }
};
function updateCue() {
  const cue = document.getElementById("scroll-cue");
  const app = document.getElementById("app");
  if (!cue || !app) return;
  const scrolls = !!cueKind && getComputedStyle(app).overflowY !== "visible" && !document.body.classList.contains("kb-open");
  const rest = scrolls ? app.scrollHeight - app.scrollTop - app.clientHeight : 0;
  if (rest <= 8) { cue.hidden = true; return; }
  const def = CUE[cueKind] || CUE.more;
  const edge = app.getBoundingClientRect().bottom - 28;
  // 下にあって見えていない（真ん中より下が隠れている）カードの数
  const n = def.sel ? Array.from(app.querySelectorAll(def.sel)).filter(el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 > edge; }).length : 0;
  const text = "↓ " + (n > 0 ? def.text(n) : cueKind === "settings" ? "設定がまだあります" : "下に続きがあります");
  const html = '<span class="more">' + esc(text) + '</span>';
  if (cue.innerHTML !== html) cue.innerHTML = html;
  cue.hidden = false;
}

// 描き直す範囲（この中のフォーカスは、描き直した後に同じ名前の要素へ戻す。focus.js）
const REDRAWN = ["topbar-inner", "conn-strip", "fixed-top", "app", "sticky-bar"];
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

  const app = document.getElementById("app");
  const keepScroll = S.screen === "room" ? app.scrollTop : 0;   // 真ん中の段だけスクロールするので、描き直しても位置を保つ
  renderTopbar();
  renderConnStrip();
  renderScreen();
  if (keepScroll) app.scrollTop = keepScroll;
  document.querySelectorAll(".app-version").forEach(el => { el.textContent = APP_VERSION; });
  renderBanner();
  animateBars();
  // いまの画面を body の data 属性に出す（CSS と自動試験が読むだけ。値は決まった語と数字だけ）
  const b = document.body.dataset;
  b.screen = S.screen;
  b.status = S.view ? String(S.view.status) : "";
  b.round = S.view ? String(Number(S.view.round) || 0) : "";
  b.conn = S.screen === "room" ? S.connState : "";
  tickTimers();
  fitSticky();
  updateCue();

  const screen = S.screen + "/" + (S.view ? S.view.status + S.view.round : "");
  const screenChanged = renderedScreen !== "" && screen !== renderedScreen;   // 開いた直後（1回目）は移さない
  renderedScreen = screen;
  const h = document.querySelector("#fixed-top h1") || document.querySelector("#app h1");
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

// 下の決定ボタンの実際の高さを --sticky-h に入れる（トースト・ぼかしの札をその上に置く。CSSOM なので CSP に触れない）
function fitSticky() {
  const sticky = document.getElementById("sticky-bar");
  if (sticky) document.body.style.setProperty("--sticky-h", (sticky.hidden ? 0 : sticky.offsetHeight) + "px");
}

// キーボードが開いているか：入力欄にフォーカスがあり、見えている高さ（visualViewport）が、入力していないときの高さより
// 120px 以上縮んでいるとき。開いていれば body.kb-open で3段の固定を外す（online.css）
let fullHeight = 0;
let lastWidth = 0;
function editing() {
  const el = document.activeElement;
  return !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["button", "checkbox", "radio", "submit"].includes(el.type)));
}
function checkKeyboard() {
  const vv = window.visualViewport;
  const h = vv ? vv.height : window.innerHeight;
  if (window.innerWidth !== lastWidth) { lastWidth = window.innerWidth; fullHeight = 0; }   // 向きを変えた
  const typing = editing();
  if (!typing || !fullHeight) fullHeight = typing ? Math.max(fullHeight, h) : h;
  const open = typing && h < fullHeight - 120;
  if (document.body.classList.contains("kb-open") !== open) {
    document.body.classList.toggle("kb-open", open);
    if (open) { const el = document.activeElement; try { el.scrollIntoView({ block: "center" }); } catch (e) { /* noop */ } }
  }
  fitSticky();
  updateCue();
}

export function initRender() {
  const sticky = document.getElementById("sticky-bar");
  if (window.ResizeObserver) new ResizeObserver(() => { fitSticky(); updateCue(); }).observe(sticky);
  window.addEventListener("resize", checkKeyboard);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", checkKeyboard);
  document.addEventListener("focusin", checkKeyboard);
  document.addEventListener("focusout", () => setTimeout(checkKeyboard, 0));
  document.getElementById("app").addEventListener("scroll", updateCue, { passive: true });
  checkKeyboard();
  setInterval(tickTimers, 250);
  document.addEventListener("compositionstart", () => { S.composing = true; });
  document.addEventListener("compositionend", () => {
    S.composing = false;
    if (S.renderPending) { S.renderPending = false; setTimeout(render, 0); }
  });
}
