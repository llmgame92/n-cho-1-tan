// N長1短ゲーム（1台で遊ぶ版）: ゲームの状態。状態はこのモジュールの state ひとつだけに持ち、画面は毎回ここから描き直す。
import { POSITIONS } from "./shared/cards.js";
import { emptyDeckEdit, activeCards } from "./shared/deckcode.js";

export const MAX_ROUNDS = 3;       // 対戦の回戦数
export const HAND_SIZE = 10;       // 手札の枚数（JOKER ありなら長所9枚＋JOKER）
export const NAME_MAX_LEN = 12;    // 名前
export const JOKER_MAX_LEN = 40;   // JOKER の文
export const COMMENT_MAX_LEN = 80; // ソロのひと言コメント

// 手札のカードは { text, isJoker }。JOKER は文を持たず（text は ""）、出すときに入れた文が付く。
// （以前は JOKER を "__JOKER__" という文で表していたので、同じ文の自作カードが JOKER になっていた）
export function newVoting(candidates = [], isRunoff = false) {
  return { voterIndex: 0, candidates, votes: [], counts: {}, tied: [], winnerIdx: null, isRunoff, resolved: false, summary: "" };
}

export function newSolo() {
  return {
    position: POSITIONS[0],
    visibleFlaw: "",
    hiddenFlaw: null,
    hiddenRevealed: false,
    revealing: false,
    hand: [],
    selectedIndices: [],
    jokerText: "",
    selectedCards: [],
    comment: ""
  };
}

export const state = {
  setup: {
    mode: "solo",       // 'solo' | 'multi'
    rule: "normal",     // 'normal' | 'blackjack'
    soloJoker: false,
    multiJoker: false,
    playerCount: 4,     // 2 | 3 | 4
    players: [
      { name: "あなた", isAI: false },
      { name: "CPU A", isAI: true },
      { name: "CPU B", isAI: true },
      { name: "CPU C", isAI: true }
    ]
  },
  // 'title' | 'solo_turn' | 'solo_result' | 'cover' | 'turn' | 'reveal' | 'vote_cover' | 'vote' | 'tally' | 'final'
  phase: "title",
  round: 1,
  position: POSITIONS[0],
  flawDeck: [],
  flaws: { visible: "", hidden: null, revealed: false, revealing: false },
  players: [],
  turnIndex: 0,
  voting: newVoting(),
  solo: newSolo(),
  // デッキ編集の中身（shared/deckcode.js の形）。storage.js が localStorage と読み書きする
  deck: emptyDeckEdit(),
  // 画面だけの状態
  ui: {
    deckTab: "flaws",        // デッキ編集で開いている側
    deckDraft: "",           // デッキ編集の入力欄の書きかけ（描き直しても消えないように持つ）
    saveFailed: false,       // localStorage に保存できない
    loadFailed: false,       // 保存されていたデッキが壊れていて読めなかった
    share: null,             // デッキの共有コード（前もって作っておく）{ key, ok, code, removeCount }
    soloPreviewOpen: false,  // ソロの「投稿テキストを確認」を開いているか
    screenSeq: 0,            // 画面が切り替わるたびに増える（古い画面のタイマーを無視するのに使う）
    inputLockUntil: 0,       // 画面が切り替わった直後の入力を無視する時刻（連打で次の画面のボタンが押されないように）
    flipPending: false       // 2つ目の短所をめくった直後（描き直したあとに裏返す動きを見せる）
  }
};

export function humanCount() {
  return state.players.filter(p => !p.isAI).length;
}

// 対戦の途中（タイトルに戻ると、ここまでの得点と手札が消える）
export function multiInProgress() {
  return ["cover", "turn", "reveal", "vote_cover", "vote", "tally"].includes(state.phase);
}

// 今のデッキの枚数
export function deckCounts(edit = state.deck) {
  return { flaws: activeCards(edit, "flaws").length, strengths: activeCards(edit, "strengths").length };
}
