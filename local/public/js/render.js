// N長1短ゲーム（1台で遊ぶ版）: 画面の描き直し。状態（state.js）から上の帯・本体・下の帯を毎回作り直す。
//
// 画面の切り替え（showScreen）と、同じ画面の描き直し（render）を分けている。
//   画面の切り替え：先頭へスクロールし、見出しにフォーカスを移し、直後の 0.4 秒の入力を無視する
//                  （連打で次の画面のボタンまで押されないように）。前の画面の演出のタイマーは止める。
//   同じ画面の描き直し：フォーカスがあった要素（入力欄なら文字の選択範囲も）を、描き直した後の同じ要素へ戻す。
import { state, MAX_ROUNDS } from "./state.js";
import { SFX } from "./sfx.js";
import { focusKey, focusByKey, focusScreenHeading } from "./ui.js";
import { soloImageDataUrl, soloImageFileName } from "./share-image.js";
import { soloShareText, soloComment } from "./rules.js";
import { n } from "./views/parts.js";
import { viewTitle } from "./views/title.js";
import { viewSoloTurn, viewSoloResult } from "./views/solo.js";
import { viewCover, viewTurn, viewReveal, viewVoteCover, viewVote, viewTally, viewFinal } from "./views/multi.js";
import { viewDeckBody } from "./views/deck.js";

const INPUT_LOCK_MS = 400;

const VIEWS = {
  title: viewTitle,
  solo_turn: viewSoloTurn,
  solo_result: viewSoloResult,
  cover: viewCover,
  turn: viewTurn,
  reveal: viewReveal,
  vote_cover: viewVoteCover,
  vote: viewVote,
  tally: viewTally,
  final: viewFinal
};

const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------------------------------------------------------------------
// 演出のタイマー（画面が変わったら止める。めくっている途中にタイトルへ戻ると、次の画面が揺れていた）
// ---------------------------------------------------------------------------
const screenTimers = new Set();
export function screenTimeout(fn, ms) {
  const seq = state.ui.screenSeq;
  const id = setTimeout(() => {
    screenTimers.delete(id);
    if (state.ui.screenSeq === seq) fn();
  }, ms);
  screenTimers.add(id);
}
function cancelScreenTimers() {
  screenTimers.forEach(id => clearTimeout(id));
  screenTimers.clear();
}

export function inputLocked() {
  return performance.now() < state.ui.inputLockUntil;
}

// ---------------------------------------------------------------------------
// 上の帯・下の帯
// ---------------------------------------------------------------------------
function topbarHtml() {
  const isTitle = state.phase === "title";
  const isMulti = state.setup.mode === "multi" && !isTitle && state.phase.indexOf("solo") !== 0;
  return (
    '<div class="topbar-inner">' +
      '<div class="topbar-left">' +
        (!isTitle ? '<button type="button" class="btn subtle" data-action="go-title">← タイトル</button>' : "") +
        // タイトル画面では本文の大きな題字が h1。ほかの画面ではこの小さな題字を h1 にする
        (isTitle ? '<span class="brand-mini">◆ N長1短ゲーム</span>' : '<h1 class="brand-mini">◆ N長1短ゲーム</h1>') +
        (isMulti ? '<span class="pill">Round ' + n(state.round) + " / " + n(MAX_ROUNDS) + "</span>" : "") +
      "</div>" +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle" data-action="open-rules">📖 ルール</button>' +
        '<button type="button" class="sound-btn' + (SFX.enabled ? "" : " off") + '" data-action="toggle-sound" aria-pressed="' + (SFX.enabled ? "true" : "false") + '">' +
          (SFX.enabled ? "🔊 音 ON" : "🔇 音 OFF") +
        "</button>" +
      "</div>" +
    "</div>"
  );
}

function stickyBarHtml() {
  let n0 = null, action = "", label = "";
  if (state.phase === "solo_turn") {
    n0 = state.solo.selectedIndices.length;
    action = "submit-solo";
    label = "この" + n(n0) + "枚で提出する";
  } else if (state.phase === "turn") {
    n0 = state.players[state.turnIndex].selectedIndices.length;
    action = "submit-turn";
    label = "この" + n(n0) + "枚で決定する";
  }
  if (n0 === null) return null;
  return (
    '<div class="sticky-bar-inner">' +
      '<span class="pill">選択中：' + n(n0) + "枚</span>" +
      '<button type="button" class="btn primary sticky-submit" data-action="' + action + '">' + label + "</button>" +
    "</div>"
  );
}

// ---------------------------------------------------------------------------
// 描き直し
// ---------------------------------------------------------------------------
let renderedSeq = null;

export function showScreen(phase) {
  state.phase = phase;
  state.ui.screenSeq += 1;
  render();
}

// opts.focus：描き直した後にフォーカスを置く要素の鍵（ui.js の focusKey と同じ形）
export function render(opts = {}) {
  const app = document.getElementById("app");
  const topbar = document.getElementById("topbar");
  const bar = document.getElementById("sticky-bar");
  if (!app) return;

  const firstRender = renderedSeq === null;
  const newScreen = renderedSeq !== state.ui.screenSeq;
  const active = document.activeElement;
  const prevKey = newScreen ? null : focusKey(active);
  const sel = !newScreen && active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")
    ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;

  if (newScreen && !firstRender) cancelScreenTimers();

  if (topbar) topbar.innerHTML = topbarHtml();
  if (bar) {
    const html = stickyBarHtml();
    bar.hidden = html === null;
    bar.innerHTML = html || "";
  }
  app.innerHTML = (VIEWS[state.phase] || viewTitle)();
  app.dataset.phase = state.phase;
  renderedSeq = state.ui.screenSeq;

  // デッキ編集を開いていれば、その中身も今の状態に合わせる
  const deck = document.getElementById("deck-modal");
  if (deck && deck.open) renderDeckBody();

  afterRender();

  if (newScreen) {
    if (firstRender) return;
    state.ui.inputLockUntil = performance.now() + INPUT_LOCK_MS;
    window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    focusScreenHeading();
  } else if (opts.focus) {
    if (!focusByKey(opts.focus)) focusScreenHeading();
  } else if (prevKey) {
    if (focusByKey(prevKey)) {
      const el = document.activeElement;
      if (sel && sel[0] !== null && typeof el.setSelectionRange === "function") {
        try { el.setSelectionRange(sel[0], sel[1], sel[2]); } catch (e) { /* 種類によっては選択範囲を持たない */ }
      }
    } else if (app.contains(active) || (bar && bar.contains(active))) {
      // 押したボタンが描き直しで消えたとき（例：同票の決着）は、画面の見出しへ
      focusScreenHeading();
    }
  }
}

// デッキ編集のダイアログの中身だけを描き直す（フォーカスは同じ要素へ戻す）
export function renderDeckBody(opts = {}) {
  const body = document.getElementById("deck-modal-body");
  if (!body) return;
  const active = document.activeElement;
  const key = opts.focus || (body.contains(active) ? focusKey(active) : null);
  const sel = active && active.tagName === "INPUT" && body.contains(active) ? [active.selectionStart, active.selectionEnd] : null;
  const scroll = body.parentElement ? body.parentElement.scrollTop : 0;
  body.innerHTML = viewDeckBody();
  if (body.parentElement) body.parentElement.scrollTop = scroll;
  if (key && focusByKey(key, body) && sel && !opts.focus) {
    try { document.activeElement.setSelectionRange(sel[0], sel[1]); } catch (e) { /* noop */ }
  }
}

// 描いた後に DOM を触るもの
function afterRender() {
  // めくった直後：表向きで描いてから、次のフレームで裏返す（動きを見せる）
  const flip = document.querySelector("[data-flip-pending]");
  if (flip) {
    state.ui.flipPending = false;
    void flip.offsetWidth;
    requestAnimationFrame(() => flip.classList.add("flipped"));
  }
  // 開票のバー：0 から伸ばす（幅は CSSOM で入れる。style 属性は CSP で使えない）
  const bars = document.querySelectorAll(".bar-fill[data-pct]");
  if (bars.length) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      bars.forEach(el => { el.style.width = Math.max(0, Math.min(100, Number(el.dataset.pct) || 0)) + "%"; });
    }));
  }
  if (state.phase === "solo_result") refreshSoloOutputs();
}

// ---------------------------------------------------------------------------
// ソロの結果画像・投稿文（描き直しても消えないように、描くたびに入れ直す。画像は中身が変わったときだけ作り直す）
// ---------------------------------------------------------------------------
let imageCache = { key: null, url: "" };

export function refreshSoloOutputs() {
  const s = state.solo;
  const key = JSON.stringify([s.position.name, s.visibleFlaw, s.hiddenFlaw, s.hiddenRevealed, s.selectedCards, soloComment(s)]);
  if (imageCache.key !== key) imageCache = { key, url: soloImageDataUrl(s) };
  const img = document.getElementById("solo-img");
  const dl = document.getElementById("solo-dl");
  const pre = document.getElementById("solo-text-preview");
  if (img && img.getAttribute("src") !== imageCache.url) img.src = imageCache.url;
  if (dl) {
    dl.href = imageCache.url;
    dl.download = soloImageFileName(s);
  }
  if (pre) pre.textContent = soloShareText(s);
}
