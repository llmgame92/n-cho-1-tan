// N長1短ゲーム（1台で遊ぶ版）: ソロモードの画面。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

function viewSoloTurn() {
  const s = state.solo;
  const hasJoker = s.selectedIndices.some(i => s.hand[i] === JOKER_ID);

  return (
    viewPositionBanner(s.position) +
    '<div class="flaw-grid">' +
      '<div class="flaw-card">' +
        '<div class="flaw-kicker">短所 ' + (s.hiddenFlaw ? '①' : '') + '</div>' +
        '<div class="flaw-text">' + esc(s.visibleFlaw) + '</div>' +
      '</div>' +
      (s.hiddenFlaw ? (
        '<div class="flip-wrap">' +
          '<div class="flip-inner">' +
            '<div class="flip-face flip-front">' +
              '<div style="font-size:11px; font-weight:900; letter-spacing:0.12em;">◆ 短所 ②（裏向き） ◆</div>' +
              '<div style="font-size:12px; margin-top:4px; opacity:0.85;">提出後にめくることができます</div>' +
            '</div>' +
          '</div>' +
        '</div>'
      ) : '') +
    '</div>' +

    '<div class="panel" style="padding:12px 15px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
      '<strong>手札10枚から相殺できる長所を選択</strong>' +
      '<span class="pill">選択中：' + s.selectedIndices.length + '枚</span>' +
    '</div>' +

    '<div class="hand-grid">' +
      s.hand.map((card, i) => {
        const isJoker = card === JOKER_ID;
        const order = s.selectedIndices.indexOf(i);
        const isSel = order >= 0;
        const isBlk = isContradicting(card, [s.visibleFlaw]);
        return (
          '<button type="button" class="card-btn ' + (isJoker ? 'joker ' : '') + (isSel ? 'selected ' : '') + (isBlk ? 'blocked' : '') + '" onclick="toggleSoloCard(' + i + ')">' +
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
          '<label class="setting-label" for="solo-joker-input" style="margin:0;">👑 JOKER：オリジナル長所を入力</label>' +
          '<button type="button" class="btn subtle" onclick="summonJokerIdea(\'solo\')">🎲 切り札アイデアを召喚</button>' +
        '</div>' +
        '<input id="solo-joker-input" type="text" maxlength="40" value="' + esc(s.jokerText) + '" oninput="state.solo.jokerText=this.value" placeholder="例：短所すら愛嬌に見える圧倒的な人柄" />' +
      '</div>'
    ) : '')
  );
}

// --- ソロ：結果＆SNSシェア ---
function viewSoloResult() {
  const s = state.solo;
  const themeTag = getSoloThemeTag();
  const hasPostContra = s.hiddenFlaw && s.hiddenRevealed && s.selectedCards.some(c => !c.isJoker && isContradicting(c.text, [s.hiddenFlaw]));

  return (
    viewPositionBanner(s.position) +
    '<div class="flaw-grid">' +
      '<div class="flaw-card">' +
        '<div class="flaw-kicker">短所 ' + (s.hiddenFlaw ? '①' : '') + '</div>' +
        '<div class="flaw-text">' + esc(s.visibleFlaw) + '</div>' +
      '</div>' +
      (s.hiddenFlaw ? (
        '<div id="solo-flip-wrap" class="flip-wrap">' +
          '<div id="solo-flip-inner" class="flip-inner ' + (s.hiddenRevealed ? 'flipped' : '') + '">' +
            '<div class="flip-face flip-front">' +
              '<div style="font-size:11px; font-weight:900; letter-spacing:0.12em;">◆ 短所 ②（裏向き） ◆</div>' +
              '<button id="solo-reveal-btn" type="button" class="btn crimson" style="margin-top:8px;" onclick="triggerSoloReveal()">🃏 2つ目の短所をめくる</button>' +
            '</div>' +
            '<div class="flip-face flip-back">' +
              '<div class="flaw-kicker">短所 ②（オープン）</div>' +
              '<div class="flaw-text">' + esc(s.hiddenFlaw) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>'
      ) : '') +
    '</div>' +

    '<div class="panel panel-ivory">' +
      '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:10px;">' +
        '<strong>出した長所（' + s.selectedCards.length + '枚）</strong>' +
        '<span class="pill ivory">' + esc(themeTag) + '</span>' +
      '</div>' +
      '<div class="chip-list" style="margin-bottom:12px;">' +
        s.selectedCards.map(c => (
          '<span class="chip ' + (c.isJoker ? 'joker' : '') + '">' + (c.isJoker ? '👑 ' : '') + esc(c.text) + '</span>'
        )).join("") +
      '</div>' +
      '<div id="solo-contra-warn" class="contra-stamp" style="display:' + (hasPostContra ? 'inline-block' : 'none') + '; margin-bottom:12px;">' +
        '⚠️ 矛盾発生！2つ目の短所と矛盾する長所があります' +
      '</div>' +

      '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">' +
        '<label for="solo-comment" style="font-size:12px; font-weight:800; color:var(--emerald);">ひと言コメント（画像と𝕏投稿に反映）</label>' +
        '<span id="solo-comment-cnt" class="muted-dark">' + s.comment.length + ' / 80</span>' +
      '</div>' +
      '<textarea id="solo-comment" rows="2" maxlength="80" inputmode="text" oncompositionstart="isComposing=true" oncompositionend="onSoloCommentCompEnd(this.value)" oninput="onSoloCommentInput(this.value)" onblur="refreshSoloOutputs()" placeholder="例：これなら短所も許せる！">' + esc(s.comment) + '</textarea>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">シェア用リザルト画像（スマホは長押しで保存できます）</div>' +
      '<img id="solo-img" class="share-img" alt="N長1短ゲーム リザルト画像" />' +

      '<div class="btn-grid" style="margin-top:14px;">' +
        '<button type="button" class="btn primary" onclick="openSoloXPost()">𝕏 に投稿する</button>' +
        '<button type="button" class="btn navy" onclick="openSoloXSearch()">同じ条件の投稿を𝕏で検索</button>' +
        '<a id="solo-dl" class="btn" href="#" download="n_cho_1_tan.png">画像を保存（PNG）</a>' +
        '<button type="button" class="btn" onclick="copyText(buildSoloShareText(), \'投稿テキストをコピーしました\')">テキストをコピー</button>' +
      '</div>' +

      '<details style="margin-top:12px;">' +
        '<summary class="muted" style="cursor:pointer;">投稿テキストを確認</summary>' +
        '<pre id="solo-text-preview" style="white-space:pre-wrap; font-family:inherit; font-size:12px; background:rgba(0,0,0,0.35); color:var(--ivory); padding:10px; border-radius:8px; margin-top:6px;"></pre>' +
      '</details>' +
    '</div>' +

    '<div class="btn-grid">' +
      '<button type="button" class="btn primary" onclick="startSoloGame()">別のお題で遊ぶ</button>' +
      '<button type="button" class="btn" onclick="returnToTitle()">タイトルに戻る</button>' +
    '</div>'
  );
}

// --- 対戦：プライバシーカバー ---
