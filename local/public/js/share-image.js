// N長1短ゲーム（1台で遊ぶ版）: ソロの結果画像（canvas・1200×630px）。
// 折り返し wrapLines() と、長所カードの並べ方 cardLayout() は DOM を使わない純粋な関数（online/test/local-share-image.test.js）。
import { soloThemeTag, soloComment, hashtagPart } from "./rules.js";

// text を幅 maxWidth で折り返し、maxLines 行に収める。収まらなければ最後の行の末尾を「…」にする。
// "\n" は改行として扱う。measure(s) は s の描画幅を返す関数。空の文は [] を返す。
export function wrapLines(measure, text, maxWidth, maxLines = 2) {
  const str = String(text == null ? "" : text);
  if (!str) return [];
  const out = [];
  let truncated = false;
  const paragraphs = str.split("\n");
  outer: for (let p = 0; p < paragraphs.length; p++) {
    let cur = "";
    for (const ch of Array.from(paragraphs[p])) {
      const test = cur + ch;
      if (measure(test) > maxWidth && cur) {
        out.push(cur);
        cur = ch;
        if (out.length === maxLines) { truncated = true; break outer; }
      } else {
        cur = test;
      }
    }
    out.push(cur);
    if (out.length === maxLines && p < paragraphs.length - 1) { truncated = true; break; }
  }
  if (truncated) {
    let last = Array.from(out[maxLines - 1]);
    while (last.length && measure(last.join("") + "…") > maxWidth) last.pop();
    out[maxLines - 1] = last.join("") + "…";
  }
  return out;
}

// 出した長所カード count 枚の並べ方（列の数・行の数）。手札は最大10枚なので、どの枚数でも3行までに収める。
export function cardLayout(count) {
  const cols = count <= 2 ? Math.max(1, count) : count <= 6 ? 2 : count <= 9 ? 3 : 4;
  return { cols, rows: Math.ceil(count / cols) };
}

export function soloImageFileName(solo) {
  return "n_cho_1_tan_" + hashtagPart(solo.position.name) + ".png";
}

// クラシック卓上カジノ風＆ポジション連動カラーの結果画像。PNG の data: URL を返す。
export function soloImageDataUrl(solo) {
  const s = solo;
  const themeTag = soloThemeTag(s);
  const comment = soloComment(s);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  const wrap = (text, maxWidth, maxLines) => wrapLines(t => ctx.measureText(t).width, text, maxWidth, maxLines);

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
  const descLines = wrap(s.position.desc, 560, 2);
  const descStartY = descLines.length === 1 ? 112 : 95;
  descLines.forEach((line, idx) => {
    ctx.fillText(line, 1126, descStartY + idx * 24);
  });
  ctx.textAlign = "left";

  // 2. 短所カード（2つ目の短所は、めくるまでは「（裏向き）」）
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
  const f1Lines = wrap((s.hiddenFlaw ? "① " : "") + s.visibleFlaw, 1056, s.hiddenFlaw ? 1 : 2);
  if (s.hiddenFlaw) {
    ctx.fillText(f1Lines[0] || "", 70, flawTop + 64);
    ctx.fillStyle = "#7a1c1d";
    ctx.font = "800 22px sans-serif";
    const f2Lines = wrap("② " + (s.hiddenRevealed ? s.hiddenFlaw : "（裏向き）"), 1056, 1);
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

  const commentH = comment ? 54 : 0;
  const cardsAreaTop = strengthTop + 44;
  const cardsAreaBottom = strengthBottom - (comment ? commentH + 12 : 12);
  const cardsAreaH = Math.max(80, cardsAreaBottom - cardsAreaTop);

  // 出したカードはすべて描く（以前は9枚までで、10枚目が画像から落ちていた）
  const count = s.selectedCards.length;
  const { cols, rows } = cardLayout(count);
  const gapX = 12;
  const gapY = 10;
  const totalW = 1060;
  const cellW = Math.floor((totalW - gapX * (cols - 1)) / cols);
  const cellH = Math.min(68, Math.floor((cardsAreaH - gapY * (rows - 1)) / Math.max(1, rows)));
  const fontSize = cellH >= 54 ? 18 : cellH >= 42 ? 16 : 14;
  const maxCardLines = cellH >= 52 ? 2 : 1;

  ctx.font = "800 " + fontSize + "px sans-serif";
  s.selectedCards.forEach((card, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = 70 + c * (cellW + gapX);
    const y = cardsAreaTop + r * (cellH + gapY);

    ctx.fillStyle = card.isJoker ? "#241538" : "#ecf5f0";
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = card.isJoker ? "#d4af37" : "#a7d4bf";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, cellW, cellH);

    const lines = wrap((card.isJoker ? "👑 " : "") + card.text, cellW - 24, maxCardLines);
    ctx.fillStyle = card.isJoker ? "#f3dc8f" : "#1f5c44";
    const lineH = fontSize + 5;
    const startY = y + (cellH - lines.length * lineH) / 2 + fontSize - 2;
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
    // 3行以上のコメントも「…」を付けて2行に収める
    const cLines = wrap("「" + comment + "」", 1028, 2);
    const cStartY = cLines.length === 1 ? cTop + 33 : cTop + 23;
    cLines.forEach((ln, idx) => {
      ctx.fillText(ln, 86, cStartY + idx * 22);
    });
  }

  // 4. フッター（ハッシュタグのみ。番組のハッシュタグは許諾が出るまで付けない）
  ctx.fillStyle = "#f3dc8f";
  ctx.font = "800 19px sans-serif";
  const tagStr = "#N長1短ゲーム  " + themeTag;
  const tagLines = wrap(tagStr, 1104, 1);
  ctx.fillText(tagLines[0] || tagStr, 48, 580);

  return canvas.toDataURL("image/png");
}
