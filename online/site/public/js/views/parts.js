// N長1短 online の画面: 画面の部品（回戦の帯・テーマの札・短所・点数・カードのチップ・残り時間・ヒントなど）。
// サーバーから届いた文字は esc()、数字は Number() を通してから HTML に入れる。

import { esc } from "../util.js";
import { S } from "../state.js";

export function timerHtml(deadline, label) {
  if (!deadline) return "";
  const d = Number(deadline) || 0;
  // 数字は render.js の tickTimers() が入れる（描き直しのたびに HTML が変わらないように。上の固定の段は HTML が同じなら作り直さない）
  return '<span class="pill timer-pill" data-deadline="' + d + '">' + esc(label || "残り") + ' <strong class="timer-num"></strong>秒</span>';
}

export function playerBadges(p, v) {
  return (
    (p.id === v.hostId ? '<span class="pill gold-mini">ホスト</span>' : '') +
    (p.isAI ? '<span class="pill">CPU</span>' : '') +
    (p.id === v.youId ? '<span class="pill">あなた</span>' : '') +
    (!p.isAI && !p.connected ? '<span class="pill conn-bad">切断中</span>' : '')
  );
}

// 部屋の鍵（ロビーと対戦中）。ホストには切り替えのボタン、ほかの人には鍵がかかっているときだけ知らせを出す。
// 鍵の間は、合言葉で戻る人のほかは入れない（サーバーが 4005 で閉じる。docs/PROTOCOL.md）
export function lockHtml(v) {
  const locked = !!v.locked;
  if (v.hostId === v.youId) {
    return (
      '<div class="lock-row">' +
        '<button type="button" class="btn subtle lock-btn' + (locked ? ' active' : '') + '" aria-pressed="' + locked + '" aria-describedby="lock-note" data-action="toggle-lock"' + busyAttr("lock") + '>' +
          '<span aria-hidden="true">' + (locked ? '🔒' : '🔓') + '</span> 新しい人を入れない' +
        '</button>' +
        '<span class="lock-note muted" id="lock-note">' + (locked ? 'いまは新しい人は入れません（抜けた人は戻れます）' : 'いまは招待 URL・コードで誰でも入れます') + '</span>' +
      '</div>'
    );
  }
  return locked ? '<p class="lock-note lock-note--guest"><span aria-hidden="true">🔒</span> ホストが鍵をかけています（新しい人は入れません）</p>' : '';
}

// 設定の切り替えボタン（ホストだけ押せる）。setting と value は決まった値だけを渡す。
export function segBtn(enabled, active, setting, value, label) {
  return '<button type="button" class="seg-btn ' + (active ? 'active' : '') + '" aria-pressed="' + !!active + '"' +
    (enabled ? ' data-action="set-setting" data-setting="' + esc(setting) + '" data-value="' + esc(value) + '"' + busyAttr("settings") : ' disabled') + '>' + esc(label) + '</button>';
}

// テーマ（ポジション）の札。短所のカードの中に付けて、選ぶ基準として見せ続ける
export function themeChip(pos) {
  if (!pos) return "";
  return '<span class="theme-chip"><span aria-hidden="true">' + esc(pos.icon) + '</span> テーマ：' + esc(pos.name) + '</span>';
}

// 上の固定の段の「第N回戦／全3回戦」と3つの目盛り（済んだ回・今の回・残り）、いまの段と残り秒数
export function roundStrip(v, phase, timer) {
  const round = Number(v.round) || 0;
  const max = Number(v.maxRounds) || 3;
  let dots = "";
  for (let i = 1; i <= max; i++) dots += '<i class="' + (i < round || v.status === "final" ? 'done' : i === round ? 'on' : '') + '"></i>';
  const title = v.status === "final"
    ? '<p class="round-now">最終結果<small>／全' + max + '回戦</small></p>'
    : '<p class="round-now">第' + round + '回戦<small>／全' + max + '回戦</small></p>';
  return (
    '<div class="round-strip">' +
      '<div class="round-main">' + title + (phase ? '<p class="phase-name">' + esc(phase) + '</p>' : '') + '</div>' +
      '<div class="round-side"><div class="round-dots" aria-hidden="true">' + dots + '</div>' + (timer || '') + '</div>' +
    '</div>'
  );
}

// 真ん中の段の先頭に出す「初回だけのヒント」。× で消える（actions.js の closeHint）
export function coachHtml(kind, html) {
  return (
    '<div class="coach">' +
      '<button type="button" class="x" data-action="close-hint" data-kind="' + esc(kind) + '" aria-label="ヒントを閉じる">×</button>' +
      html +
    '</div>'
  );
}

// 下の固定の段：提出した後の表示（押せない）
export function barStatus(text) {
  return '<p class="bar-status">' + esc(text) + '</p>';
}

// 送った操作の結果を待っているあいだは押しても何もしない（二度押しを防ぐのは actions.js の sendOnce）。
// disabled にするとキーボードのフォーカスが外れて見出しへ飛ぶので、aria-disabled と aria-busy で伝える
const BUSY = ' aria-disabled="true" aria-busy="true"';
export function busyAttr(key) { return S.pending[key] ? BUSY : ''; }

// 各画面の見出し（h1）。visible でなければ読み上げだけ。フォーカスの戻り先にもなる（render.js）
export function screenH1(text, visible) {
  return '<h1 class="' + (visible ? 'hero-title' : 'sr-only') + '" tabindex="-1">' + esc(text) + '</h1>';
}

export function byTag(by) { return by ? '<span class="by-tag">✍️ ' + esc(by) + ' 作</span>' : ''; }

// 短所のカード。上の固定の段では小さい形（flaw-compact）にし、テーマの札を付ける（withTheme）。
// N長2短の2枚目：めくられた（投票の段階になった）直後の FLIP_MS のあいだは、裏から表へ回る動き（flip-reveal。online.css）を付けて描く。
//   以前は「裏向きで描いて、次の描画で flipped を足す」形だったが、すぐに次の state が届いて描き直されると、
//   動きの途中の要素が捨てられて、めくる動きが見えなかった。いまは、その間に何度描き直しても同じ HTML になるようにして、
//   上の固定の段（render.js）は HTML が変わらないかぎり作り直さないので、動きが最後まで見える
export const FLIP_MS = 900;
export function flawsHtml(v, withTheme) {
  const bj = v.settings.rule === "blackjack";
  const open = !!v.flaws.hidden;
  const revealing = open && S.flipRound === v.round && Date.now() < S.flipUntil;
  return (
    '<div class="flaw-grid">' +
      '<div class="flaw-card' + (withTheme ? ' flaw-compact' : '') + '">' +
        (withTheme ? themeChip(v.position) : '') +
        '<div class="flaw-kicker">短所 ' + (bj ? '①' : '') + '</div>' +
        '<div class="flaw-text">' + esc(v.flaws.visible) + '</div>' + byTag(v.flaws.visibleBy) +
      '</div>' +
      (bj ? (
        '<div class="flip-wrap">' +
          '<div class="flip-inner' + (open ? ' flipped' : '') + (revealing ? ' flip-reveal' : '') + '">' +
            '<div class="flip-face flip-front"' + (open ? ' aria-hidden="true"' : '') + '>' +
              '<div class="flip-front-title">◆ 短所 ②（裏向き） ◆</div>' +
              '<div class="flip-front-sub">全員の提出後にオープン</div>' +
            '</div>' +
            '<div class="flip-face flip-back">' +
              '<div class="flaw-kicker">短所 ②（オープン）</div>' +
              '<div class="flaw-text">' + esc(v.flaws.hidden || "") + '</div>' + byTag(v.flaws.hiddenBy) +
            '</div>' +
          '</div>' +
        '</div>'
      ) : '') +
    '</div>'
  );
}

export function scoreStrip(v, flagFn) {
  return (
    '<div class="score-strip">' +
      v.players.map(p => (
        '<div class="score-chip ' + (p.id === v.youId ? 'active' : '') + '">' +
          '<strong class="score-name">' + esc(p.name) + '</strong>' +
          '<span class="score-flag">' + (flagFn ? flagFn(p) : '') + (!p.isAI && !p.connected ? ' <span class="muted">（切断中）</span>' : '') + '</span>' +
          '<strong class="gold-text">' + Number(p.score) + 'pt</strong>' +
        '</div>'
      )).join("") +
    '</div>'
  );
}

export function chipHtml(c) {
  return '<span class="chip ' + (c.j ? 'joker' : '') + '">' + (c.j ? '👑 ' : '') + esc(c.t) + (c.by ? ' <small class="by-inline">✍️' + esc(c.by) + '</small>' : '') + '</span>';
}

export function presCard(p, v, extra) {
  const sel = p.selected || [];
  const hasContra = sel.some(c => c.contra);
  return (
    '<div>' +
      '<div class="pres-head">' +
        '<strong class="pres-name">' + esc(p.name) + (p.id === v.youId ? ' <span class="muted">（自分）</span>' : '') + '</strong>' +
        '<span class="pill ivory">' + sel.length + '枚</span>' +
      '</div>' +
      '<div class="chip-list">' + (sel.length ? sel.map(chipHtml).join("") : '<span class="muted-dark">' + (p.passed ? 'パス（出せるカードなし）' : 'カードなし') + '</span>') + '</div>' +
      (p.timedOut ? '<span class="muted-dark timeout-note">⏱ 時間切れ（' + (p.usedDraft ? '選びかけの下書きを出しました' : 'CPU が代わりに選びました') + '）</span>' : '') +
      (hasContra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : '') +
      (extra || '') +
    '</div>'
  );
}
