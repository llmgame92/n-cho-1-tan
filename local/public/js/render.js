// N長1短ゲーム（1台で遊ぶ版）: 共通の画面部品・render()・タイトル画面。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

// =========================================================================
// 9. 共通パーツ＆画面レンダリング
// =========================================================================
function renderTopbar() {
  const bar = document.getElementById("topbar");
  if (!bar) return;
  const isTitle = state.phase === "title";
  const isMulti = state.setup.mode === "multi" && !isTitle && state.phase.indexOf("solo") !== 0;

  bar.innerHTML =
    '<div class="topbar-inner">' +
      '<div class="topbar-left">' +
        (!isTitle ? '<button type="button" class="btn subtle" onclick="returnToTitle()">← タイトル</button>' : '') +
        '<span class="brand-mini">◆ N長1短ゲーム</span>' +
        (isMulti ? '<span class="pill">Round ' + state.round + ' / ' + state.maxRounds + '</span>' : '') +
      '</div>' +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle" onclick="openRuleModal()">📖 ルール</button>' +
        '<button type="button" class="sound-btn ' + (SFX.enabled ? '' : 'off') + '" onclick="toggleSound()">' +
          (SFX.enabled ? '🔊 音 ON' : '🔇 音 OFF') +
        '</button>' +
      '</div>' +
    '</div>';
}

function viewPositionBanner(pos) {
  return (
    '<section class="position-banner ' + pos.cls + '" aria-label="ポジション">' +
      '<div class="position-icon">' + pos.icon + '</div>' +
      '<div class="position-body">' +
        '<div class="position-kicker">POSITION / 許容ライン</div>' +
        '<div class="position-name">' + esc(pos.name) + '</div>' +
        '<div class="position-sub">' + esc(pos.desc) + '</div>' +
      '</div>' +
    '</section>'
  );
}

function viewScoreStrip() {
  return (
    '<div class="score-strip">' +
      state.players.map((p, i) => {
        const isActive = (state.phase === "turn" || state.phase === "cover") && state.turnIndex === i;
        return (
          '<div class="score-chip ' + (isActive ? 'active' : '') + '">' +
            '<span><strong>' + esc(p.name) + '</strong> <span class="muted">(' + p.hand.length + '枚)</span></span>' +
            '<strong style="color:var(--gold-light);">' + p.score + 'pt</strong>' +
          '</div>'
        );
      }).join("") +
    '</div>'
  );
}

function viewMultiFlaws(allowRevealBtn) {
  const isBJ = state.setup.rule === "blackjack";
  return (
    '<div class="flaw-grid">' +
      '<div class="flaw-card">' +
        '<div class="flaw-kicker">短所 ' + (isBJ ? '①' : '') + '</div>' +
        '<div class="flaw-text">' + esc(state.flaws.visible) + '</div>' +
      '</div>' +
      (isBJ ? (
        '<div id="multi-flip-wrap" class="flip-wrap">' +
          '<div class="flip-inner ' + (state.flaws.revealed ? 'flipped' : '') + '">' +
            '<div class="flip-face flip-front">' +
              '<div style="font-size:11px; font-weight:900; letter-spacing:0.12em;">◆ 短所 ②（裏向き） ◆</div>' +
              (allowRevealBtn
                ? '<button id="multi-reveal-btn" type="button" class="btn crimson" style="margin-top:8px;" onclick="revealHiddenFlaw()">🃏 2つ目の短所をめくる</button>'
                : '<div style="font-size:12px; margin-top:4px; opacity:0.85;">全員の提出後にオープン</div>') +
            '</div>' +
            '<div class="flip-face flip-back">' +
              '<div class="flaw-kicker">短所 ②（オープン）</div>' +
              '<div class="flaw-text">' + esc(state.flaws.hidden || "") + '</div>' +
            '</div>' +
          '</div>' +
        '</div>'
      ) : '') +
    '</div>'
  );
}

function renderStickyBar() {
  const bar = document.getElementById("sticky-bar");
  if (!bar) return;
  if (state.phase === "solo_turn") {
    const n = state.solo.selectedIndices.length;
    bar.style.display = "block";
    bar.innerHTML =
      '<div class="sticky-bar-inner">' +
        '<span class="pill">選択中：' + n + '枚</span>' +
        '<button type="button" class="btn primary" style="flex:1; max-width:340px;" onclick="submitSoloTurn()">この' + n + '枚で提出する</button>' +
      '</div>';
  } else if (state.phase === "turn") {
    const p = state.players[state.turnIndex];
    const n = p.selectedIndices.length;
    bar.style.display = "block";
    bar.innerHTML =
      '<div class="sticky-bar-inner">' +
        '<span class="pill">選択中：' + n + '枚</span>' +
        '<button type="button" class="btn primary" style="flex:1; max-width:340px;" onclick="submitMultiTurn()">この' + n + '枚で決定する</button>' +
      '</div>';
  } else {
    bar.style.display = "none";
    bar.innerHTML = "";
  }
}

function render() {
  renderTopbar();
  renderStickyBar();
  const app = document.getElementById("app");
  if (!app) return;
  switch (state.phase) {
    case "title": app.innerHTML = viewTitle(); break;
    case "solo_turn": app.innerHTML = viewSoloTurn(); break;
    case "solo_result": app.innerHTML = viewSoloResult(); break;
    case "cover": app.innerHTML = viewCover(); break;
    case "turn": app.innerHTML = viewTurn(); break;
    case "reveal": app.innerHTML = viewReveal(); break;
    case "vote_cover": app.innerHTML = viewVoteCover(); break;
    case "vote": app.innerHTML = viewVote(); break;
    case "tally": app.innerHTML = viewTally(); break;
    case "final": app.innerHTML = viewFinal(); break;
  }
}

// --- タイトル画面 ---
function viewTitle() {
  const s = state.setup;
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ CLASSIC TABLETOP CARD GAME ◆</div>' +
      '<h1 class="hero-title">N長1短ゲーム</h1>' +
      '<p class="hero-sub">指定されたポジションで、強烈な「短所」を手札の「長所」で相殺せよ。<br>より少ない枚数で「これなら許せる」と思わせた人の勝ち。</p>' +
      '<p class="hero-sub" style="font-size:12px;opacity:.85;margin-top:6px">v0.0.1｜非公式ファンメイド版｜原案：たむらかえさん（<a href="https://www.youtube.com/watch?v=XOJwDgUwL_M" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline">どんじゃす #16</a>）｜<a href="https://n-cho-1-tan-online.pages.dev/terms.html" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">免責事項</a></p>' +
      '<div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">' +
        '<button type="button" class="btn subtle" onclick="openRuleModal()">📖 ルール説明</button>' +
        '<a class="btn primary" href="https://n-cho-1-tan-online.pages.dev/">🌐 オンライン対戦（N長1短 online）</a>' +
        '<button type="button" class="btn subtle" onclick="openDeckModal()">🃏 デッキ編集（短所' + activeFlaws().length + '・長所' + activeStrengths().length + '）</button>' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-group">' +
        '<span class="setting-label">モード選択</span>' +
        '<div class="seg-grid">' +
          '<button type="button" class="seg-btn ' + (s.mode === "solo" ? "active" : "") + '" onclick="SFX.select(); state.setup.mode=\'solo\'; render();">ソロモード（SNSシェア）</button>' +
          '<button type="button" class="seg-btn ' + (s.mode === "multi" ? "active" : "") + '" onclick="SFX.select(); state.setup.mode=\'multi\'; render();">対戦モード（2〜4人）</button>' +
        '</div>' +
      '</div>' +

      '<div class="setting-group">' +
        '<span class="setting-label">ルール</span>' +
        '<div class="seg-grid">' +
          '<button type="button" class="seg-btn ' + (s.rule === "normal" ? "active" : "") + '" onclick="SFX.select(); state.setup.rule=\'normal\'; render();">N長1短（通常）</button>' +
          '<button type="button" class="seg-btn ' + (s.rule === "blackjack" ? "active" : "") + '" onclick="SFX.select(); state.setup.rule=\'blackjack\'; render();">N長2短（ブラックジャック）</button>' +
        '</div>' +
      '</div>' +

      (s.mode === "solo" ? (
        '<div class="setting-group">' +
          '<span class="setting-label">ジョーカー（自由記述の長所カード1枚）</span>' +
          '<div class="seg-grid">' +
            '<button type="button" class="seg-btn ' + (!s.soloJoker ? "active" : "") + '" onclick="SFX.select(); state.setup.soloJoker=false; render();">OFF</button>' +
            '<button type="button" class="seg-btn ' + (s.soloJoker ? "active" : "") + '" onclick="SFX.joker(); FX.sparkleJoker(); state.setup.soloJoker=true; render();">ON</button>' +
          '</div>' +
        '</div>' +
        '<div class="setting-group">' +
          '<div class="muted" style="background:rgba(0,0,0,0.28); padding:11px 13px; border-radius:10px; border:1px solid rgba(212,175,55,0.25);">' +
            '遊ぶたびにランダムなポジション・短所・手札10枚が配られます。結果を画像付きで𝕏にシェアし、同じ条件のプレイヤーといいね数で勝負できます。' +
          '</div>' +
        '</div>'
      ) : (
        '<div class="setting-group">' +
          '<span class="setting-label">ジョーカー（全員の手札に1枚）</span>' +
          '<div class="seg-grid">' +
            '<button type="button" class="seg-btn ' + (!s.multiJoker ? "active" : "") + '" onclick="SFX.select(); state.setup.multiJoker=false; render();">OFF</button>' +
            '<button type="button" class="seg-btn ' + (s.multiJoker ? "active" : "") + '" onclick="SFX.joker(); FX.sparkleJoker(); state.setup.multiJoker=true; render();">ON</button>' +
          '</div>' +
        '</div>' +
        '<div class="setting-group">' +
          '<span class="setting-label">参加人数</span>' +
          '<div class="seg-row">' +
            [2, 3, 4].map(n => (
              '<button type="button" class="seg-btn ' + (s.playerCount === n ? "active" : "") + '" onclick="SFX.select(); state.setup.playerCount=' + n + '; render();">' + n + '人</button>'
            )).join("") +
          '</div>' +
        '</div>' +
        '<div class="setting-group">' +
          '<span class="setting-label">プレイヤー設定</span>' +
          Array.from({ length: s.playerCount }).map((_, i) => {
            const p = s.players[i];
            return (
              '<div class="player-row">' +
                '<span class="player-badge">P' + (i + 1) + '</span>' +
                '<input type="text" maxlength="12" value="' + esc(p.name) + '" oninput="state.setup.players[' + i + '].name=this.value" />' +
                '<button type="button" class="role-btn ' + (!p.isAI ? "human" : "") + '" onclick="togglePlayerRole(' + i + ')">' +
                  (p.isAI ? "CPU" : "人間") +
                '</button>' +
              '</div>'
            );
          }).join("") +
        '</div>'
      )) +

      '<button type="button" class="btn primary block" style="margin-top:8px;" onclick="' + (s.mode === "solo" ? "startSoloGame()" : "startMultiGame()") + '">' +
        (s.mode === "solo" ? "ソロモードをはじめる" : "対戦をはじめる（3回戦）") +
      '</button>' +
    '</div>'
  );
}

// --- ソロ：手札選択 ---
