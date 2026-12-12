// N長1短ゲーム（1台で遊ぶ版）: ソロモードの進行（配る・選ぶ・提出・2つ目の短所をめくる・シェア）。
import { POSITIONS, JOKER_IDEAS } from "./shared/cards.js";
import { cleanText } from "./shared/text.js";
import { activeCards } from "./shared/deckcode.js";
import { state, newSolo, deckCounts, HAND_SIZE, JOKER_MAX_LEN } from "./state.js";
import { shuffle, strengthCard, jokerCard, cardBlocked, deckShortage, soloShareText, soloThemeTag } from "./rules.js";
import { SFX } from "./sfx.js";
import { FX } from "./fx.js";
import { render, showScreen, screenTimeout, refreshSoloOutputs } from "./render.js";
import { showToast, announce, copyText } from "./ui.js";
import { playCutins } from "./cutin.js";
import { themeCutin } from "./views/cutin.js";

export function startSoloGame() {
  const shortage = deckShortage(state.setup, "solo", deckCounts());
  if (shortage) { showToast(shortage); return; }
  SFX.submit();
  const pos = shuffle(POSITIONS)[0];
  const flawPool = shuffle(activeCards(state.deck, "flaws"));
  const drawCount = state.setup.soloJoker ? HAND_SIZE - 1 : HAND_SIZE;
  const hand = shuffle(activeCards(state.deck, "strengths")).slice(0, drawCount).map(strengthCard);
  if (state.setup.soloJoker) hand.push(jokerCard());

  state.solo = Object.assign(newSolo(), {
    position: pos,
    visibleFlaw: flawPool[0],
    hiddenFlaw: state.setup.rule === "blackjack" ? flawPool[1] : null,
    hand
  });
  showScreen("solo_turn");
  // ソロは1回きりなので、回戦のカットインは出さず、テーマのカットインだけ
  playCutins([themeCutin(pos, { solo: true })]);
}

// 手札のカードを選ぶ・外す（ソロ・対戦で共通）。p は { hand, selectedIndices }
// quiet：対戦（1台を回す）では、JOKER を選んでも普通のカードと同じ音にして、きらきらも出さない（周りにバレないように）
// max：対戦で1回に出せる枚数の上限（rules.js の maxPlayable）。maxText：上限に達したときのトーストの文
export function toggleCard(p, idx, flaw, { quiet = false, max = null, maxText = "" } = {}) {
  const card = p.hand[idx];
  if (!card) return;
  if (cardBlocked(card, [flaw])) {
    SFX.buzzer();
    showToast("短所と矛盾するため選べません");
    return;
  }
  const pos = p.selectedIndices.indexOf(idx);
  if (pos >= 0) {
    p.selectedIndices.splice(pos, 1);
    SFX.deselect();
  } else {
    if (max !== null && p.selectedIndices.length >= max) {
      SFX.buzzer();
      showToast(maxText);
      return;
    }
    p.selectedIndices.push(idx);
    if (card.isJoker && !quiet) {
      SFX.joker();
      FX.sparkleJoker();
    } else {
      SFX.select();
    }
  }
  render();
}

export function toggleSoloCard(idx) {
  toggleCard(state.solo, idx, state.solo.visibleFlaw);
}

// 切り札アイデアを JOKER の欄に入れる（ソロ・対戦で共通）
export function summonJokerIdea() {
  const idea = JOKER_IDEAS[Math.floor(Math.random() * JOKER_IDEAS.length)];
  if (state.phase === "solo_turn") {
    SFX.joker();
    FX.sparkleJoker();
  } else {
    SFX.select();   // 対戦では周りにバレないように、普通の音だけ
  }
  const target = state.phase === "solo_turn" ? state.solo : state.players[state.turnIndex];
  target.jokerText = idea;
  const el = document.getElementById(state.phase === "solo_turn" ? "solo-joker-input" : "multi-joker-input");
  if (el) el.value = idea;
  announce("JOKER の欄に「" + idea + "」を入れました");
}

// 出すカードを確かめる（ソロ・対戦で共通）。だめなら理由を出して false
export function checkSubmission(p, { requireOne, quiet = false }) {
  if (requireOne && p.selectedIndices.length === 0) {
    SFX.buzzer();
    showToast("長所カードを1枚以上選んでください");
    return false;
  }
  const hasJoker = p.selectedIndices.some(i => p.hand[i].isJoker);
  if (hasJoker && !cleanText(p.jokerText, JOKER_MAX_LEN)) {
    SFX.buzzer();
    showToast("JOKERの長所を入力してください");
    return false;
  }
  if (hasJoker && !quiet) {
    SFX.joker();
    FX.sparkleJoker();
  } else {
    SFX.submit();
  }
  return true;
}

// 選んだカードを { text, isJoker } の一覧にする（JOKER には入れた文を付ける）
export function selectedCards(hand, indices, jokerText) {
  const joker = cleanText(jokerText, JOKER_MAX_LEN);
  return indices.map(i => ({ text: hand[i].isJoker ? joker : hand[i].text, isJoker: hand[i].isJoker }));
}

export function submitSoloTurn() {
  const s = state.solo;
  if (!checkSubmission(s, { requireOne: true })) return;
  s.selectedCards = selectedCards(s.hand, s.selectedIndices, s.jokerText);
  showScreen("solo_result");
}

// 2つ目の短所をめくる（0.75秒の溜めのあと）
export function triggerSoloReveal() {
  const s = state.solo;
  if (!s.hiddenFlaw || s.hiddenRevealed || s.revealing) return;
  s.revealing = true;
  render();
  SFX.suspenseRoll();
  screenTimeout(() => {
    s.revealing = false;
    s.hiddenRevealed = true;
    state.ui.flipPending = true;
    SFX.revealImpact();
    FX.flash("crimson");
    FX.shockwave();
    FX.shakeScreen();
    render();
    announce("2つ目の短所：" + s.hiddenFlaw);
  }, 750);
}

export function onSoloCommentInput(value) {
  state.solo.comment = value;
  const cnt = document.getElementById("solo-comment-cnt");
  if (cnt) cnt.textContent = value.length + " / 80";
}

// 入力が止まってから画像を作り直す（日本語入力の変換中は作り直さない）
let commentTimer = null;
export function scheduleSoloRefresh(ms) {
  clearTimeout(commentTimer);
  commentTimer = setTimeout(() => {
    if (state.phase === "solo_result") refreshSoloOutputs();
  }, ms);
}

export function openSoloXPost() {
  SFX.select();
  window.open("https://twitter.com/intent/tweet?text=" + encodeURIComponent(soloShareText(state.solo)), "_blank", "noopener,noreferrer");
}

export function openSoloXSearch() {
  SFX.select();
  window.open("https://twitter.com/search?q=" + encodeURIComponent(soloThemeTag(state.solo)) + "&f=top", "_blank", "noopener,noreferrer");
}

export function copySoloText() {
  copyText(soloShareText(state.solo), "投稿テキストをコピーしました");
}
