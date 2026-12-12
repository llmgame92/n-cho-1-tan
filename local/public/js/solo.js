// N長1短ゲーム（1台で遊ぶ版）: ソロモードの進行と、結果の画像（canvas）・X への投稿文づくり。
// ふつうの <script>（ES modules ではない）として index.html から順に読み込む。
// 関数と変数はページ全体で共有される（元は1つの <script> だったものを役割ごとに分けただけ）。

// =========================================================================
// 7. ソロモード進行（毎回ランダム出題＆SNSシェア）
// =========================================================================
function startSoloGame() {
  const shortage = deckShortage("solo");
  if (shortage) { showToast(shortage); return; }
  SFX.submit();
  const pos = shuffle(POSITIONS)[0];
  const flawPool = shuffle(activeFlaws());
  const drawCount = state.setup.soloJoker ? 9 : 10;
  const hand = shuffle(activeStrengths()).slice(0, drawCount);
  if (state.setup.soloJoker) hand.push(JOKER_ID);

  state.solo = {
    position: pos,
    visibleFlaw: flawPool[0],
    hiddenFlaw: state.setup.rule === "blackjack" ? flawPool[1] : null,
    hiddenRevealed: false,
    revealing: false,
    hand,
    selectedIndices: [],
    jokerText: "",
    selectedCards: [],
    comment: ""
  };
  state.phase = "solo_turn";
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function toggleSoloCard(idx) {
  const s = state.solo;
  const card = s.hand[idx];
  if (isContradicting(card, [s.visibleFlaw])) {
    SFX.buzzer();
    showToast("短所と矛盾するため選べません");
    return;
  }
  const pos = s.selectedIndices.indexOf(idx);
  if (pos >= 0) {
    s.selectedIndices.splice(pos, 1);
    SFX.deselect();
  } else {
    s.selectedIndices.push(idx);
    if (card === JOKER_ID) {
      SFX.joker();
      FX.sparkleJoker();
    } else {
      SFX.select();
    }
  }
  render();
}

function summonJokerIdea(target) {
  const idea = JOKER_IDEAS[Math.floor(Math.random() * JOKER_IDEAS.length)];
  SFX.joker();
  FX.sparkleJoker();
  if (target === "solo") {
    state.solo.jokerText = idea;
    const el = document.getElementById("solo-joker-input");
    if (el) el.value = idea;
  } else {
    state.players[state.turnIndex].jokerText = idea;
    const el = document.getElementById("multi-joker-input");
    if (el) el.value = idea;
  }
}

function submitSoloTurn() {
  const s = state.solo;
  if (s.selectedIndices.length === 0) {
    SFX.buzzer();
    showToast("長所カードを1枚以上選んでください");
    return;
  }
  const hasJoker = s.selectedIndices.some(i => s.hand[i] === JOKER_ID);
  if (hasJoker && !s.jokerText.trim()) {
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

  s.selectedCards = s.selectedIndices.map(i => ({
    text: s.hand[i] === JOKER_ID ? s.jokerText.trim() : s.hand[i],
    isJoker: s.hand[i] === JOKER_ID
  }));
  state.phase = "solo_result";
  render();
  refreshSoloOutputs();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function triggerSoloReveal() {
  const s = state.solo;
  if (!s.hiddenFlaw || s.hiddenRevealed || s.revealing) return;
  s.revealing = true;
  const wrap = document.getElementById("solo-flip-wrap");
  const btn = document.getElementById("solo-reveal-btn");
  if (btn) btn.disabled = true;
  if (wrap) wrap.classList.add("suspense");
  SFX.suspenseRoll();

  setTimeout(() => {
    s.revealing = false;
    s.hiddenRevealed = true;
    if (wrap) wrap.classList.remove("suspense");
    const inner = document.getElementById("solo-flip-inner");
    if (inner) inner.classList.add("flipped");
    SFX.revealImpact();
    FX.flash("crimson");
    FX.shockwave();
    FX.shakeScreen();

    const warn = document.getElementById("solo-contra-warn");
    if (warn) {
      const hasContra = s.selectedCards.some(c => !c.isJoker && isContradicting(c.text, [s.hiddenFlaw]));
      warn.style.display = hasContra ? "inline-block" : "none";
    }
    refreshSoloOutputs();
  }, 750);
}

function getSoloThemeTag() {
  const s = state.solo;
  return "#N長1短_" + sanitizeHashtagPart(s.position.name) + "_" + sanitizeHashtagPart(s.visibleFlaw);
}

function buildSoloShareText() {
  const s = state.solo;
  const themeTag = getSoloThemeTag();
  const lines = [
    "【N長1短ゲーム】",
    "ポジション：" + s.position.name,
    "短所：" + s.visibleFlaw
  ];
  if (s.hiddenFlaw && s.hiddenRevealed) {
    lines.push("短所②：" + s.hiddenFlaw);
  }
  lines.push("出した長所（" + s.selectedCards.length + "枚）：");
  s.selectedCards.forEach(c => {
    lines.push("・" + (c.isJoker ? "[JOKER] " : "") + c.text);
  });
  if (s.comment.trim()) {
    lines.push("「" + s.comment.trim() + "」");
  }
  lines.push("#N長1短ゲーム " + themeTag);
  return lines.join("\n");
}

// 日本語1文字単位で描画幅を計測し、指定行数内に収める折り返し関数
function wrapJapaneseText(ctx, text, maxWidth, maxLines) {
  const limit = maxLines || 2;
  const chars = Array.from(String(text || ""));
  const lines = [];
  let current = "";

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === "\n") {
      lines.push(current);
      current = "";
      if (lines.length >= limit) break;
      continue;
    }
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= limit) {
        let last = lines[limit - 1];
        while (last.length > 0 && ctx.measureText(last + "…").width > maxWidth) {
          last = last.slice(0, -1);
        }
        lines[limit - 1] = last + "…";
        return lines;
      }
    } else {
      current = test;
    }
  }
  if (current && lines.length < limit) {
    lines.push(current);
  }
  return lines;
}

// クラシック卓上カジノ風＆ポジション連動カラーのCanvasリザルト画像（1200×630px）
function generateSoloCardDataUrl() {
  const s = state.solo;
  const themeTag = getSoloThemeTag();
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");

  // フェルトグリーン背景
  const bgGrad = ctx.createRadialGradient(600, 180, 60, 600, 315, 760);
  bgGrad.addColorStop(0, "#163d2d");
  bgGrad.addColorStop(0.6, "#103224");
  bgGrad.addColorStop(1, "#0a2017");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1200, 630);

  // 真鍮二重枠
  ctx.strokeStyle = "#d4af37";
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, 1160, 590);
  ctx.strokeStyle = "rgba(243, 220, 143, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 28, 1144, 574);

  // 1. ポジション連動カラー・特大ヘッダー帯
  const posGrad = ctx.createLinearGradient(48, 42, 1152, 136);
  posGrad.addColorStop(0, s.position.grad[0]);
  posGrad.addColorStop(1, s.position.grad[1]);
  ctx.fillStyle = posGrad;
  ctx.fillRect(48, 42, 1104, 94);
  ctx.strokeStyle = "#d4af37";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(48, 42, 1104, 94);

  ctx.fillStyle = "#f3dc8f";
  ctx.font = "800 16px sans-serif";
  ctx.fillText("N長1短ゲーム　◆　POSITION", 72, 70);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 38px sans-serif";
  ctx.fillText(s.position.icon + " " + s.position.name, 72, 118);

  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = "700 17px sans-serif";
  ctx.textAlign = "right";
  const descLines = wrapJapaneseText(ctx, s.position.desc, 560, 2);
  const descStartY = descLines.length === 1 ? 112 : 95;
  descLines.forEach((line, idx) => {
    ctx.fillText(line, 1126, descStartY + idx * 24);
  });
  ctx.textAlign = "left";

  // 2. 短所カード
  const flawTop = 150;
  const flawH = s.hiddenFlaw ? 114 : 88;
  ctx.fillStyle = "#faf6ec";
  ctx.fillRect(48, flawTop, 1104, flawH);
  ctx.fillStyle = "#9e2a2b";
  ctx.fillRect(48, flawTop, 1104, 7);
  ctx.strokeStyle = "#9e2a2b";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(48, flawTop, 1104, flawH);

  ctx.fillStyle = "#9e2a2b";
  ctx.font = "900 15px sans-serif";
  ctx.fillText(s.hiddenFlaw ? "短所① / 短所②（N長2短）" : "短所", 70, flawTop + 30);

  ctx.fillStyle = "#1b1916";
  ctx.font = s.hiddenFlaw ? "900 23px sans-serif" : "900 26px sans-serif";
  const f1Prefix = s.hiddenFlaw ? "① " : "";
  const f1Lines = wrapJapaneseText(ctx, f1Prefix + s.visibleFlaw, 1056, s.hiddenFlaw ? 1 : 2);
  if (s.hiddenFlaw) {
    ctx.fillText(f1Lines[0] || "", 70, flawTop + 64);
    const f2Raw = s.hiddenRevealed ? s.hiddenFlaw : "（裏向き）";
    ctx.fillStyle = "#7a1c1d";
    ctx.font = "800 22px sans-serif";
    const f2Lines = wrapJapaneseText(ctx, "② " + f2Raw, 1056, 1);
    ctx.fillText(f2Lines[0] || "", 70, flawTop + 98);
  } else {
    const f1Y = f1Lines.length === 1 ? flawTop + 66 : flawTop + 56;
    f1Lines.forEach((line, idx) => {
      ctx.fillText(line, 70, f1Y + idx * 28);
    });
  }

  // 3. 長所エリア＆ひと言コメント
  const strengthTop = flawTop + flawH + 14;
  const strengthBottom = 544;
  const strengthH = strengthBottom - strengthTop;
  ctx.fillStyle = "#faf6ec";
  ctx.fillRect(48, strengthTop, 1104, strengthH);
  ctx.strokeStyle = "#d4af37";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(48, strengthTop, 1104, strengthH);

  ctx.fillStyle = "#1f5c44";
  ctx.font = "900 18px sans-serif";
  ctx.fillText("出した長所（" + s.selectedCards.length + "枚）", 70, strengthTop + 30);

  const comment = s.comment.trim();
  const commentH = comment ? 54 : 0;
  const cardsAreaTop = strengthTop + 44;
  const cardsAreaBottom = strengthBottom - (comment ? commentH + 12 : 12);
  const cardsAreaH = Math.max(80, cardsAreaBottom - cardsAreaTop);

  const count = s.selectedCards.length;
  const cols = count <= 2 ? Math.max(1, count) : count <= 6 ? 2 : 3;
  const rows = Math.ceil(Math.min(count, 9) / cols);
  const gapX = 12;
  const gapY = 10;
  const totalW = 1060;
  const cellW = Math.floor((totalW - gapX * (cols - 1)) / cols);
  const cellH = Math.min(68, Math.floor((cardsAreaH - gapY * (rows - 1)) / Math.max(1, rows)));
  const fontSize = cellH >= 54 ? 18 : cellH >= 42 ? 16 : 14;
  const maxCardLines = cellH >= 52 ? 2 : 1;

  ctx.font = "800 " + fontSize + "px sans-serif";
  s.selectedCards.slice(0, 9).forEach((card, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = 70 + c * (cellW + gapX);
    const y = cardsAreaTop + r * (cellH + gapY);

    ctx.fillStyle = card.isJoker ? "#241538" : "#ecf5f0";
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = card.isJoker ? "#d4af37" : "#a7d4bf";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, cellW, cellH);

    const label = (card.isJoker ? "👑 " : "") + card.text;
    const lines = wrapJapaneseText(ctx, label, cellW - 24, maxCardLines);
    ctx.fillStyle = card.isJoker ? "#f3dc8f" : "#1f5c44";
    const lineH = fontSize + 5;
    const textBlockH = lines.length * lineH;
    const startY = y + (cellH - textBlockH) / 2 + fontSize - 2;
    lines.forEach((ln, li) => {
      ctx.fillText(ln, x + 12, startY + li * lineH);
    });
  });

  if (comment) {
    const cTop = strengthBottom - commentH - 8;
    ctx.fillStyle = "#efe7d6";
    ctx.fillRect(70, cTop, 1060, commentH);
    ctx.strokeStyle = "#d6c7a8";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(70, cTop, 1060, commentH);

    ctx.fillStyle = "#1b1916";
    ctx.font = "700 17px sans-serif";
    const cLines = wrapJapaneseText(ctx, "「" + comment + "」", 1028, 2);
    const cStartY = cLines.length === 1 ? cTop + 33 : cTop + 23;
    cLines.forEach((ln, idx) => {
      ctx.fillText(ln, 86, cStartY + idx * 22);
    });
  }

  // 4. フッター（ハッシュタグのみ。番組のハッシュタグは許諾が出るまで付けない）
  ctx.fillStyle = "#f3dc8f";
  ctx.font = "800 19px sans-serif";
  const tagStr = "#N長1短ゲーム  " + themeTag;
  const tagLines = wrapJapaneseText(ctx, tagStr, 1104, 1);
  ctx.fillText(tagLines[0] || tagStr, 48, 580);

  return canvas.toDataURL("image/png");
}

function refreshSoloOutputs() {
  const img = document.getElementById("solo-img");
  const dl = document.getElementById("solo-dl");
  const pre = document.getElementById("solo-text-preview");
  const url = generateSoloCardDataUrl();
  if (img) img.src = url;
  if (dl) {
    dl.href = url;
    dl.download = "n_cho_1_tan_" + sanitizeHashtagPart(state.solo.position.name) + ".png";
  }
  if (pre) pre.textContent = buildSoloShareText();
}

function onSoloCommentInput(val) {
  state.solo.comment = val;
  const cnt = document.getElementById("solo-comment-cnt");
  if (cnt) cnt.textContent = val.length + " / 80";
  if (!isComposing) {
    clearTimeout(commentTimer);
    commentTimer = setTimeout(refreshSoloOutputs, 350);
  }
}

function onSoloCommentCompEnd(val) {
  isComposing = false;
  state.solo.comment = val;
  clearTimeout(commentTimer);
  commentTimer = setTimeout(refreshSoloOutputs, 200);
}

function openSoloXPost() {
  SFX.select();
  window.open("https://twitter.com/intent/tweet?text=" + encodeURIComponent(buildSoloShareText()), "_blank", "noopener,noreferrer");
}

function openSoloXSearch() {
  SFX.select();
  window.open("https://twitter.com/search?q=" + encodeURIComponent(getSoloThemeTag()) + "&f=top", "_blank", "noopener,noreferrer");
}
