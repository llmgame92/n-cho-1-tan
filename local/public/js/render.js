// N長1短ゲーム（1台で遊ぶ版）: 画面の描き直し。状態（state.js）から上の帯・本体・下の帯を毎回作り直す。
//
// 対戦中・ソロの画面は3段（body.shell。クラス名は設計書の mockup.html にそろえている）：
//   上（固定）：上の帯（#topbar）＋回戦の帯とテーマつきの短所（#game-top.fixed-top）
//   真ん中   ：#app.scroll。ここだけスクロールする。下に続きがあれば、下端をぼかして「↓ 手札はあとN枚」の札（#more-hint の .more）
//   下（固定）：その画面で押すボタン（#sticky-bar.action-bar。iPhone の下端の余白を足す）
// キーボードが開いたとき（入力欄にフォーカスがあり、visualViewport が大きく縮んだとき）と、画面の高さが低いときは、
// 固定を外して普通の1枚のページに戻す（下のボタンが入力欄に重ならないように）。
//
// 画面の切り替え（showScreen）と、同じ画面の描き直し（render）を分けている。
//   画面の切り替え：先頭へスクロールし、見出しにフォーカスを移し、直後の 0.4 秒の入力を無視する
//                  （連打で次の画面のボタンまで押されないように）。前の画面の演出のタイマーは止める。
//   同じ画面の描き直し：フォーカスがあった要素（入力欄なら文字の選択範囲も）を、描き直した後の同じ要素へ戻す。
import { state } from "./state.js";
import { SFX } from "./sfx.js";
import { focusKey, focusByKey, focusScreenHeading } from "./ui.js";
import { soloImageDataUrl, soloImageFileName } from "./share-image.js";
import { soloShareText, soloComment } from "./rules.js";
import { viewTitle } from "./views/title.js";
import { viewSoloTurn, viewSoloResult } from "./views/solo.js";
import { viewCover, viewAllSet, viewTurn, viewReveal, viewVoteCover, viewVote, viewTally, viewFinal } from "./views/multi.js";
import { viewDeckBody } from "./views/deck.js";
import { viewGameTop, viewActionBar } from "./views/frame.js";
import { viewGuideBody } from "./views/guide.js";

const INPUT_LOCK_MS = 400;

const VIEWS = {
  title: viewTitle,
  solo_turn: viewSoloTurn,
  solo_result: viewSoloResult,
  cover: viewCover,
  turn: viewTurn,
  all_set: viewAllSet,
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
  return (
    '<div class="topbar-inner">' +
      '<div class="topbar-left">' +
        (!isTitle ? '<button type="button" class="btn subtle" data-action="go-title">← タイトル</button>' : "") +
        // タイトル画面では本文の大きな題字が h1。ほかの画面ではこの小さな題字を h1 にする
        (isTitle ? '<span class="brand-mini">◆ N長1短ゲーム</span>' : '<h1 class="brand-mini">◆ N長1短ゲーム</h1>') +
      "</div>" +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle" data-action="open-guide">🔰 遊び方</button>' +
        '<button type="button" class="sound-btn' + (SFX.enabled ? "" : " off") + '" data-action="toggle-sound" aria-pressed="' + (SFX.enabled ? "true" : "false") + '">' +
          (SFX.enabled ? "🔊 音 ON" : "🔇 音 OFF") +
        "</button>" +
      "</div>" +
    "</div>"
  );
}

function stickyBarHtml() {
  const inner = viewActionBar();
  return inner === null ? null : '<div class="sticky-bar-inner">' + inner + "</div>";
}

// ---------------------------------------------------------------------------
// 3段の骨組み（body.shell）と、キーボードが開いたときの切り替え
// ---------------------------------------------------------------------------
const SHELL_MIN_HEIGHT = 500;     // これより低い画面では固定しない（真ん中が狭くなりすぎる）
const KEYBOARD_RATIO = 0.75;      // 入力中に見える高さがこの割合より縮んだら、キーボードが開いたとみなす
let fullHeight = 0;               // 入力していないときの見える高さ（キーボードが開く前の高さ）
let fullWidth = 0;

function editableFocused() {
  const a = document.activeElement;
  if (!a || !a.closest || !a.closest("#app")) return false;
  return a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && !["button", "checkbox", "radio", "submit"].includes(a.type));
}

export function updateLayout() {
  const root = document.body;
  const vv = window.visualViewport;
  const h = vv ? vv.height : window.innerHeight;
  const editing = editableFocused();
  // 画面の向き・大きさが変わったとき（入力していないとき）は、今の高さを基準にし直す
  if (!editing || window.innerWidth !== fullWidth) { fullHeight = h; fullWidth = window.innerWidth; }
  const keyboard = editing && h < fullHeight * KEYBOARD_RATIO;
  const game = state.phase !== "title";
  const shell = game && !keyboard && window.innerHeight >= SHELL_MIN_HEIGHT;
  const was = root.classList.contains("shell");
  root.classList.toggle("shell", shell);
  root.classList.toggle("keyboard-open", game && keyboard);
  if (shell && !was) window.scrollTo(0, 0);
  updateMoreHint();
}

// 真ん中の段の下に続きがあるとき：「↓ 手札はあとN枚」など
export function updateMoreHint() {
  const hint = document.getElementById("more-hint");
  const app = document.getElementById("app");
  if (!hint || !app) return;
  const shell = document.body.classList.contains("shell");
  const last = app.lastElementChild;
  const bottom = app.getBoundingClientRect().bottom - 4;
  // 下の余白（ぼかしの分）は数えず、最後の中身が見えている所より下にはみ出しているか
  if (!shell || !last || last.getBoundingClientRect().bottom <= bottom) { hint.hidden = true; return; }
  const below = sel => Array.from(app.querySelectorAll(sel)).filter(el => el.getBoundingClientRect().bottom > bottom).length;
  let text = "↓ 続きがあります";
  if (state.phase === "solo_turn" || state.phase === "turn") {
    const k = below(".hand-grid .card-btn");
    if (k > 0) text = "↓ 手札はあと" + k + "枚";
  } else if (state.phase === "vote") {
    const k = below(".vote-pick");
    if (k > 0) text = "↓ 回答はあと" + k + "人";
  }
  hint.hidden = false;
  const pill = hint.firstElementChild;
  if (pill && pill.textContent !== text) pill.textContent = text;
}

export function initLayout() {
  const on = () => updateLayout();
  window.addEventListener("resize", on);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", on);
  // フォーカスの移り先が決まってから測る
  document.addEventListener("focusin", () => requestAnimationFrame(on));
  document.addEventListener("focusout", () => requestAnimationFrame(on));
  const app = document.getElementById("app");
  if (app) app.addEventListener("scroll", () => updateMoreHint(), { passive: true });
  updateLayout();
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
  const top = document.getElementById("game-top");
  if (top) {
    const html = viewGameTop();
    top.hidden = html === null;
    top.innerHTML = html ? '<div class="fixed-top-inner">' + html + "</div>" : "";
  }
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
  const guide = document.getElementById("guide-modal");
  if (guide && guide.open) renderGuideBody();

  afterRender();
  updateLayout();

  if (newScreen) {
    if (firstRender) return;
    state.ui.inputLockUntil = performance.now() + INPUT_LOCK_MS;
    window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
    app.scrollTop = 0;
    updateMoreHint();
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

// 遊び方ガイドの中身だけを描き直す（ページを送ったら、送るボタンにフォーカスを置き直す）
export function renderGuideBody(opts = {}) {
  const body = document.getElementById("guide-modal-body");
  if (!body) return;
  const key = opts.focus || (body.contains(document.activeElement) ? focusKey(document.activeElement) : null);
  body.innerHTML = viewGuideBody();
  if (key && !focusByKey(key, body)) focusByKey('[data-action="guide-next"]', body) || focusByKey('[data-action="close-dialog"]', body);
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
