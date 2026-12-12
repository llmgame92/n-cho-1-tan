// N長1短ゲーム（1台で遊ぶ版）: ゲームの状態（state）と、参加者の名前の既定値。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

// =========================================================================
// 5. ゲーム状態管理
// =========================================================================
const state = {
  setup: {
    mode: "solo",       // 'solo' | 'multi'
    rule: "normal",     // 'normal' | 'blackjack'
    soloJoker: false,   // true | false
    multiJoker: false,  // true | false
    playerCount: 4,     // 2 | 3 | 4
    players: [
      { name: "あなた", isAI: false },
      { name: "CPU A", isAI: true },
      { name: "CPU B", isAI: true },
      { name: "CPU C", isAI: true }
    ]
  },
  phase: "title", // 'title' | 'solo_turn' | 'solo_result' | 'cover' | 'turn' | 'reveal' | 'vote_cover' | 'vote' | 'tally' | 'final'
  round: 1,
  maxRounds: 3,
  position: POSITIONS[0],
  flawDeck: [],
  flaws: {
    visible: "",
    hidden: null,
    revealed: false,
    revealing: false
  },
  players: [],
  turnIndex: 0,
  voting: {
    voterIndex: 0,
    candidates: [],
    votes: [],
    counts: {},
    tied: [],
    winnerIdx: null,
    isRunoff: false,
    resolved: false,
    summary: ""
  },
  solo: {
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
  }
};

let commentTimer = null;
let isComposing = false;

function humanCount() {
  return state.players.filter(p => !p.isAI).length;
}

function defaultPlayerName(i, isAI) {
  if (i === 0) return "あなた";
  return isAI ? "CPU " + "ABC".charAt(i - 1) : "プレイヤー" + (i + 1);
}
function togglePlayerRole(i) {
  SFX.select();
  const pl = state.setup.players[i];
  const wasDefault = !(pl.name || "").trim() || pl.name === defaultPlayerName(i, pl.isAI);
  pl.isAI = !pl.isAI;
  if (wasDefault) pl.name = defaultPlayerName(i, pl.isAI);   // 手で付けた名前は残す
  render();
}
