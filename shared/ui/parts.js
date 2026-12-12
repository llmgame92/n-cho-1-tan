// 対戦版（online）と1台版（local）で共通の画面部品。同じ役割の部品は、ここで同じ HTML を作る（見た目は ui.css）。
// 正本はリポジトリの shared/ui/。写し（local/public/js/ui/・online/site/public/js/ui/）は scripts/sync-shared.mjs が作るので、写しは直さない。
//
// 決まり
//   ・HTML の文字列を返すだけ（DOM には触らない）。人が入れた文・カードの文は esc() を、数は num() を通してから入れる
//   ・押したときの処理は各版の JS が data-action で受ける。版によって違う data-action・属性は、呼ぶ側が attrs（安全な文字列）で渡す
//   ・名前に「Html」が付く引数は、呼ぶ側で esc() 済みの HTML を渡す

export function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
export const num = v => String(Number(v) || 0);

// 演出の長さ（ミリ秒）。対戦版はサーバー（online/core/src/limits.js）の値を state で受け取って使い、無いときだけこの値。
// 1台版は時間制限が無いので、この値をそのまま使う
export const CUTIN_MS = Object.freeze({
  theme: 5000,      // テーマのカットイン
  round: 5000,      // 回戦（短所の紹介）のカットイン
  reveal: 5000,     // N長2短：伏せた短所②をめくる演出の全体
  revealDrum: 2000, // そのうち、裏向きのままドラムロールを鳴らす時間（残りは表を見せる）
  still: 1000       // 「動きを減らす」設定のときに1枚を見せる時間（めくる演出は裏・表を1枚ずつ）
});
export const TAP_GUARD_MS = 400;   // カットインが出た直後のタップは受け止めるだけ（前の画面の連打で閉じない）

// ---------------------------------------------------------------------------
// 上の帯（退出／タイトル・題字・遊び方・音）
// ---------------------------------------------------------------------------
// o.back：{ action, label }（タイトル画面では null）／o.brandHtml：題字（esc 済み）／o.brandTag：題字の要素（h1 か span）
// o.sound：音が ON か／o.guideAttrs：遊び方のボタンに足す属性
export function topbarInner(o) {
  const tag = o.brandTag === "h1" ? "h1" : "span";
  return (
    '<div class="topbar-left">' +
      (o.back ? '<button type="button" class="btn subtle tb-btn" data-action="' + esc(o.back.action) + '">← ' + esc(o.back.label) + "</button>" : "") +
      "<" + tag + ' class="brand-mini">' + o.brandHtml + "</" + tag + ">" +
    "</div>" +
    '<div class="topbar-right">' +
      '<button type="button" class="btn subtle tb-btn" data-action="open-guide"' + (o.guideAttrs || "") + ">🔰 遊び方</button>" +
      '<button type="button" class="sound-btn tb-btn' + (o.sound ? "" : " off") + '" data-action="toggle-sound" aria-pressed="' + (o.sound ? "true" : "false") + '">' +
        (o.sound ? "🔊 音 ON" : "🔇 音 OFF") +
      "</button>" +
    "</div>"
  );
}

// ---------------------------------------------------------------------------
// 上の固定の段：回戦の帯・テーマの行・短所のカード
// ---------------------------------------------------------------------------
// 回戦の帯。o.titleHtml・o.subHtml：大きな文字と横の小さな文字（例：第1回戦／全3回戦）。o.phaseHtml：今の段（esc 済み）
// o.dots：{ max, round, final }（3つの目盛り。ソロは null）／o.timerHtml：残り秒数（対戦版だけ）
export function roundStrip(o) {
  let dots = "";
  if (o.dots) {
    const { max, round, final } = o.dots;
    let marks = "";
    for (let i = 1; i <= max; i++) marks += "<i" + (i < round || final ? ' class="done"' : i === round ? ' class="on"' : "") + "></i>";
    dots = '<div class="round-dots" role="img" aria-label="全' + num(max) + "回戦のうち" + (final ? "すべて終了" : "第" + num(round) + "回戦") + '">' + marks + "</div>";
  }
  return (
    '<div class="round-strip">' +
      '<div class="round-main">' +
        '<p class="round-now">' + o.titleHtml + (o.subHtml ? "<small>" + o.subHtml + "</small>" : "") + "</p>" +
        (o.phaseHtml ? '<p class="phase-name">' + o.phaseHtml + "</p>" : "") +
      "</div>" +
      (dots || o.timerHtml ? '<div class="round-side">' + dots + (o.timerHtml || "") + "</div>" : "") +
    "</div>"
  );
}

// テーマの行（回戦の帯と短所のカードの間に、独立した1行で置く。折り返さない・省略しない）
export function themeRow(pos) {
  if (!pos) return "";
  return '<p class="theme-row"><span class="theme-row-icon" aria-hidden="true">' + esc(pos.icon) + "</span> テーマ：<strong>" + esc(pos.name) + "</strong></p>";
}

function byTag(by) { return by ? '<span class="by-tag">✍️ ' + esc(by) + " 作</span>" : ""; }

// 短所のカード（短所だけ）。N長2短は2枚を横に並べる（同じ高さ）。
// f.visible・f.visibleBy：表の短所／f.two：N長2短か／f.open：2枚目を表にしたか／f.hidden・f.hiddenBy：2枚目（表にしたときだけ渡す）
// f.note：2枚目が裏のときの説明（既定「全員の提出後にオープン」）
// 2枚目の文は、表にするまで HTML に入れない（読み上げ・選択から見えないように）
export function flawCards(f) {
  const two = !!f.two;
  return (
    '<div class="flaw-row' + (two ? " two" : "") + '">' +
      '<div class="flaw-mini">' +
        '<span class="flaw-kicker">短所' + (two ? " ①" : "") + "</span>" +
        '<span class="flaw-text">' + esc(f.visible) + "</span>" + byTag(f.visibleBy) +
      "</div>" +
      (two
        ? (f.open
            ? '<div class="flaw-mini flaw-mini--open">' +
                '<span class="flaw-kicker">短所 ②（オープン）</span>' +
                '<span class="flaw-text">' + esc(f.hidden) + "</span>" + byTag(f.hiddenBy) +
              "</div>"
            : '<div class="flaw-mini flaw-mini--back">' +
                '<span class="flaw-back-title">◆ 短所 ②（裏向き） ◆</span>' +
                '<span class="flaw-back-note">' + esc(f.note || "全員の提出後にオープン") + "</span>" +
              "</div>")
        : "") +
    "</div>"
  );
}

// ---------------------------------------------------------------------------
// 真ん中の段の部品
// ---------------------------------------------------------------------------
// 初回だけのヒント。closeAttrs：× のボタンに足す属性（data-action など）
export function coach(html, closeAttrs) {
  return (
    '<div class="coach" role="note" aria-label="はじめての人へのヒント">' +
      '<button type="button" class="x" aria-label="ヒントを閉じる"' + (closeAttrs || "") + ">×</button>" +
      "<strong>やること：</strong>" + html +
    "</div>"
  );
}
// ヒントの文（両方の版で同じ）。theme はテーマの名前
export function hintSelectHtml(theme) {
  return "「" + esc(theme) + "として」許せる長所をタップ →「決定」。<strong>少ない枚数ほど強い</strong>（10枚を3回戦で使う）。";
}
// tieHtml：同票のときの決まり（対戦版「枚数が少ない人の勝ち」・1台版は決選投票もある）
export function hintVoteHtml(tieHtml) {
  return "一番「許せる」と思った人に1票。<strong>自分にも入れられます。</strong>同票なら" + tieHtml + "。";
}

// 参加者のチップ（名前・状態・点数）。p：{ name, flagHtml, score, active, noteHtml }
export function scoreStrip(players) {
  return (
    '<ul class="score-strip" aria-label="参加者と得点">' +
      players.map(p => (
        '<li class="score-chip' + (p.active ? " active" : "") + '"' + (p.active ? ' aria-current="true"' : "") + ">" +
          '<strong class="score-name">' + esc(p.name) + "</strong>" +
          '<span class="score-flag">' + (p.flagHtml || "") + (p.noteHtml || "") + "</span>" +
          '<strong class="score-pt">' + num(p.score) + "pt</strong>" +
        "</li>"
      )).join("") +
    "</ul>"
  );
}
// 状態の札（チップの中）。kind：done（✓）・thinking（考え中）・voted（投票済）・voting（投票中）・wait（待ち）
export function flag(kind) {
  if (kind === "done") return '<span class="ok-mark">✓</span>';
  if (kind === "voted") return '<span class="ok-mark">投票済</span>';
  if (kind === "thinking") return '<span class="flag-now">考え中</span>';
  if (kind === "voting") return '<span class="flag-now">投票中</span>';
  if (kind === "wait") return '<span class="flag-wait">待ち</span>';
  return "";
}

// 手札の見出し（「あなたの手札」と上限の文）。titleHtml：見出しの中身（esc 済み）／headAttrs：見出しに足す属性
export function handHead(titleHtml, capText, headAttrs) {
  return (
    '<div class="hand-head">' +
      '<h2 class="hand-title"' + (headAttrs || "") + ">" + titleHtml + "</h2>" +
      (capText ? '<span class="cap-note">' + esc(capText) + "</span>" : "") +
    "</div>"
  );
}

// 手札のカード。c：{ text, joker, by, sel, order, blocked, capped }／attrs：押したときの data-action など
export function handCard(c, attrs) {
  return (
    '<button type="button" class="card-btn' + (c.joker ? " joker" : "") + (c.sel ? " selected" : "") + (c.blocked ? " blocked" : "") + (c.capped ? " capped" : "") + '"' +
      ' aria-pressed="' + (c.sel ? "true" : "false") + '"' + (c.blocked || c.capped ? ' aria-disabled="true"' : "") + (attrs || "") + ">" +
      '<span class="card-top"><span>' + (c.joker ? "👑 JOKER" : "長所") + "</span>" +
        (c.sel ? '<span class="order-badge"><span class="sr-only">選んだ順：</span>' + num(c.order) + "</span>" : "") +
      "</span>" +
      '<span class="card-text">' + (c.joker ? "自由入力の切り札" : esc(c.text)) + "</span>" +
      byTag(c.by) +
      (c.blocked ? '<span class="contra-stamp">矛盾NG</span>' : "") +
    "</button>"
  );
}
export function handGrid(cardsHtml) { return '<div class="hand-grid">' + cardsHtml + "</div>"; }

// 出せるカードが無い回（パス）の知らせ
export function passNote() {
  return '<p class="pass-note" role="note">この回は出せるカードがありません（すべて短所と矛盾）。下の「パス」で進んでください。</p>';
}

// JOKER の文を入れる欄。o：{ id, value, max, inputAttrs }
export function jokerPanel(o) {
  return (
    '<div class="panel joker-panel">' +
      '<div class="joker-head">' +
        '<label class="setting-label joker-label" for="' + esc(o.id) + '">👑 JOKER：オリジナル長所を入力（' + num(o.max) + "文字まで）</label>" +
        '<button type="button" class="btn subtle" data-action="summon-joker">🎲 切り札アイデアを召喚</button>' +
      "</div>" +
      '<input id="' + esc(o.id) + '" type="text" maxlength="' + num(o.max) + '" autocomplete="off" value="' + esc(o.value) + '" placeholder="例：短所すら愛嬌に見える圧倒的な人柄"' + (o.inputAttrs || "") + " />" +
    "</div>"
  );
}

// 出したカードのチップ。cards：[{ text, joker, by }]
export function chips(cards, cls) {
  const c = cls || "chip";
  return cards.map(x => '<span class="' + c + (x.joker ? " joker" : "") + (x.glow ? " joker-reveal" : "") + '">' + (x.joker ? "👑 " : "") + esc(x.text) +
    (x.by ? ' <small class="by-inline">✍️' + esc(x.by) + "</small>" : "") + "</span>").join("");
}
export function chipList(cards, emptyText) {
  return '<div class="chip-list">' + (cards.length ? chips(cards) : '<span class="muted-dark">' + esc(emptyText || "カードなし") + "</span>") + "</div>";
}

// ---------------------------------------------------------------------------
// 投票
// ---------------------------------------------------------------------------
export function voteQuestion(theme, headAttrs) {
  return '<h2 class="vote-question"' + (headAttrs || "") + ">どれが一番「" + esc(theme) + "として」許せる？</h2>";
}
export function voteSub(voterName) {
  return '<p class="vote-sub"><strong>' + esc(voterName) + "</strong>の1票：回答をタップして選び、下のボタンで投票します。</p>";
}
// 回答のカード。q：{ name, self, cards, passed, timedOutHtml, contra }
// o.mode："pick"（選べる。attrs に data-action など）・"static"（選べない）／o.sel：選んでいる・自分の1票
// o.sideHtml：カードの下に足す札（「あなたの1票」など）
export function votePick(q, o) {
  const pick = o.mode === "pick";
  const head =
    '<span class="vp-head">' +
      "<span>" + (pick ? '<span class="radio" aria-hidden="true"></span>' : "") + esc(q.name) + (q.self ? '<span class="vp-self">（自分）</span>' : "") + "</span>" +
      '<span class="pill">' + (q.passed ? "パス" : num(q.cards.length) + "枚") + "</span>" +
    "</span>" +
    '<span class="vp-chips">' + (q.passed ? '<span class="muted-dark">パス（出せるカードなし）</span>' : q.cards.length ? chips(q.cards, "chipg") : '<span class="muted-dark">カードなし</span>') + "</span>" +
    (q.timedOutHtml || "") +
    (q.contra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : "") +
    (q.passed ? '<span class="muted-dark pass-out">投票の候補から外れます</span>' : "") +
    (o.sideHtml || "");
  if (pick) {
    return '<button type="button" role="radio" class="vote-pick' + (o.sel ? " sel" : "") + '" aria-checked="' + (o.sel ? "true" : "false") + '"' + (o.attrs || "") + ">" + head + "</button>";
  }
  return '<div class="vote-pick' + (o.sel ? " sel" : "") + (q.passed ? " passed" : "") + '">' + head + "</div>";
}
// 回答の一覧。pickable：選べるカードがある（radiogroup）か
export function voteList(cardsHtml, pickable) {
  return '<div class="vote-list-picks" role="' + (pickable ? "radiogroup" : "group") + '" aria-label="回答">' + cardsHtml + "</div>";
}
export function myVotePill() { return '<span class="pill gold-mini my-vote-pill">あなたの1票</span>'; }
// 下の固定の段の投票ボタン。target：選んだ人の名前（未選択なら null）／attrs：押したときの data-action など
export function voteButton(target, attrs) {
  return target == null
    ? '<button type="button" class="btn primary bar-main" disabled>投票する回答をタップして選んでください</button>'
    : '<button type="button" class="btn primary bar-main"' + (attrs || "") + ">" + esc(target) + " に投票する</button>";
}

// ---------------------------------------------------------------------------
// 長所を選ぶ：下の固定の段
// ---------------------------------------------------------------------------
// o：{ count, max, pass, attrs }（attrs：決定ボタンに足す data-action など）
export function selectBar(o) {
  if (o.pass) {
    return '<span class="pill sel-pill">出せるカードなし</span>' +
      '<button type="button" class="btn primary bar-main"' + (o.attrs || "") + ">パス（出せるカードなし）</button>";
  }
  return '<span class="pill sel-pill">選択中：' + num(o.count) + (o.max == null ? "枚" : " / 最大" + num(o.max) + "枚") + "<small>少ないほど強い</small></span>" +
    '<button type="button" class="btn primary bar-main"' + (o.attrs || "") + ">この" + num(o.count) + "枚で" + (o.verb || "決定する") + "</button>";
}
// 提出した後などの押せない表示
export function barStatus(text) { return '<p class="bar-status">' + esc(text) + "</p>"; }

// ---------------------------------------------------------------------------
// 開票・最終結果
// ---------------------------------------------------------------------------
export function summaryBanner(text) { return '<div class="brass-banner" role="status">' + esc(text) + "</div>"; }
// r：{ name, count（出した枚数）, votes, win, pct, cards }
export function tallyRow(r) {
  return (
    '<div class="tally-row' + (r.win ? " win" : "") + '">' +
      '<div class="tally-head">' +
        "<span>" + (r.win ? "👑 " : "") + "<strong>" + esc(r.name) + '</strong> <span class="muted">（' + num(r.count) + "枚）</span></span>" +
        '<strong class="gold-text">' + num(r.votes) + "票</strong>" +
      "</div>" +
      '<div class="bar-track" aria-hidden="true"><div class="bar-fill" data-pct="' + num(r.pct) + '"></div></div>' +
      (r.cards && r.cards.length ? '<div class="chip-list tally-chips">' + chips(r.cards) + "</div>" : "") +
    "</div>"
  );
}
// 投票の内訳。list：[{ from, to（null は棄権） }]
export function tallyBreakdown(list) {
  return (
    '<div class="tally-breakdown">' +
      '<div class="setting-label">投票内訳</div>' +
      '<ul class="vote-list">' +
        list.map(x => '<li class="vote-item">' + esc(x.from) + " → " + (x.to == null ? '<span class="muted">棄権（時間切れ）</span>' : '<strong class="gold-text">' + esc(x.to) + "</strong>") + "</li>").join("") +
      "</ul>" +
    "</div>"
  );
}
export function tallyPanel(titleText, bodyHtml, headAttrs) {
  return '<div class="panel"><h2 class="tally-title"' + (headAttrs || "") + ">" + esc(titleText) + "</h2>" + bodyHtml + "</div>";
}

export function finalBanner(winnersText, headAttrs) {
  return '<h2 class="brass-banner brass-final"' + (headAttrs || "") + ">👑 総合優勝：" + esc(winnersText) + " 👑</h2>";
}
// list：[{ rank, name, you, score, top }]
export function rankGrid(list) {
  return (
    '<div class="panel"><ol class="rank-grid" aria-label="順位">' +
      list.map(x => (
        '<li class="pres-card rank-card' + (x.top ? " winner-glow" : "") + '">' +
          '<div class="muted-dark rank-pos">' + (x.top ? "👑 " : "") + num(x.rank) + "位</div>" +
          '<div class="rank-name">' + esc(x.name) + (x.you ? "（あなた）" : "") + "</div>" +
          '<div class="rank-score">' + num(x.score) + "pt</div>" +
        "</li>"
      )).join("") +
    "</ol></div>"
  );
}
// list：[{ name, cards: [{ text, joker }] }]
export function leftoverPanel(list) {
  return (
    '<div class="panel">' +
      '<h2 class="leftover-title">◆ 余った手札で誕生した謎の人物像</h2>' +
      '<p class="muted leftover-note">3回戦で使われずに残った長所を合体させた人物</p>' +
      '<div class="pres-grid leftover-grid">' +
        list.map(p => (
          '<div class="pres-card leftover-card">' +
            '<div class="leftover-name">' + esc(p.name) + " の余り手札（" + num(p.cards.length) + "枚）</div>" +
            (p.cards.length === 0
              ? '<div class="muted-dark">すべて使い切りました！</div>'
              : '<div class="chip-list">' + p.cards.map(c => '<span class="chip' + (c.joker ? " joker" : "") + '">' + (c.joker ? "👑 未使用JOKER" : esc(c.text)) + "</span>").join("") + "</div>") +
          "</div>"
        )).join("") +
      "</div>" +
    "</div>"
  );
}
export function shareLink(text) {
  return '<a class="btn bar-share" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text=' + esc(encodeURIComponent(text)) + '">𝕏 で結果を共有</a>';
}

// ---------------------------------------------------------------------------
// カットイン（テーマ・回戦）と、N長2短の短所②をめくる演出。#cutin の中身
// ---------------------------------------------------------------------------
export function cutinFrame(bodyHtml) {
  return '<div class="cutin-body">' + bodyHtml + '</div><p class="cutin-skip">タップで先へ</p>';
}
// roundsText：「全3回戦」「ソロ・1回きり」
export function themeCutinHtml(pos, roundsText) {
  return cutinFrame(
    '<div class="cutin-band">' +
      '<div class="cutin-kicker">今回のテーマ</div>' +
      '<div class="cutin-name"><span class="cutin-icon" aria-hidden="true">' + esc(pos.icon) + "</span> " + esc(pos.name) + "</div>" +
    "</div>" +
    '<p class="cutin-q">この人を<em>「' + esc(pos.name) + "」</em>として<br>許せるかで選ぼう</p>" +
    '<p class="cutin-sub">' + esc(pos.desc) + "</p>" +
    '<p class="cutin-rounds">' + esc(roundsText) + "</p>"
  );
}
// o：{ round, max, flaw, two, pos }
export function roundCutinHtml(o) {
  let marks = [];
  for (let i = 1; i <= o.max; i++) marks.push(i <= o.round ? "●" : "○");
  return cutinFrame(
    '<div class="round-title">第' + num(o.round) + "回戦" +
      '<div class="round-title-sub">全' + num(o.max) + "回戦　" + marks.join(" ") + "</div>" +
    "</div>" +
    '<div class="cutin-flaws' + (o.two ? " two" : "") + '">' +
      '<div class="cutin-flaw"><span class="flaw-kicker">短所' + (o.two ? " ①" : "") + '</span><span class="flaw-text">' + esc(o.flaw) + "</span></div>" +
      (o.two ? '<div class="cutin-flaw cutin-flaw--back"><span class="flaw-kicker">短所 ②</span><span class="flaw-text">裏向き（全員の提出後にオープン）</span></div>' : "") +
    "</div>" +
    '<p class="cutin-q cutin-q--small">テーマ <em>' + esc(o.pos.icon) + " " + esc(o.pos.name) + "</em> ／ 1枚以上、少ないほど強い</p>"
  );
}
// 短所②をめくる演出。open：表にした後か（表の文は表にした後だけ入れる）
export function revealCutinHtml(o) {
  return cutinFrame(
    '<p class="reveal-kicker">伏せられた短所②をオープン…</p>' +
    '<div class="reveal-card' + (o.open ? " open" : "") + '">' +
      '<div class="reveal-inner">' +
        '<div class="reveal-face reveal-back"><span class="reveal-back-title">◆ 短所 ② ◆</span><span class="reveal-back-q">？</span></div>' +
        '<div class="reveal-face reveal-front">' +
          (o.open ? '<span class="flaw-kicker">短所 ②（オープン）</span><span class="flaw-text">' + esc(o.hidden) + "</span>" + byTag(o.hiddenBy) : "") +
        "</div>" +
      "</div>" +
    "</div>"
  );
}

// ---------------------------------------------------------------------------
// 遊び方ガイド（<dialog id="guide-modal"> の中身。枠は index.html、見出し・下のボタンは固定で、#guide-body だけスクロール）
// ---------------------------------------------------------------------------
const mini = (kind, text) => '<div class="mini-card' + (kind === "短所" ? " flaw" : kind === "回答" ? " ans" : "") + '"><span class="k">' + kind + "</span>" + text + "</div>";
// 両方の版で同じ最初の2枚。3枚目・4枚目は各版の仕組みに合わせて各版が足す
export const GUIDE_COMMON = Object.freeze([
  {
    title: "テーマと短所が出る",
    ill: '<span class="theme-chip">🤝 テーマ：友達</span>' + mini("短所", "首が臭う"),
    text: [
      "毎回、<strong>テーマ</strong>（例：友達）と強烈な<strong>短所</strong>が1枚出ます。この短所の人を「テーマとして」許せるかがお題です。",
      "対戦は<strong>全3回戦</strong>。手札10枚を3回戦で使い切り、多く勝った人が優勝です。"
    ]
  },
  {
    title: "「これなら許せる」長所を選ぶ",
    ill: mini("短所", "首が臭う") + '<span class="plus" aria-hidden="true">＋</span>' + mini("長所", "年収10億") + mini("長所", "強運"),
    text: [
      "テーマ（例：<strong>友達</strong>）として、この短所の人を許せるようになる長所を、手札から選びます。",
      "<strong>少ない枚数ほど強い。</strong>手札10枚を3回戦で使い切るので、あと○回戦あるぶんは残します。出し惜しみも作戦です。"
    ]
  }
]);
// 3枚目（投票）の題・絵・1行目は両方の版で同じ。2行目（回し方・同票のとき）だけ各版の仕組みに合わせる
export function guideVotePage(secondLine) {
  return {
    title: "一番許せる人に投票",
    ill: guideIllAnswers,
    text: ["全員の回答を見て、一番許せる人に1票。<strong>自分にも入れられます。</strong>", secondLine]
  };
}
export const guideIllAnswers = '<div class="mini-card ans"><span class="k">回答</span>年収10億</div><div class="mini-card ans on"><span class="k">回答</span>強運</div><div class="mini-card ans"><span class="k">回答</span>国民的スター</div>';
export const guideIllSteps = items => '<div class="guide-steps">' + items.map(t => "<span>" + t + "</span>").join("") + "</div>";

// ページの中身（STEP・題・絵・文・最後の「くわしいルール」）。page：{ title, ill, text, more }
export function guideBody(page, i, total) {
  return (
    '<p class="guide-step">STEP ' + num(i + 1) + " / " + num(total) + "</p>" +
    '<h3 class="guide-title">' + page.title + "</h3>" +
    '<div class="guide-ill" aria-hidden="true">' + page.ill + "</div>" +
    page.text.map(t => '<p class="guide-text">' + t + "</p>").join("") +
    (i === total - 1 ? '<button type="button" class="btn subtle guide-rules" data-action="guide-rules">📖 くわしいルール</button>' : "")
  );
}
// 下の固定の段（点の目盛りと「戻る」「次へ」／最後は「はじめる」）
export function guideFoot(i, total) {
  let dots = "";
  for (let k = 0; k < total; k++) dots += "<i" + (k === i ? ' class="on"' : "") + "></i>";
  return (
    '<div class="dots" aria-hidden="true">' + dots + "</div>" +
    '<div class="guide-btns">' +
      '<button type="button" class="btn" data-action="guide-prev"' + (i === 0 ? " disabled" : "") + ">戻る</button>" +
      '<button type="button" class="btn primary" data-action="guide-next">' + (i === total - 1 ? "はじめる" : "次へ") + "</button>" +
    "</div>"
  );
}

// タイトルの入口（遊び方ガイドを開く）と3つの流れの要約
export function guideEntry(openAttrs) {
  return (
    '<section class="guide-entry-wrap" aria-label="はじめての人へ">' +
      '<button type="button" class="guide-entry" data-action="open-guide"' + (openAttrs || "") + ">" +
        '<span class="ge-icon" aria-hidden="true">🔰</span>' +
        '<span>はじめての人へ　30秒で分かる遊び方<span class="ge-sub">お題 → 長所を選ぶ → みんなで投票、の3ステップ</span></span>' +
      "</button>" +
      '<ol class="steps-mini">' +
        "<li><strong>1</strong>テーマと短所が出る</li>" +
        "<li><strong>2</strong>許せる長所を選ぶ<br>（少ないほど強い）</li>" +
        "<li><strong>3</strong>一番許せる人に投票</li>" +
      "</ol>" +
    "</section>"
  );
}
