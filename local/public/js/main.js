// N長1短ゲーム（1台で遊ぶ版）: 入口。index.html から <script type="module"> で読み込む。
//
// 画面の HTML には onclick などを書かない（CSP で script-src 'self' だけを許すため）。
// ボタン・入力欄には data-action を付け、ここで document に置いた1組のリスナーが受けて、下の表の関数を呼ぶ。
//   click   … ACTIONS.click   （data-index・data-value・data-kind を引数に）
//   input   … ACTIONS.input   （入力欄の文字を state に入れる）
//   submit  … ACTIONS.submit  （フォームは送信させない）
//   compositionstart / compositionend … 日本語入力の変換中は画像を作り直さない
//   focusout … コメント欄から離れたら画像を作り直す
import { state } from "./state.js";
import { loadDeck, loadSoundOn, saveSoundOn } from "./storage.js";
import { SFX } from "./sfx.js";
import { FX } from "./fx.js";
import { render, inputLocked, refreshSoloOutputs } from "./render.js";
import { showToast, openDialog, closeDialog, handleDialogClosed, answerConfirm, noteActivation } from "./ui.js";
import { esc } from "./shared/text.js";
import {
  startSoloGame, toggleSoloCard, summonJokerIdea, submitSoloTurn, triggerSoloReveal,
  onSoloCommentInput, scheduleSoloRefresh, openSoloXPost, openSoloXSearch, copySoloText
} from "./solo.js";
import {
  togglePlayerRole, startMultiGame, showHand, toggleMultiCard, submitMultiTurn, revealHiddenFlaw, startVoting, runoff,
  showVote, castVote, resolveTieByCardCount, nextRoundOrFinal, copyMultiText, returnToTitle
} from "./multi.js";
import {
  prepareShare, shareDeck, loadSharedDeckFromHash, openDeckModal, deckSetTab, deckAdd, deckToggleDefault, deckDeleteAdded, deckReset
} from "./deck.js";

const int = v => (/^\d+$/.test(String(v)) ? Number(v) : -1);

function setSetup(key, value) {
  SFX.select();
  state.setup[key] = value;
  render();
}

const ACTIONS = {
  click: {
    // 上の帯・ダイアログ
    "go-title": () => returnToTitle(),
    "open-rules": () => { SFX.select(); openDialog("rule-modal"); },
    "toggle-sound": () => {
      SFX.enabled = !SFX.enabled;
      saveSoundOn(SFX.enabled);
      if (SFX.enabled) SFX.select();
      render();
      showToast(SFX.enabled ? "効果音 ON" : "効果音 OFF");
    },
    "close-dialog": el => closeDialog(el.closest("dialog")),
    "confirm-ok": () => answerConfirm(true),
    "confirm-cancel": () => answerConfirm(false),

    // タイトル画面
    "set-mode": el => { if (["solo", "multi"].includes(el.dataset.value)) setSetup("mode", el.dataset.value); },
    "set-rule": el => { if (["normal", "blackjack"].includes(el.dataset.value)) setSetup("rule", el.dataset.value); },
    "set-joker": el => {
      const on = el.dataset.value === "on";
      if (on) { SFX.joker(); FX.sparkleJoker(); } else SFX.select();
      state.setup[state.setup.mode === "solo" ? "soloJoker" : "multiJoker"] = on;
      render();
    },
    "set-count": el => { const k = int(el.dataset.value); if (k >= 2 && k <= 4) setSetup("playerCount", k); },
    "toggle-role": el => togglePlayerRole(int(el.dataset.index)),
    "start-solo": () => startSoloGame(),
    "start-multi": () => startMultiGame(),
    "open-deck": () => openDeckModal(),

    // 手札（ソロ・対戦）
    "toggle-card": el => (state.phase === "solo_turn" ? toggleSoloCard : toggleMultiCard)(int(el.dataset.index)),
    "summon-joker": () => summonJokerIdea(),
    "submit-solo": () => { if (state.phase === "solo_turn") submitSoloTurn(); },
    "submit-turn": () => { if (state.phase === "turn") submitMultiTurn(); },

    // ソロの結果
    "reveal": () => (state.phase === "solo_result" ? triggerSoloReveal() : revealHiddenFlaw()),
    "solo-post": () => openSoloXPost(),
    "solo-search": () => openSoloXSearch(),
    "copy-solo-text": () => copySoloText(),

    // 対戦
    "show-hand": () => showHand(),
    "start-vote": () => startVoting(),
    "show-vote": () => showVote(),
    "vote": el => castVote(int(el.dataset.index)),
    "runoff": () => runoff(),
    "tie-by-count": () => resolveTieByCardCount(),
    "next-round": () => nextRoundOrFinal(),
    "copy-multi-text": () => copyMultiText(),

    // デッキ編集
    "deck-tab": el => deckSetTab(el.dataset.value),
    "share-deck": () => shareDeck(),
    "deck-toggle": el => deckToggleDefault(el.dataset.kind === "strengths" ? "strengths" : "flaws", int(el.dataset.index)),
    "deck-delete": el => deckDeleteAdded(el.dataset.kind === "strengths" ? "strengths" : "flaws", int(el.dataset.index)),
    "deck-reset": () => deckReset()
  },
  input: {
    "player-name": el => {
      const p = state.setup.players[int(el.dataset.index)];
      if (p) p.name = el.value;
    },
    "joker-text": el => {
      const target = state.phase === "solo_turn" ? state.solo : state.players[state.turnIndex];
      if (target) target.jokerText = el.value;
    },
    "solo-comment": (el, e) => {
      onSoloCommentInput(el.value);
      if (!composing && !e.isComposing) scheduleSoloRefresh(350);
    },
    "deck-draft": el => { state.ui.deckDraft = el.value; }
  },
  submit: {
    "deck-add": () => deckAdd()
  }
};
// 対応表は Object.prototype を持たない形にする（"constructor"・"__proto__" などの名前を引いても何も起きない）
for (const kind of Object.keys(ACTIONS)) ACTIONS[kind] = Object.freeze(Object.assign(Object.create(null), ACTIONS[kind]));

let composing = false;

// 画面が切り替わった直後に、前の画面で押したのと同じ位置のボタンが押されないように（ダブルクリック・連打）
function lockedTarget(el) {
  return inputLocked() && !!el.closest("#app, #sticky-bar");
}

// ダイアログの外側（暗いところ）を押したら閉じる。中で押して外で離したときは閉じない
let pointerDownOnBackdrop = null;

function onClick(e) {
  const dlg = e.target instanceof HTMLDialogElement ? e.target : null;
  if (dlg && dlg.classList.contains("modal")) {
    if (pointerDownOnBackdrop === dlg) closeDialog(dlg);
    return;
  }
  const el = e.target.closest("[data-action]");
  if (!el || el.matches("input, textarea, form")) return;
  const fn = ACTIONS.click[el.dataset.action];
  if (!fn) return;
  if (el.matches("a[href]")) return;
  e.preventDefault();
  if (lockedTarget(el) || el.matches(":disabled")) return;
  noteActivation(el);
  fn(el, e);
}

function initEvents() {
  document.addEventListener("click", onClick);
  document.addEventListener("pointerdown", e => {
    pointerDownOnBackdrop = e.target instanceof HTMLDialogElement ? e.target : null;
    if (SFX.enabled) SFX.ensure();   // 効果音は、ページに触れた後でないと鳴らせない
  }, { passive: true, capture: true });
  document.addEventListener("input", e => {
    const el = e.target.closest && e.target.closest("[data-action]");
    const fn = el && ACTIONS.input[el.dataset.action];
    if (fn) fn(el, e);
  });
  document.addEventListener("submit", e => {
    e.preventDefault();
    const fn = ACTIONS.submit[e.target.dataset.action];
    if (fn) fn(e.target, e);
  });
  document.addEventListener("compositionstart", e => {
    if (e.target.id === "solo-comment") composing = true;
  });
  document.addEventListener("compositionend", e => {
    if (e.target.id !== "solo-comment") return;
    composing = false;
    onSoloCommentInput(e.target.value);
    scheduleSoloRefresh(200);
  });
  document.addEventListener("focusout", e => {
    if (e.target.id === "solo-comment" && state.phase === "solo_result") refreshSoloOutputs();
  });
  // <details> の開閉は泡立たないので、捕捉で受ける（描き直しても開いたままにする）
  document.addEventListener("toggle", e => {
    if (e.target.id === "solo-preview") state.ui.soloPreviewOpen = e.target.open;
  }, true);
  document.querySelectorAll("dialog.modal").forEach(dlg => {
    dlg.addEventListener("close", () => handleDialogClosed(dlg));
  });
  window.addEventListener("hashchange", () => { loadSharedDeckFromHash(); });
  observeBars();
}

// 上の帯・下の帯の高さを CSS 変数に入れる（拡大表示で帯が高くなっても、本文の最後やトーストが隠れないように）
function observeBars() {
  if (typeof ResizeObserver !== "function") return;
  const root = document.documentElement;
  const bar = document.getElementById("sticky-bar");
  const top = document.getElementById("topbar");
  const set = (name, value) => {
    if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
  };
  let queued = false;
  // 書き換えは次のフレームで、値が変わったときだけ（書き換えで html の高さが変わり、また呼ばれる、の繰り返しを避ける）
  const ro = new ResizeObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const fixed = bar && !bar.hidden && getComputedStyle(bar).position === "fixed";
      set("--sticky-h", (fixed ? Math.ceil(bar.getBoundingClientRect().height) : 0) + "px");
      const sticky = top && getComputedStyle(top).position === "sticky";
      set("--topbar-h", (sticky ? Math.ceil(top.getBoundingClientRect().height) : 0) + "px");
    });
  });
  if (bar) ro.observe(bar);
  if (top) ro.observe(top);
  ro.observe(root);
}

function init() {
  try {
    SFX.enabled = loadSoundOn();
    const loaded = loadDeck();
    state.deck = loaded.edit;
    state.ui.loadFailed = loaded.status === "corrupt";
    state.ui.saveFailed = loaded.status === "unavailable";
    FX.init();
    initEvents();
    render();
    prepareShare();
    loadSharedDeckFromHash();
  } catch (err) {
    const app = document.getElementById("app");
    if (app) app.innerHTML = '<div class="panel">初期化エラーが発生しました：' + esc(err && err.message ? err.message : String(err)) + "</div>";
  }
}

init();
