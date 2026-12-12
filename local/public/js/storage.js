// N長1短ゲーム（1台で遊ぶ版）: ブラウザの localStorage に置くもの（この4つだけ。Cookie は使わない・サーバーへは送らない）。
//   n1tan.deck.v1   デッキ編集の中身（shared/deckcode.js の形の JSON）
//   n1tan.sound.v1  効果音の ON / OFF（"on" または "off"）
//   n1tan.guide.v1  遊び方ガイドを一度閉じたか（"seen"。あれば、次からは自動で開かない）
//   n1tan.hints.v1  初回だけのヒントを見たか（{"pick":true,"vote":true} の形の JSON。知らない名前・true 以外は読まない）
import { emptyDeckEdit, normalizeDeckEdit } from "./shared/deckcode.js";

export const DECK_STORAGE_KEY = "n1tan.deck.v1";
export const SOUND_STORAGE_KEY = "n1tan.sound.v1";
export const GUIDE_STORAGE_KEY = "n1tan.guide.v1";
export const HINTS_STORAGE_KEY = "n1tan.hints.v1";
export const HINT_NAMES = Object.freeze(["pick", "vote"]);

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

// 遊び方ガイド：一度閉じたら true。localStorage が使えないときは true（開くたびに自動で出し続けないように）
export function loadGuideSeen() {
  try {
    const ls = storage();
    return !ls || ls.getItem(GUIDE_STORAGE_KEY) === "seen";
  } catch (e) {
    return true;
  }
}

export function saveGuideSeen() {
  try {
    const ls = storage();
    if (ls) ls.setItem(GUIDE_STORAGE_KEY, "seen");
  } catch (e) {
    /* 保存できなくても困らない（次に開いたときにもう一度出るだけ） */
  }
}

// 初回だけのヒント：見たものの名前の Set。壊れた値・知らない名前は捨てる
export function loadHintsSeen() {
  const seen = new Set();
  try {
    const ls = storage();
    if (!ls) return new Set(HINT_NAMES);   // 保存できない環境では出さない（毎回出ると邪魔になる）
    const raw = ls.getItem(HINTS_STORAGE_KEY);
    if (raw == null) return seen;
    const obj = JSON.parse(raw);
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      for (const name of HINT_NAMES) if (obj[name] === true) seen.add(name);
    }
  } catch (e) {
    /* 読めなければ、まだ見ていないものとして扱う */
  }
  return seen;
}

export function saveHintSeen(name) {
  if (!HINT_NAMES.includes(name)) return;
  try {
    const ls = storage();
    if (!ls) return;
    const seen = loadHintsSeen();
    seen.add(name);
    const obj = {};
    for (const n of HINT_NAMES) if (seen.has(n)) obj[n] = true;
    ls.setItem(HINTS_STORAGE_KEY, JSON.stringify(obj));
  } catch (e) {
    /* noop */
  }
}
