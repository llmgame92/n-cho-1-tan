// N長1短ゲーム（1台で遊ぶ版）: デッキ編集と共有。
// 編集の中身は localStorage（n1tan.deck.v1）に保存し、共有は URL の #deck= に入れる（# の後ろはサーバーへ送られない）。
// コードの作り方・読み方は shared/deckcode.js（オンライン版の部屋でも同じものを使う）。
import { defaultCards, cleanCardText, defaultIndexOf, fitDeckCode, decodeDeckEdit } from "./shared/deckcode.js";
import { DECK_MAX_ADDED } from "./shared/limits.js";
import { state, deckCounts } from "./state.js";
import { saveDeck } from "./storage.js";
import { SFX } from "./sfx.js";
import { render, renderDeckBody } from "./render.js";
import { showToast, openDialog, onDialogClose, confirmDialog, copyText, listHtml } from "./ui.js";

const DECK_SHARE_BASE = "https://n-cho-1-tan.pages.dev/";

function persist() {
  state.ui.saveFailed = !saveDeck(state.deck);
  if (!state.ui.saveFailed) state.ui.loadFailed = false;
  prepareShare();
}

// ---------------------------------------------------------------------------
// 共有コードは前もって作っておく（押したときに作ると、待っている間にコピーの許可が切れる端末がある）
// ---------------------------------------------------------------------------
let sharePromise = null;
export function prepareShare() {
  const key = JSON.stringify(state.deck);
  if (state.ui.share && state.ui.share.key === key) return Promise.resolve(state.ui.share);
  if (sharePromise && sharePromise.key === key) return sharePromise;
  const p = fitDeckCode(state.deck).then(r => {
    if (JSON.stringify(state.deck) !== key) return state.ui.share;
    const wasOk = !state.ui.share || state.ui.share.ok;
    state.ui.share = Object.assign({ key }, r);
    if (wasOk !== r.ok) renderDeckBody();   // 「あと◯枚減らすと…」の表示を出す・消す
    return state.ui.share;
  });
  p.key = key;
  sharePromise = p;
  return p;
}

function shareMessage(share) {
  return "追加したカードが多すぎて共有 URL を作れません。あと" + share.removeCount + "枚減らすと共有できます";
}

export function shareDeck() {
  const key = JSON.stringify(state.deck);
  const share = state.ui.share;
  if (!share || share.key !== key) {
    // まだ作り終わっていない（ほぼ起きない）：作り終わってから、選んでコピーする欄で渡す
    prepareShare().then(s => {
      if (!s.ok) { SFX.buzzer(); showToast(shareMessage(s)); return; }
      copyText(DECK_SHARE_BASE + "#deck=" + s.code, "デッキの共有 URL をコピーしました（オンライン版の部屋でも読み込めます）");
    });
    return;
  }
  if (!share.ok) {
    SFX.buzzer();
    showToast(shareMessage(share));
    return;
  }
  SFX.select();
  const url = DECK_SHARE_BASE + "#deck=" + share.code;
  const counts = deckCounts();
  const copy = () => copyText(url, "デッキの共有 URL をコピーしました（オンライン版の部屋でも読み込めます）");
  if (typeof navigator.share === "function") {
    navigator.share({ title: "N長1短ゲームのデッキ", text: "N長1短ゲームのデッキを共有します（短所" + counts.flaws + "・長所" + counts.strengths + "）", url })
      .catch(err => {
        if (err && err.name === "AbortError") return;   // 共有の画面を閉じただけ
        copy();                                         // 共有できなかったときは URL をコピー（だめなら選んでコピーする欄）
      });
    return;
  }
  copy();
}

// ---------------------------------------------------------------------------
// 共有された URL（#deck=…）を開いたとき
// ---------------------------------------------------------------------------
export async function loadSharedDeckFromHash() {
  const m = location.hash.match(/deck=([A-Za-z0-9_-]+)/);
  if (!m) return;
  const clearHash = () => {
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* noop */ }
  };
  const edit = await decodeDeckEdit(m[1]);
  clearHash();
  if (!edit) { showToast("共有されたデッキを読み込めませんでした"); return; }

  const c = deckCounts(edit);
  const added = edit.flaws.added.map(t => "短所：" + t).concat(edit.strengths.added.map(t => "長所：" + t));
  const removedCount = edit.flaws.removed.length + edit.strengths.removed.length;
  const ok = await confirmDialog({
    title: "共有されたデッキを読み込みますか？",
    bodyHtml:
      "<p>短所" + Number(c.flaws) + "枚・長所" + Number(c.strengths) + "枚（追加カード" + Number(added.length) + "枚・外した初期カード" + Number(removedCount) + "枚）</p>" +
      (added.length ? '<p class="confirm-sub">追加カード：</p>' + listHtml(added) : "") +
      "<p>今このブラウザに保存しているデッキは置き換わります。</p>",
    okLabel: "読み込む",
    cancelLabel: "読み込まない",
    focusOk: false
  });
  if (!ok) return;
  state.deck = edit;
  state.ui.deckDraft = "";
  persist();
  SFX.submit();
  render();
  showToast("共有されたデッキを読み込みました");
}

// ---------------------------------------------------------------------------
// 編集
// ---------------------------------------------------------------------------
export function openDeckModal() {
  SFX.select();
  renderDeckBody();
  prepareShare();
  openDialog("deck-modal");
}
onDialogClose("deck-modal", () => {
  SFX.deselect();
  render();   // タイトル画面の「デッキ編集（短所◯・長所◯）」を今の枚数に
});

export function deckSetTab(tab) {
  if (tab !== "flaws" && tab !== "strengths") return;
  SFX.select();
  state.ui.deckTab = tab;
  renderDeckBody();
}

export function deckAdd() {
  const kind = state.ui.deckTab;
  const text = cleanCardText(state.ui.deckDraft);
  if (!text) { showToast("カードの内容を入力してください"); return; }
  const e = state.deck[kind];
  const di = defaultIndexOf(kind, text);
  if (di >= 0) {
    const card = defaultCards(kind)[di];
    if (!e.removed.includes(card)) { showToast("同じカードがすでにあります"); return; }
    e.removed = e.removed.filter(x => x !== card);   // 外していた初期カードを戻す
  } else {
    if (e.added.includes(text)) { showToast("同じカードがすでにあります"); return; }
    if (e.added.length >= DECK_MAX_ADDED) { SFX.buzzer(); showToast("追加できるカードは" + DECK_MAX_ADDED + "枚までです"); return; }
    e.added.push(text);
  }
  state.ui.deckDraft = "";
  persist();
  SFX.submit();
  renderDeckBody({ focus: "#deck-add-input" });
  showToast("「" + text + "」を追加しました");
}

export function deckToggleDefault(kind, idx) {
  const card = defaultCards(kind)[idx];
  if (card === undefined) return;
  const e = state.deck[kind];
  if (e.removed.includes(card)) {
    e.removed = e.removed.filter(x => x !== card);
    SFX.select();
  } else {
    e.removed.push(card);
    SFX.deselect();
  }
  persist();
  renderDeckBody();
}

export function deckDeleteAdded(kind, idx) {
  const e = state.deck[kind];
  if (!e || !Number.isInteger(idx) || idx < 0 || idx >= e.added.length) return;
  e.added.splice(idx, 1);
  SFX.deselect();
  persist();
  // 消したボタンの位置にある次のカードの「削除」へ（最後なら1つ前へ・無ければ入力欄へ）
  const next = Math.min(idx, e.added.length - 1);
  renderDeckBody({ focus: next >= 0 ? '[data-action="deck-delete"][data-index="' + next + '"]' : "#deck-add-input" });
}

export async function deckReset() {
  const kind = state.ui.deckTab;
  const label = kind === "flaws" ? "短所" : "長所";
  const ok = await confirmDialog({
    title: label + "のデッキを初期状態に戻しますか？",
    bodyHtml: "<p>追加したカード（" + Number(state.deck[kind].added.length) + "枚）は消え、外した初期カードは戻ります。</p>",
    okLabel: "初期状態に戻す",
    cancelLabel: "やめる",
    danger: true
  });
  if (!ok) return;
  state.deck[kind] = { added: [], removed: [] };
  persist();
  SFX.deselect();
  renderDeckBody({ focus: '[data-action="deck-reset"]' });
  showToast(label + "のデッキを初期状態に戻しました");
}

