// N長1短ゲーム（1台で遊ぶ版）: 対戦モード（1台を回して 2〜4人・3回戦・投票）の進行。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

// =========================================================================
// 8. 対戦モード進行（2〜4人・3回戦・多数決投票）
// =========================================================================
function startMultiGame() {
  const shortage = deckShortage("multi");
  if (shortage) { showToast(shortage); return; }
  SFX.submit();
  const n = state.setup.playerCount;
  state.round = 1;
  state.position = shuffle(POSITIONS)[0];
  state.flawDeck = shuffle(activeFlaws());

  const deck = shuffle(activeStrengths());
  state.players = [];
  let cursor = 0;

  for (let i = 0; i < n; i++) {
    const cfg = state.setup.players[i];
    const drawCount = state.setup.multiJoker ? 9 : 10;
    const hand = deck.slice(cursor, cursor + drawCount);
    cursor += drawCount;
    if (state.setup.multiJoker) hand.push(JOKER_ID);

    state.players.push({
      id: i,
      name: (cfg.name || "").trim() || defaultPlayerName(i, cfg.isAI),
      isAI: cfg.isAI,
      hand,
      selectedIndices: [],
      jokerText: "",
      selected: [],
      score: 0
    });
  }

  setupRound();
}

function setupRound() {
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
  state.voting = {
    voterIndex: 0,
    candidates: [],
    votes: [],
    counts: {},
    tied: [],
    winnerIdx: null,
    isRunoff: false,
    resolved: false,
    summary: ""
  };
  advanceTurn(0);
}

function advanceTurn(idx) {
  if (idx >= state.players.length) {
    state.phase = "reveal";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  state.turnIndex = idx;
  const p = state.players[idx];
  if (p.isAI) {
    const move = computeCPUMove(p);
    p.selected = move.indices.map(i => ({
      text: p.hand[i] === JOKER_ID ? move.jokerText : p.hand[i],
      isJoker: p.hand[i] === JOKER_ID
    }));
    p.hand = p.hand.filter((_, i) => !move.indices.includes(i));
    advanceTurn(idx + 1);
  } else {
    state.phase = humanCount() >= 2 ? "cover" : "turn";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function toggleMultiCard(cardIdx) {
  const p = state.players[state.turnIndex];
  const card = p.hand[cardIdx];
  if (isContradicting(card, [state.flaws.visible])) {
    SFX.buzzer();
    showToast("短所と矛盾するため選べません");
    return;
  }
  const pos = p.selectedIndices.indexOf(cardIdx);
  if (pos >= 0) {
    p.selectedIndices.splice(pos, 1);
    SFX.deselect();
  } else {
    p.selectedIndices.push(cardIdx);
    if (card === JOKER_ID) {
      SFX.joker();
      FX.sparkleJoker();
    } else {
      SFX.select();
    }
  }
  render();
}

function submitMultiTurn() {
  const p = state.players[state.turnIndex];
  const usableCount = p.hand.filter(c => !isContradicting(c, [state.flaws.visible])).length;
  if (usableCount > 0 && p.selectedIndices.length === 0) {
    SFX.buzzer();
    showToast("長所カードを1枚以上選んでください");
    return;
  }
  const hasJoker = p.selectedIndices.some(i => p.hand[i] === JOKER_ID);
  if (hasJoker && !p.jokerText.trim()) {
    SFX.buzzer();
    showToast("JOKERの長所を入力してください");
    return;
  }
  if (hasJoker) {
    SFX.joker();
    FX.sparkleJoker();
  } else {
    SFX.submit();
  }

  p.selected = p.selectedIndices.map(i => ({
    text: p.hand[i] === JOKER_ID ? p.jokerText.trim() : p.hand[i],
    isJoker: p.hand[i] === JOKER_ID
  }));
  p.hand = p.hand.filter((_, i) => !p.selectedIndices.includes(i));
  advanceTurn(state.turnIndex + 1);
}

function revealHiddenFlaw() {
  if (state.flaws.revealed || state.flaws.revealing) return;
  state.flaws.revealing = true;
  const wrap = document.getElementById("multi-flip-wrap");
  const btn = document.getElementById("multi-reveal-btn");
  if (btn) btn.disabled = true;
  if (wrap) wrap.classList.add("suspense");
  SFX.suspenseRoll();

  setTimeout(() => {
    state.flaws.revealing = false;
    state.flaws.revealed = true;
    SFX.revealImpact();
    FX.flash("crimson");
    FX.shockwave();
    FX.shakeScreen();
    render();
  }, 750);
}

function startVoting(candidates, isRunoff) {
  if (state.setup.rule === "blackjack" && !state.flaws.revealed) {
    SFX.buzzer();
    showToast("先に2つ目の短所をめくってください");
    return;
  }
  SFX.select();
  state.voting = {
    voterIndex: 0,
    candidates: candidates || state.players.map((_, i) => i),
    votes: [],
    counts: {},
    tied: [],
    winnerIdx: null,
    isRunoff: !!isRunoff,
    resolved: false,
    summary: ""
  };
  advanceVoter(0);
}

function advanceVoter(idx) {
  if (idx >= state.players.length) {
    tallyVotes();
    return;
  }
  state.voting.voterIndex = idx;
  const voter = state.players[idx];
  if (voter.isAI) {
    const target = computeCPUVote(idx, state.voting.candidates);
    state.voting.votes.push({ voterIdx: idx, voterName: voter.name, targetIdx: target });
    advanceVoter(idx + 1);
  } else {
    state.phase = humanCount() >= 2 ? "vote_cover" : "vote";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function castVote(targetIdx) {
  const voter = state.players[state.voting.voterIndex];
  SFX.vote();
  state.voting.votes.push({
    voterIdx: state.voting.voterIndex,
    voterName: voter.name,
    targetIdx
  });
  advanceVoter(state.voting.voterIndex + 1);
}

function tallyVotes() {
  const counts = {};
  state.voting.candidates.forEach(c => { counts[c] = 0; });
  state.voting.votes.forEach(v => {
    if (counts[v.targetIdx] !== undefined) counts[v.targetIdx] += 1;
  });
  state.voting.counts = counts;

  const maxVotes = Math.max.apply(null, state.voting.candidates.map(c => counts[c]));
  const tops = state.voting.candidates.filter(c => counts[c] === maxVotes);

  if (tops.length === 1) {
    const w = tops[0];
    state.players[w].score += 1;
    state.voting.winnerIdx = w;
    state.voting.resolved = true;
    state.voting.summary = "👑 " + state.players[w].name + " の勝利！（" + maxVotes + "票・+1pt）";
    SFX.roundWin();
    FX.confetti(70);
  } else {
    state.voting.tied = tops;
    state.voting.resolved = false;
    state.voting.summary = "同票になりました！決着方法を選んでください。";
    SFX.gong();
  }
  state.phase = "tally";
  render();
  animateTallyBars();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function animateTallyBars() {
  requestAnimationFrame(() => {
    document.querySelectorAll(".bar-fill[data-pct]").forEach(el => {
      el.style.width = el.getAttribute("data-pct") + "%";
    });
  });
}

function resolveTieByCardCount() {
  const tied = state.voting.tied;
  const minLen = Math.min.apply(null, tied.map(i => state.players[i].selected.length));
  const winners = tied.filter(i => state.players[i].selected.length === minLen);
  state.voting.resolved = true;
  if (winners.length === 1) {
    const w = winners[0];
    state.players[w].score += 1;
    state.voting.winnerIdx = w;
    state.voting.summary = "👑 原作ルール（最少枚数：" + minLen + "枚）により " + state.players[w].name + " の勝利！（+1pt）";
    SFX.roundWin();
    FX.confetti(70);
  } else {
    state.voting.summary = "得票数・枚数（" + minLen + "枚）ともに同じため引き分け（0pt）";
    SFX.select();
  }
  render();
  animateTallyBars();
}

function nextRoundOrFinal() {
  SFX.select();
  if (state.round < state.maxRounds) {
    state.round += 1;
    setupRound();
  } else {
    SFX.grandWin();
    FX.confetti(140);
    state.phase = "final";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function buildMultiShareText() {
  const maxScore = Math.max.apply(null, state.players.map(p => p.score));
  const winners = state.players.filter(p => p.score === maxScore).map(p => p.name).join("・");
  const scoreLines = state.players.map(p => p.name + "：" + p.score + "pt").join(" / ");
  return "【N長1短ゲーム 3回戦結果】\nポジション：" + state.position.name + "\n優勝：" + winners + "\nスコア：" + scoreLines + "\n#N長1短ゲーム";
}

function returnToTitle() {
  SFX.deselect();
  state.phase = "title";
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
