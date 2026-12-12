// N長1短ゲーム（1台で遊ぶ版）: CPU の考え方（出す長所と投票先を決める）。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

// =========================================================================
// 6. ローカルCPU思考
// =========================================================================
function generateCPUJokerText(posName, flaw) {
  const shortFlaw = flaw.slice(0, 8);
  const map = {
    "採用面接": "「" + shortFlaw + "」を補って余りある圧倒的な実績と即戦力",
    "友達": "「" + shortFlaw + "」すら笑い話にできる最高のノリと優しさ",
    "恋人": "「" + shortFlaw + "」が気にならないほど一途に愛してくれる",
    "ルームメイト": "家賃と光熱費を全額負担してくれる神のような寛大さ",
    "仕事相手": "どんなトラブルも即座に解決してくれる頼もしさ"
  };
  return map[posName] || JOKER_IDEAS[Math.floor(Math.random() * JOKER_IDEAS.length)];
}

function computeCPUMove(player) {
  const visibleFlaw = state.flaws.visible;
  const remRounds = state.maxRounds - state.round + 1;
  const isHeavy = HEAVY_FLAWS.has(visibleFlaw) || state.setup.rule === "blackjack";

  const candidates = player.hand
    .map((card, index) => {
      if (isContradicting(card, [visibleFlaw])) return null;
      let score = 20 + Math.random() * 20;
      if (card === JOKER_ID) {
        score = (remRounds === 1 || isHeavy) ? 90 : 30;
      } else if (STRONG_KEYWORDS.some(k => card.includes(k))) {
        score += 28;
      }
      return { index, card, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) return { indices: [], jokerText: "" };

  let count = isHeavy ? 2 : 1;
  if (remRounds === 1) {
    count = Math.min(candidates.length, Math.max(2, Math.min(4, player.hand.length)));
  } else if (isHeavy && Math.random() < 0.35) {
    count = 3;
  } else if (!isHeavy && Math.random() < 0.45) {
    count = 2;
  }
  count = Math.max(1, Math.min(count, candidates.length));

  const chosen = candidates.slice(0, count);
  const usedJoker = chosen.some(c => c.card === JOKER_ID);
  const jokerText = usedJoker ? generateCPUJokerText(state.position.name, visibleFlaw) : "";

  return { indices: chosen.map(c => c.index), jokerText };
}

function computeCPUVote(voterIdx, candidates) {
  const activeFlaws = [state.flaws.visible, state.flaws.revealed ? state.flaws.hidden : null].filter(Boolean);
  const pool = candidates.slice();
  const targetPool = pool.length > 0 ? pool : candidates;

  let bestIdx = targetPool[0];
  let bestScore = -999;

  targetPool.forEach(idx => {
    const p = state.players[idx];
    let score = 45;
    const n = p.selected.length;
    if (n === 0) score -= 50;
    else if (n === 1) score += 26;
    else if (n === 2) score += 18;
    else if (n === 3) score += 6;
    else score -= (n - 3) * 8;

    p.selected.forEach(c => {
      if (c.isJoker) score += 22;
      else {
        if (STRONG_KEYWORDS.some(k => c.text.includes(k))) score += 14;
        if (isContradicting(c.text, activeFlaws)) score -= 50;
      }
    });

    score += (Math.random() * 14 - 7);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });

  return bestIdx;
}
