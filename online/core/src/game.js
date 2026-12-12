// ゲームの部品の入口（互換用）。中身は役割ごとのファイルにあり、ここは名前を集めて出し直すだけ。
//   text.js    人が入れた文の掃除 cleanText()
//   rules.js   矛盾の判定・手札の枚数・必要な短所の数・デッキの不足・配り方
//   cpu.js     CPU の名前・出すカード・JOKER の文・投票先
//   phases.js  部屋の状態の作成と、段階の進め方（参加・自作カード・提出・投票・開票・締め切り・もう一度）
//   view.js    各参加者に送る state（秘密を出さない境界）
export { cleanText } from "./text.js";
export {
  shuffle, contradictionsOf, isContradicting, activeFlaws, handSize, flawsPerRound, flawsNeeded,
  customFlawLimit, customFlawsLeft, deckShortage, deal
} from "./rules.js";
export { cpuName, cpuJokerText, cpuMove, cpuVote } from "./cpu.js";
export {
  createRoom, isReservedName, uniqueName, addPlayer, removePlayer, renamePlayer, setLocked, applySettings, banToken, isBanned,
  waitingFor, nobodyCame, hostAwaySince, hostTransferDue, pickHost, phaseMs, introMs, revealMs,
  startCustom, submitCustom, setDraft, finishCustom, submitSelection, startVote, castVote, tally, nextRound,
  advanceIfReady, onDeadline, resetToLobby
} from "./phases.js";
export { viewFor } from "./view.js";
export { VERSION } from "./appid.js";
export { CUSTOM_SEC, TALLY_SEC, THEME_CUTIN_SEC, ROUND_CUTIN_SEC, REVEAL_SEC, DEFAULT_SETTINGS } from "./limits.js";
