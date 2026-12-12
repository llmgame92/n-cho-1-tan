// N長1短 online の画面: 画面の部品（ポジション・短所・点数・カードのチップなど）。

import { esc } from "../util.js";

export function playerBadges(p, v) {
  return (
    (p.id === v.hostId ? '<span class="pill gold-mini">ホスト</span>' : '') +
    (p.isAI ? '<span class="pill">CPU</span>' : '') +
    (p.id === v.youId ? '<span class="pill">あなた</span>' : '') +
    (!p.isAI && !p.connected ? '<span class="pill conn-bad">切断中</span>' : '')
  );
}

export function segBtn(enabled, active, onclick, label) {
  return '<button type="button" class="seg-btn ' + (active ? 'active' : '') + '"' + (enabled ? ' onclick="' + onclick + '"' : ' disabled') + '>' + esc(label) + '</button>';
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

export function byTag(by) { return by ? '<span class="by-tag">✍️ ' + esc(by) + ' 作</span>' : ''; }

export function flawsHtml(v) {
  const bj = v.settings.rule === "blackjack";
  return (
    '<div class="flaw-grid">' +
      '<div class="flaw-card">' +
        '<div class="flaw-kicker">短所 ' + (bj ? '①' : '') + '</div>' +
        '<div class="flaw-text">' + esc(v.flaws.visible) + '</div>' + byTag(v.flaws.visibleBy) +
      '</div>' +
      (bj ? (
        '<div class="flip-wrap">' +
          '<div class="flip-inner ' + (v.flaws.hidden ? 'flipped' : '') + '">' +
            '<div class="flip-face flip-front">' +
              '<div style="font-size:11px; font-weight:900; letter-spacing:0.12em;">◆ 短所 ②（裏向き） ◆</div>' +
              '<div style="font-size:12px; margin-top:4px; opacity:0.85;">全員の提出後にオープン</div>' +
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
          '<span><strong>' + esc(p.name) + '</strong> ' + (flagFn ? flagFn(p) : '') + (!p.isAI && !p.connected ? ' <span class="muted">（切断中）</span>' : '') + '</span>' +
          '<strong style="color:var(--gold-light);">' + p.score + 'pt</strong>' +
        '</div>'
      )).join("") +
    '</div>'
  );
}

export function chipHtml(c) {
  return '<span class="chip ' + (c.j ? 'joker' : '') + '">' + (c.j ? '👑 ' : '') + esc(c.t) + (c.by ? ' <small class="by-inline">✍️' + esc(c.by) + '</small>' : '') + '</span>';
}

export function presCard(p, v, extra) {
  const hasContra = (p.selected || []).some(c => c.contra);
  return (
    '<div>' +
      '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:9px; gap:6px;">' +
        '<strong style="font-size:15px;">' + esc(p.name) + (p.id === v.youId ? ' <span class="muted">（自分）</span>' : '') + '</strong>' +
        '<span class="pill ivory">' + (p.selected || []).length + '枚</span>' +
      '</div>' +
      '<div class="chip-list">' + ((p.selected || []).length ? p.selected.map(chipHtml).join("") : '<span class="muted-dark">カードなし</span>') + '</div>' +
      (p.timedOut ? '<span class="muted-dark" style="display:block; margin-top:6px;">⏱ 時間切れ（CPU が代わりに選びました）</span>' : '') +
      (hasContra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : '') +
      (extra || '') +
    '</div>'
  );
}
