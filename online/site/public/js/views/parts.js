// N長1短 online の画面: 画面の部品（ポジション・短所・点数・カードのチップ・残り時間など）。
// サーバーから届いた文字は esc()、数字は Number() を通してから HTML に入れる。

import { esc } from "../util.js";
import { S, secondsLeft } from "../state.js";

export function timerHtml(deadline, label) {
  if (!deadline) return "";
  const d = Number(deadline) || 0;
  return '<span class="pill timer-pill" data-deadline="' + d + '">' + esc(label || "残り") + ' <strong class="timer-num">' + secondsLeft(d) + '</strong>秒</span>';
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

export function positionBanner(pos) {
  if (!pos) return "";
  return (
    '<section class="position-banner ' + esc(pos.cls) + '" aria-label="ポジション">' +
      '<div class="position-icon">' + esc(pos.icon) + '</div>' +
      '<div class="position-body">' +
        '<div class="position-kicker">POSITION / 許容ライン</div>' +
        '<div class="position-name">' + esc(pos.name) + '</div>' +
        '<div class="position-sub">' + esc(pos.desc) + '</div>' +
      '</div>' +
    '</section>'
  );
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

export function flawsHtml(v) {
  const bj = v.settings.rule === "blackjack";
  // 2枚目の短所：はじめて表になった描画では裏向きのまま描き、render.js の revealFlip() が flipped を付けてめくる
  const open = !!v.flaws.hidden;
  const flipNow = open && S.flipShown !== v.round;
  return (
    '<div class="flaw-grid">' +
      '<div class="flaw-card">' +
        '<div class="flaw-kicker">短所 ' + (bj ? '①' : '') + '</div>' +
        '<div class="flaw-text">' + esc(v.flaws.visible) + '</div>' + byTag(v.flaws.visibleBy) +
      '</div>' +
      (bj ? (
        '<div class="flip-wrap">' +
          '<div class="flip-inner' + (open && !flipNow ? ' flipped' : '') + '"' + (flipNow ? ' data-flip-pending="1"' : '') + '>' +
            '<div class="flip-face flip-front">' +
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
      '<div class="chip-list">' + (sel.length ? sel.map(chipHtml).join("") : '<span class="muted-dark">カードなし</span>') + '</div>' +
      (p.timedOut ? '<span class="muted-dark timeout-note">⏱ 時間切れ（' + (p.usedDraft ? '選びかけの下書きを出しました' : 'CPU が代わりに選びました') + '）</span>' : '') +
      (hasContra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : '') +
      (extra || '') +
    '</div>'
  );
}
