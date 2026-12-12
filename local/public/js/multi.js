// N長1短ゲーム（1台で遊ぶ版）: 対戦モードの進行（2〜4人・3回戦・多数決投票）。
import { POSITIONS } from "./shared/cards.js";
import { cleanText } from "./shared/text.js";
import { activeCards } from "./shared/deckcode.js";
import { state, newVoting, deckCounts, humanCount, multiInProgress, HAND_SIZE, MAX_ROUNDS, NAME_MAX_LEN } from "./state.js";
import {
  shuffle, strengthCard, jokerCard, deckShortage, defaultPlayerName, isDefaultName, countVotes, tieBreakByCardCount, multiShareText,
  voteCandidates
} from "./rules.js";
import { turnLimit, usableCount } from "./views/parts.js";
import { cpuMove, cpuVote } from "./cpu.js";
import { SFX } from "./sfx.js";
import { FX } from "./fx.js";
import { render, showScreen, screenTimeout } from "./render.js";
import { showToast, announce, copyText, confirmDialog } from "./ui.js";
import { toggleCard, checkSubmission, selectedCards } from "./solo.js";
import { playCutins, closeCutins } from "./cutin.js";
import { themeCutin, roundCutin, revealCutin } from "./views/cutin.js";

// タイトル画面：人間 / CPU の切り替え（既定の名前のままなら、新しい役の既定の名前にする。手で付けた名前は残す）
export function togglePlayerRole(i) {
  const players = state.setup.players;
  const pl = players[i];
  if (!pl) return;
  SFX.select();
  const wasDefault = isDefaultName(pl.name, i, players);
  pl.isAI = !pl.isAI;
  if (wasDefault) pl.name = defaultPlayerName(i, pl.isAI, players);
  render();
}

export function startMultiGame() {
  const shortage = deckShortage(state.setup, "multi", deckCounts());
  if (shortage) { showToast(shortage); return; }
  SFX.submit();
  const n = state.setup.playerCount;
  state.round = 1;
  state.position = shuffle(POSITIONS)[0];
  state.flawDeck = shuffle(activeCards(state.deck, "flaws"));

  const pool = shuffle(activeCards(state.deck, "strengths"));
  const drawCount = state.setup.multiJoker ? HAND_SIZE - 1 : HAND_SIZE;
  const seats = state.setup.players.slice(0, n);
  state.players = seats.map((cfg, i) => {
    const hand = pool.slice(i * drawCount, (i + 1) * drawCount).map(strengthCard);
    if (state.setup.multiJoker) hand.push(jokerCard());
    return {
      id: i,
      name: cleanText(cfg.name, NAME_MAX_LEN) || defaultPlayerName(i, cfg.isAI, seats),
      isAI: cfg.isAI,
      hand,
      selectedIndices: [],
      jokerText: "",
      selected: [],
      score: 0
    };
  });
  setupRound();
}

function setupRound() {
  state.ui.handoffDone = "";
  state.players.forEach(p => {
    p.selectedIndices = [];
    p.jokerText = "";
    p.selected = [];
  });
  state.flaws = {
    visible: state.flawDeck.pop(),
    hidden: state.setup.rule === "blackjack" ? state.flawDeck.pop() : null,
    revealed: false,
    revealing: false
  };
  state.voting = newVoting();
  advanceTurn(0);
  // 回戦の始めのカットイン（第1回戦はテーマのカットインに続けて）。後ろの画面（交代のカバー・手札）は出来上がっている
  const items = [roundCutin(state.round, state.position, state.flaws.visible, state.setup.rule === "blackjack")];
  if (state.round === 1) items.unshift(themeCutin(state.position));
  // 端末を渡す画面（「端末を 〇〇 さんに渡してください」）とは重ねない：その画面の上では、カットインの地を塗りつぶす
  playCutins(items, null, { solid: state.phase === "cover" });
}

// 出したカードを手札から抜く
function commit(p, indices, jokerText) {
  p.selected = selectedCards(p.hand, indices, jokerText);
  p.hand = p.hand.filter((_, i) => !indices.includes(i));
}

// idx 番目の人から順に、CPU は自動で出し、人間の番で止まる。全員出したらプレゼン画面へ
function advanceTurn(idx) {
  for (; idx < state.players.length; idx++) {
    const p = state.players[idx];
    state.turnIndex = idx;
    if (!p.isAI) {
      showScreen(humanCount() >= 2 ? "cover" : "turn");
      return;
    }
    const move = cpuMove({
      hand: p.hand,
      flaw: state.flaws.visible,
      isBlackjack: state.setup.rule === "blackjack",
      roundsLeft: MAX_ROUNDS - state.round + 1,
      positionName: state.position.name
    });
    commit(p, move.indices, move.jokerText);
  }
  // 人間が2人以上なら、端末をみんなが見える所に置いてもらってから、全員の回答を開く
  if (humanCount() >= 2) {
    state.ui.allSetNext = "reveal";
    showScreen("all_set");
  } else {
    showReveal();
  }
}

// 全員の回答を開く。JOKER を含む回答があれば、ここで初めて JOKER の音ときらきらを出す（選んだときは周りにバレないように普通の音）
// N長2短なら、ここで伏せた短所②をめくる演出（オンライン版と同じ。全員の提出の後・投票の前）を出してから JOKER を光らせる
function showReveal() {
  showScreen("reveal");
  if (state.setup.rule === "blackjack" && !state.flaws.revealed) { revealHiddenFlaw(); return; }
  jokerFx();
}
function jokerFx() {
  if (!state.players.some(p => p.selected.some(c => c.isJoker))) return;
  screenTimeout(() => {
    SFX.joker();
    const chip = document.querySelector("#app .chipg.joker");
    const r = chip ? chip.getBoundingClientRect() : null;
    FX.sparkleJoker(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined);
  }, 350);
}

// 「全員出しました／全員投票しました。端末をみんなが見える所に置いてください」の次へ
export function allSetNext() {
  if (state.phase !== "all_set") return;
  SFX.select();
  if (state.ui.allSetNext === "tally") tallyVotes();
  else showReveal();
}

export function showHand() {
  SFX.select();
  showScreen("turn");
}

export function toggleMultiCard(idx) {
  const lim = turnLimit();
  toggleCard(state.players[state.turnIndex], idx, state.flaws.visible, { quiet: true, max: lim.max, maxText: lim.text });
}

export function submitMultiTurn() {
  const p = state.players[state.turnIndex];
  const usable = usableCount(p);
  const lim = turnLimit(p);
  if (p.selectedIndices.length > lim.max) {
    SFX.buzzer();
    showToast(lim.text);
    return;
  }
  // 出せるカードが無ければパス（0枚で出す）
  if (usable === 0) p.selectedIndices = [];
  if (!checkSubmission(p, { requireOne: usable > 0, quiet: true })) return;
  commit(p, p.selectedIndices, p.jokerText);
  state.ui.handoffDone = "決定しました";
  advanceTurn(state.turnIndex + 1);
}

// 伏せた短所②をめくる（js/ui/cutin.js の演出：裏向きのままドラムロール → めくって表。タップで先へ）。
// 演出のあいだ上の段の短所②は裏のまま。閉じたら表にして、投票へ進むボタンを出す
export function revealHiddenFlaw() {
  if (state.setup.rule !== "blackjack" || state.flaws.revealed || state.flaws.revealing) return;
  state.flaws.revealing = true;
  render();
  playCutins([revealCutin(state.flaws.hidden)], () => {
    if (!state.flaws.revealing) return;
    state.flaws.revealing = false;
    state.flaws.revealed = true;
    render({ focus: '[data-action="start-vote"]' });
    jokerFx();
  });
}

export function startVoting(candidates, isRunoff) {
  if (state.setup.rule === "blackjack" && !state.flaws.revealed) {
    SFX.buzzer();
    showToast("先に2つ目の短所をめくってください");
    return;
  }
  SFX.select();
  const cands = candidates || voteCandidates(state.players);
  state.voting = newVoting(cands, !!isRunoff);
  state.ui.handoffDone = "";
  // パスした人は候補から外す。候補が0人ならこの回は引き分け、1人ならその人の勝ち（投票は飛ばす）
  if (!isRunoff && cands.length <= 1) {
    resolveWithoutVote(cands);
    return;
  }
  advanceVoter(0);
}

export function runoff() {
  startVoting(state.voting.tied.slice(), true);
}

function advanceVoter(idx) {
  const v = state.voting;
  for (; idx < state.players.length; idx++) {
    const voter = state.players[idx];
    v.voterIndex = idx;
    if (!voter.isAI) {
      state.ui.voteSel = null;
      showScreen(humanCount() >= 2 ? "vote_cover" : "vote");
      return;
    }
    const activeFlaws = [state.flaws.visible, state.flaws.revealed ? state.flaws.hidden : null].filter(Boolean);
    const target = cpuVote({ players: state.players, candidates: v.candidates, activeFlaws });
    v.votes.push({ voterIdx: idx, voterName: voter.name, targetIdx: target });
  }
  if (humanCount() >= 2) {
    state.ui.allSetNext = "tally";
    showScreen("all_set");
  } else {
    tallyVotes();
  }
}

export function showVote() {
  SFX.select();
  showScreen("vote");
}

// 投票の画面：回答のカードをタップして選ぶ（もう一度押しても選んだまま）
export function pickVote(idx) {
  if (state.phase !== "vote" || !state.voting.candidates.includes(idx)) return;
  if (state.ui.voteSel !== idx) SFX.select();
  state.ui.voteSel = idx;
  render();
}

// 下の固定のボタン：選んだ回答に投票する
export function castSelectedVote() {
  const sel = state.ui.voteSel;
  if (sel === null) return;
  castVote(sel);
}

export function castVote(targetIdx) {
  const v = state.voting;
  if (state.phase !== "vote" || !v.candidates.includes(targetIdx)) return;
  const voter = state.players[v.voterIndex];
  SFX.vote();
  v.votes.push({ voterIdx: v.voterIndex, voterName: voter.name, targetIdx });
  state.ui.handoffDone = "投票しました";
  advanceVoter(v.voterIndex + 1);
}

function resolveWithoutVote(cands) {
  const v = state.voting;
  v.resolved = true;
  v.noVote = true;
  if (cands.length === 1) {
    const w = cands[0];
    state.players[w].score += 1;
    v.winnerIdx = w;
    v.summary = "👑 " + state.players[w].name + " の勝利！（ほかの人はパスのため投票なし・+1pt）";
    SFX.roundWin();
    FX.confetti(70);
  } else {
    v.summary = "全員パス（出せるカードなし）のため、この回は引き分け（0pt）";
    SFX.gong();
  }
  showScreen("tally");
}

function tallyVotes() {
  const v = state.voting;
  const { counts, max, tops } = countVotes(v.candidates, v.votes);
  v.counts = counts;
  if (tops.length === 1) {
    const w = tops[0];
    state.players[w].score += 1;
    v.winnerIdx = w;
    v.resolved = true;
    v.summary = "👑 " + state.players[w].name + " の勝利！（" + max + "票・+1pt）";
    SFX.roundWin();
    FX.confetti(70);
  } else {
    v.tied = tops;
    v.resolved = false;
    v.summary = "同票になりました！決着方法を選んでください。";
    SFX.gong();
  }
  showScreen("tally");
}

export function resolveTieByCardCount() {
  const v = state.voting;
  if (v.resolved) return;
  const { minLen, winners } = tieBreakByCardCount(v.tied, state.players);
  v.resolved = true;
  if (winners.length === 1) {
    const w = winners[0];
    state.players[w].score += 1;
    v.winnerIdx = w;
    v.summary = "👑 原作ルール（最少枚数：" + minLen + "枚）により " + state.players[w].name + " の勝利！（+1pt）";
    SFX.roundWin();
    FX.confetti(70);
  } else {
    v.summary = "得票数・枚数（" + minLen + "枚）ともに同じため引き分け（0pt）";
    SFX.select();
  }
  render({ focus: '[data-action="next-round"]' });
  announce(v.summary);
}

export function nextRoundOrFinal() {
  if (!state.voting.resolved) return;
  SFX.select();
  if (state.round < MAX_ROUNDS) {
    state.round += 1;
    setupRound();
  } else {
    SFX.grandWin();
    FX.confetti(140);
    showScreen("final");
  }
}

export function copyMultiText() {
  copyText(multiShareText(state.players, state.position), "結果をコピーしました");
}

// タイトルに戻る。対戦の途中なら、得点と手札が消えることを確かめてから
export async function returnToTitle() {
  if (multiInProgress()) {
    const seq = state.ui.screenSeq;
    const ok = await confirmDialog({
      title: "対戦をやめてタイトルに戻りますか？",
      bodyHtml: "<p>ここまでの得点と手札は消えます。</p>",
      okLabel: "タイトルに戻る",
      cancelLabel: "対戦を続ける",
      danger: true
    });
    if (!ok || seq !== state.ui.screenSeq) return;
  }
  SFX.deselect();
  closeCutins({ silent: true });
  showScreen("title");
}
