// N長1短ゲーム（1台で遊ぶ版）: 対戦モードの画面。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

function viewCover() {
  const p = state.players[state.turnIndex];
  return (
    viewPositionBanner(state.position) +
    viewScoreStrip() +
    '<div class="panel cover-box">' +
      '<div class="hero-emblem">◆ NEXT PLAYER ◆</div>' +
      '<h2 style="margin:6px 0 20px; font-size:24px; color:var(--gold-light);">' + esc(p.name) + ' の番です</h2>' +
      '<button type="button" class="btn primary" onclick="SFX.select(); state.phase=\'turn\'; render();">タップして手札を表示</button>' +
    '</div>'
  );
}

// --- 対戦：人間ターン ---
function viewTurn() {
  const p = state.players[state.turnIndex];
  const rem = state.maxRounds - state.round + 1;
  const hasJoker = p.selectedIndices.some(i => p.hand[i] === JOKER_ID);

  return (
    viewPositionBanner(state.position) +
    viewScoreStrip() +
    viewMultiFlaws(false) +

    '<div class="panel" style="padding:12px 15px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
      '<div><strong>' + esc(p.name) + '</strong> の手札 <span class="muted">（残り' + rem + '回戦で配分）</span></div>' +
      '<span class="pill">選択中：' + p.selectedIndices.length + '枚</span>' +
    '</div>' +

    '<div class="hand-grid">' +
      p.hand.map((card, i) => {
        const isJoker = card === JOKER_ID;
        const order = p.selectedIndices.indexOf(i);
        const isSel = order >= 0;
        const isBlk = isContradicting(card, [state.flaws.visible]);
        return (
          '<button type="button" class="card-btn ' + (isJoker ? 'joker ' : '') + (isSel ? 'selected ' : '') + (isBlk ? 'blocked' : '') + '" onclick="toggleMultiCard(' + i + ')">' +
            '<div class="card-top">' +
              '<span>' + (isJoker ? '👑 JOKER' : '長所') + '</span>' +
              (isSel ? '<span class="order-badge">' + (order + 1) + '</span>' : '') +
            '</div>' +
            '<div class="card-text">' + (isJoker ? '自由入力の切り札' : esc(card)) + '</div>' +
            (isBlk ? '<span class="contra-stamp">矛盾NG</span>' : '') +
          '</button>'
        );
      }).join("") +
    '</div>' +

    (hasJoker ? (
      '<div class="panel" style="border-color:var(--gold); background:rgba(36,21,56,0.86);">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">' +
          '<label class="setting-label" for="multi-joker-input" style="margin:0;">👑 JOKER：オリジナル長所を入力</label>' +
          '<button type="button" class="btn subtle" onclick="summonJokerIdea(\'multi\')">🎲 切り札アイデアを召喚</button>' +
        '</div>' +
        '<input id="multi-joker-input" type="text" maxlength="40" value="' + esc(p.jokerText) + '" oninput="state.players[state.turnIndex].jokerText=this.value" placeholder="例：短所すら愛嬌に見える圧倒的な人柄" />' +
      '</div>'
    ) : '')
  );
}

// --- 対戦：プレゼン一覧 ---
function viewReveal() {
  const needFlip = state.setup.rule === "blackjack" && !state.flaws.revealed;

  return (
    viewPositionBanner(state.position) +
    viewScoreStrip() +
    viewMultiFlaws(true) +

    '<div class="pres-grid">' +
      state.players.map(p => {
        const hasPostContra = state.flaws.revealed && p.selected.some(c => !c.isJoker && isContradicting(c.text, [state.flaws.hidden]));
        return (
          '<div class="pres-card">' +
            '<div>' +
              '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:9px;">' +
                '<strong style="font-size:15px;">' + esc(p.name) + '</strong>' +
                '<span class="pill ivory">' + p.selected.length + '枚</span>' +
              '</div>' +
              '<div class="chip-list">' +
                (p.selected.length > 0
                  ? p.selected.map(c => '<span class="chip ' + (c.isJoker ? 'joker' : '') + '">' + (c.isJoker ? '👑 ' : '') + esc(c.text) + '</span>').join("")
                  : '<span class="muted-dark">カードなし</span>') +
              '</div>' +
              (hasPostContra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : '') +
            '</div>' +
          '</div>'
        );
      }).join("") +
    '</div>' +

    (needFlip
      ? '<button type="button" class="btn crimson block" onclick="revealHiddenFlaw()">🃏 2つ目の短所をめくる</button>'
      : '<button type="button" class="btn primary block" onclick="startVoting()">全員で多数決投票へ進む</button>')
  );
}

// --- 投票カバー ---
function viewVoteCover() {
  const voter = state.players[state.voting.voterIndex];
  return (
    viewPositionBanner(state.position) +
    '<div class="panel cover-box">' +
      '<div class="hero-emblem">◆ ' + (state.voting.isRunoff ? '決選投票' : '多数決投票') + ' ◆</div>' +
      '<h2 style="margin:6px 0 20px; font-size:24px; color:var(--gold-light);">' + esc(voter.name) + ' の投票です</h2>' +
      '<button type="button" class="btn primary" onclick="SFX.select(); state.phase=\'vote\'; render();">タップして投票画面を開く</button>' +
    '</div>'
  );
}

// --- 投票画面 ---
function viewVote() {
  const voterIdx = state.voting.voterIndex;
  const voter = state.players[voterIdx];
  const activeFlaws = [state.flaws.visible, state.flaws.revealed ? state.flaws.hidden : null].filter(Boolean);
  const otherCandidates = state.voting.candidates.slice();
  const displayCandidates = otherCandidates.length > 0 ? otherCandidates : state.voting.candidates;

  return (
    viewPositionBanner(state.position) +
    viewMultiFlaws(false) +

    '<div class="panel" style="padding:13px 16px;">' +
      '<strong>' + esc(voter.name) + '</strong> の1票：一番「これなら許せる」と思う回答をタップしてください。' +
    '</div>' +

    '<div class="pres-grid">' +
      displayCandidates.map(idx => {
        const p = state.players[idx];
        const hasContra = p.selected.some(c => !c.isJoker && isContradicting(c.text, activeFlaws));
        return (
          '<div class="pres-card votable" onclick="castVote(' + idx + ')">' +
            '<div>' +
              '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:9px;">' +
                '<strong style="font-size:15px;">' + esc(p.name) + (idx === voterIdx ? ' <span class="muted">（自分）</span>' : '') + '</strong>' +
                '<span class="pill ivory">' + p.selected.length + '枚</span>' +
              '</div>' +
              '<div class="chip-list">' +
                (p.selected.length > 0
                  ? p.selected.map(c => '<span class="chip ' + (c.isJoker ? 'joker' : '') + '">' + (c.isJoker ? '👑 ' : '') + esc(c.text) + '</span>').join("")
                  : '<span class="muted-dark">カードなし</span>') +
              '</div>' +
              (hasContra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : '') +
            '</div>' +
            '<button type="button" class="btn primary block" style="margin-top:4px;">' + esc(p.name) + ' に投票する</button>' +
          '</div>'
        );
      }).join("") +
    '</div>'
  );
}

// --- 開票画面 ---
function viewTally() {
  const v = state.voting;
  const total = v.votes.length || 1;

  return (
    viewPositionBanner(state.position) +
    viewMultiFlaws(false) +
    (v.resolved ? '<div class="brass-banner">' + esc(v.summary) + '</div>' : '') +

    '<div class="panel">' +
      '<h2 style="margin:0 0 14px; font-size:18px; color:var(--gold-light);">◆ 開票結果（全' + total + '票）</h2>' +
      v.candidates.map(idx => {
        const p = state.players[idx];
        const c = v.counts[idx] || 0;
        const pct = Math.round((c / total) * 100);
        const isWin = v.winnerIdx === idx;
        return (
          '<div style="margin-bottom:13px; padding:' + (isWin ? '10px 12px' : '0') + '; border-radius:10px; ' + (isWin ? 'background:rgba(212,175,55,0.16); border:1.5px solid var(--gold);' : '') + '">' +
            '<div style="display:flex; justify-content:space-between; font-size:14px;">' +
              '<span>' + (isWin ? '👑 ' : '') + '<strong>' + esc(p.name) + '</strong> <span class="muted">（' + p.selected.length + '枚）</span></span>' +
              '<strong style="color:var(--gold-light);">' + c + '票</strong>' +
            '</div>' +
            '<div class="bar-track"><div class="bar-fill" data-pct="' + pct + '"></div></div>' +
          '</div>'
        );
      }).join("") +

      '<div style="margin-top:16px; padding-top:12px; border-top:1px solid rgba(212,175,55,0.3);">' +
        '<div class="setting-label" style="margin-bottom:8px;">投票内訳</div>' +
        '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:7px; font-size:12.5px;">' +
          v.votes.map(x => (
            '<div style="background:rgba(0,0,0,0.34); border:1px solid rgba(212,175,55,0.25); padding:7px 10px; border-radius:8px;">' +
              esc(x.voterName) + ' → <strong style="color:var(--gold-light);">' + esc(state.players[x.targetIdx].name) + '</strong>' +
            '</div>'
          )).join("") +
        '</div>' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      (!v.resolved ? (
        '<div style="font-weight:900; font-size:15px; margin-bottom:12px; color:var(--gold-light);">' + esc(v.summary) + '</div>' +
        '<div class="btn-grid">' +
          '<button type="button" class="btn primary" onclick="startVoting(state.voting.tied, true)">決選投票を行う</button>' +
          '<button type="button" class="btn" onclick="resolveTieByCardCount()">原作ルール通り少ない枚数を勝者にする</button>' +
        '</div>'
      ) : (
        '<button type="button" class="btn primary block" onclick="nextRoundOrFinal()">' +
          (state.round < state.maxRounds ? '第' + (state.round + 1) + '回戦へ進む' : '最終結果を見る') +
        '</button>'
      )) +
    '</div>'
  );
}

// --- 対戦：最終結果 ---
function viewFinal() {
  const sorted = state.players.slice().sort((a, b) => b.score - a.score);
  const maxScore = sorted[0].score;
  const winners = sorted.filter(p => p.score === maxScore).map(p => p.name).join("・");
  const shareText = buildMultiShareText();

  return (
    viewPositionBanner(state.position) +
    '<div class="brass-banner" style="font-size:21px; padding:18px;">👑 総合優勝：' + esc(winners) + ' 👑</div>' +

    '<div class="panel">' +
      '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(135px, 1fr)); gap:9px;">' +
        sorted.map((p, idx) => {
          const isTop = p.score === maxScore;
          return (
            '<div class="pres-card ' + (isTop ? 'winner-glow' : '') + '" style="text-align:center; padding:12px; gap:4px;">' +
              '<div class="muted-dark" style="font-weight:800;">' + (isTop ? '👑 ' : '') + (idx + 1) + '位</div>' +
              '<div style="font-weight:900; font-size:15px;">' + esc(p.name) + '</div>' +
              '<div style="font-size:22px; font-weight:900; color:var(--emerald);">' + p.score + 'pt</div>' +
            '</div>'
          );
        }).join("") +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<h3 style="margin:0 0 4px; font-size:17px; color:var(--gold-light);">◆ 余った手札で誕生した謎の人物像</h3>' +
      '<p class="muted" style="margin:0 0 12px;">3回戦で使われずに残った長所を合体させた人物</p>' +
      '<div class="pres-grid" style="margin-bottom:0;">' +
        state.players.map(p => (
          '<div class="pres-card" style="padding:13px;">' +
            '<div style="font-weight:900; margin-bottom:7px;">' + esc(p.name) + ' の余り手札（' + p.hand.length + '枚）</div>' +
            (p.hand.length === 0
              ? '<div class="muted-dark">すべて使い切りました！</div>'
              : '<div class="chip-list">' + p.hand.map(c => '<span class="chip ' + (c === JOKER_ID ? 'joker' : '') + '">' + (c === JOKER_ID ? '👑 未使用JOKER' : esc(c)) + '</span>').join("") + '</div>') +
          '</div>'
        )).join("") +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="btn-grid">' +
        '<a class="btn primary" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(shareText) + '">𝕏 に結果を投稿</a>' +
        '<button type="button" class="btn" onclick="copyText(buildMultiShareText(), \'結果をコピーしました\')">結果テキストをコピー</button>' +
        '<button type="button" class="btn navy" onclick="startMultiGame()">もう一度遊ぶ</button>' +
        '<button type="button" class="btn" onclick="returnToTitle()">タイトルに戻る</button>' +
      '</div>' +
    '</div>'
  );
}
