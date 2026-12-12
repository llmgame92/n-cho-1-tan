// N長1短ゲーム（1台で遊ぶ版）: ブラウザの localStorage に置くもの（この2つだけ。サーバーへは送らない）。
//   n1tan.deck.v1   デッキ編集の中身（shared/deckcode.js の形の JSON）
//   n1tan.sound.v1  効果音の ON / OFF（"on" または "off"）
import { emptyDeckEdit, normalizeDeckEdit } from "./shared/deckcode.js";

export const DECK_STORAGE_KEY = "n1tan.deck.v1";
export const SOUND_STORAGE_KEY = "n1tan.sound.v1";

function storage() {
  try {
    return window.localStorage;   // 設定によっては、触っただけで例外になる
  } catch (e) {
    return null;
  }
}

// 戻り値：{ edit, status }。status は
//   "ok"（読めた）・"empty"（まだ保存していない）・"corrupt"（壊れていて読めなかった）・"unavailable"（localStorage が使えない）
// 読めた値も、重複・型の違い・初期カードと同じ文などを normalizeDeckEdit() で直してから使う。
export function loadDeck() {
  const ls = storage();
  let raw = null;
  try {
    if (!ls) return { edit: emptyDeckEdit(), status: "unavailable" };
    raw = ls.getItem(DECK_STORAGE_KEY);
  } catch (e) {
    return { edit: emptyDeckEdit(), status: "unavailable" };
  }
  if (raw == null) return { edit: emptyDeckEdit(), status: "empty" };
  try {
    return { edit: normalizeDeckEdit(JSON.parse(raw)), status: "ok" };
  } catch (e) {
    return { edit: emptyDeckEdit(), status: "corrupt" };
  }
}

// 保存できたら true
export function saveDeck(edit) {
  try {
    const ls = storage();
    if (!ls) return false;
    ls.setItem(DECK_STORAGE_KEY, JSON.stringify(edit));
    return true;
  } catch (e) {
    return false;
  }
}

export function loadSoundOn() {
  try {
    const ls = storage();
    return !ls || ls.getItem(SOUND_STORAGE_KEY) !== "off";
  } catch (e) {
    return true;
  }
}

export function saveSoundOn(on) {
  try {
    const ls = storage();
    if (ls) ls.setItem(SOUND_STORAGE_KEY, on ? "on" : "off");
  } catch (e) {
    /* 保存できなくても、このページを開いている間は効く */
  }
}
