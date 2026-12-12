// N長1短 online の画面: 画面の部品。1台版と同じ役割の部品は js/ui/parts.js（正本は shared/ui/parts.js）で作り、ここはサーバーの state を渡す形にするだけ。
// サーバーから届いた文字は esc()、数字は Number() を通してから HTML に入れる。

import { esc } from "../util.js";
import { S } from "../state.js";
import * as UI from "../ui/parts.js";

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

// 上の固定の段：回戦の帯＋テーマの行＋短所のカード（1台版と同じ部品。js/ui/parts.js）
//   phase：今の段の名前／timer：残り秒数（timerHtml）／withFlaws：短所のカードを出すか（最終結果では出さない）
// N長2短の2枚目は、サーバーがめくった（投票の段）あとでも、めくる演出（cutin.js）を見せているあいだは裏のまま描く（S.revealHold）
export function gameTop(v, phase, timer, withFlaws = true) {
  const round = Number(v.round) || 0;
  const max = Number(v.maxRounds) || 3;
  const final = v.status === "final";
  const two = v.settings.rule === "blackjack" || !!(v.flaws && v.flaws.hasHidden);
  const open = !!(v.flaws && v.flaws.hidden) && S.revealHold !== v.round;
  return (
    UI.roundStrip({
      titleHtml: final ? "最終結果" : "第" + round + "回戦",
      subHtml: "／全" + max + "回戦",
      phaseHtml: esc(phase),
      dots: { max, round, final },
      timerHtml: timer
    }) +
    UI.themeRow(v.position) +
    (withFlaws && v.flaws ? UI.flawCards({
      visible: v.flaws.visible,
      visibleBy: v.flaws.visibleBy,
      two,
      open,
      hidden: open ? v.flaws.hidden : "",
      hiddenBy: open ? v.flaws.hiddenBy : null
    }) : "")
  );
}

// 真ん中の段の先頭に出す「初回だけのヒント」。× で消える（actions.js の closeHint）
export function coachHtml(kind, html) {
  return UI.coach(html, ' data-action="close-hint" data-kind="' + esc(kind) + '"');
}

// 下の固定の段：提出した後の表示（押せない）
export const barStatus = UI.barStatus;

// 送った操作の結果を待っているあいだは押しても何もしない（二度押しを防ぐのは actions.js の sendOnce）。
// disabled にするとキーボードのフォーカスが外れて見出しへ飛ぶので、aria-disabled と aria-busy で伝える
const BUSY = ' aria-disabled="true" aria-busy="true"';
export function busyAttr(key) { return S.pending[key] ? BUSY : ''; }

// 各画面の見出し（h1）。visible でなければ読み上げだけ。フォーカスの戻り先にもなる（render.js）
export function screenH1(text, visible) {
  return '<h1 class="' + (visible ? 'hero-title' : 'sr-only') + '" tabindex="-1">' + esc(text) + '</h1>';
}

export function byTag(by) { return by ? '<span class="by-tag">✍️ ' + esc(by) + ' 作</span>' : ''; }

// 参加者のチップ（1台版と同じ部品）。flagFn(p) は状態の札（UI.flag の種類）を返す
export function scoreStrip(v, flagFn) {
  return UI.scoreStrip(v.players.map(p => ({
    name: p.name,
    score: p.score,
    active: p.id === v.youId,
    flagHtml: flagFn ? UI.flag(flagFn(p)) : "",
    noteHtml: !p.isAI && !p.connected ? ' <span class="muted">（切断中）</span>' : ""
  })));
}

// サーバーのカード（{ t, by, j }）を部品のカード（{ text, by, joker }）へ
export const cardOf = c => ({ text: c.t, by: c.by, joker: !!c.j });
