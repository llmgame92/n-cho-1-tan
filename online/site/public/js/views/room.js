// N長1短 online の画面: 部屋の画面（ロビー・自作カード）と、状態ごとの振り分け。

import { OFFLINE_URL } from "../config.js";
import { S } from "../state.js";
import { esc } from "../util.js";
import { isHost, me } from "../actions.js";
import { timerHtml } from "../render.js";
import { playerBadges, segBtn } from "./parts.js";
import { viewFinal, viewSelect, viewTally, viewVote } from "./game.js";

export function viewRoom() {
  const v = S.view;
  if (!v) {
    return '<div class="hero"><div class="hero-emblem">◆ CONNECTING ◆</div><h2 class="hero-title" style="font-size:28px;">部屋に接続しています…</h2>' +
      '<button type="button" class="btn" onclick="backToTitle()">タイトルへ</button></div>';
  }
  switch (v.status) {
    case "lobby": return viewLobby(v);
    case "custom": return viewCustom(v);
    case "select": return viewSelect(v);
    case "vote": return viewVote(v);
    case "tally": return viewTally(v);
    case "final": return viewFinal(v);
  }
  return "";
}

function viewLobby(v) {
  const host = isHost();
  const s = v.settings;
  return (
    '<div class="hero" style="padding-bottom:6px;">' +
      '<div class="hero-emblem">◆ ROOM ◆</div>' +
      '<div class="room-code" aria-label="部屋コード">' + esc(v.code) + '</div>' +
      '<p class="hero-sub" style="margin-bottom:10px;">このコードか招待 URL を友だちに送ってください</p>' +
      '<div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">' +
        '<button type="button" class="btn primary" onclick="copyInvite()">🔗 招待 URL を送る</button>' +
        '<button type="button" class="btn subtle" onclick="copyText(S.code, \'部屋コードをコピーしました\')">コードをコピー</button>' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">参加者（' + v.players.length + ' / 4）</div>' +
      '<div class="lobby-list">' +
        v.players.map(p => (
          '<div class="lobby-row">' +
            '<span class="conn-dot ' + (p.connected ? 'on' : '') + '"></span>' +
            '<strong>' + esc(p.name) + '</strong>' + playerBadges(p, v) +
            (host && p.id !== v.youId ? '<button type="button" class="btn subtle mini" onclick="kick(\'' + esc(p.id) + '\')">外す</button>' : '') +
          '</div>'
        )).join("") +
      '</div>' +
      (host && v.players.length < 4 ? '<button type="button" class="btn subtle block" style="margin-top:10px;" onclick="addCpu()">＋ CPU を入れる</button>' : '') +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-group">' +
        '<span class="setting-label">ルール' + (host ? '' : '（ホストが決めます）') + '</span>' +
        '<div class="seg-grid">' +
          segBtn(host, s.rule === "normal", "setSetting('rule','normal')", "N長1短（通常）") +
          segBtn(host, s.rule === "blackjack", "setSetting('rule','blackjack')", "N長2短（ブラックジャック）") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">ジョーカー（自由記述の長所を全員の手札に1枚）</span>' +
        '<div class="seg-grid">' +
          segBtn(host, !s.joker, "setSetting('joker',false)", "OFF") +
          segBtn(host, s.joker, "setSetting('joker',true)", "ON") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">長所を選ぶ時間</span>' +
        '<div class="seg-row">' +
          [60, 90, 120].map(n => segBtn(host, s.selectSec === n, "setSetting('selectSec'," + n + ")", n + "秒")).join("") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">デッキ</span>' +
        '<div class="deck-now">' + (v.deck.shared ? '🃏 共有デッキ' : '標準デッキ') + '（短所' + v.deck.flaws + '・長所' + v.deck.strengths + '）' +
          (host && v.deck.shared ? '<button type="button" class="btn subtle mini" onclick="resetDeck()">標準に戻す</button>' : '') +
        '</div>' +
        (host
          ? '<div class="join-row deck-row">' +
              '<input id="deck-input" type="text" autocomplete="off" value="' + esc(S.deckInput || "") + '" oninput="S.deckInput=this.value" placeholder="共有デッキの URL を貼り付け" />' +
              '<button type="button" class="btn" onclick="loadDeck()">読み込む</button>' +
            '</div>' +
            '<p class="muted" style="margin:6px 0 0; font-size:12px;">デッキは<a href="' + OFFLINE_URL + '" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">1台版</a>の「デッキ編集」→「このデッキを共有」で作れます。</p>'
          : '') +
        (v.deck.shortage ? '<p class="deck-warn">' + esc(v.deck.shortage) + '</p>' : '') +
      '</div>' +
      (host
        ? '<button type="button" class="btn primary block" onclick="startGame()">対戦をはじめる（3回戦）</button>' +
          (v.players.length < 2 ? '<p class="muted" style="margin:8px 0 0;">2人以上で始められます。CPU を入れても始められます。</p>' : '')
        : '<p class="muted" style="margin:0; text-align:center;">ホストが始めるのを待っています…</p>') +
    '</div>'
  );
}

function viewCustom(v) {
  const p = me();
  const done = p && p.customDone;
  const waiting = v.players.filter(q => !q.isAI && !q.customDone && q.connected).map(q => q.name);
  return (
    '<div class="hero" style="padding-bottom:4px;">' +
      '<div class="hero-emblem">◆ CUSTOM CARDS ◆</div>' +
      '<h2 class="hero-title" style="font-size:28px;">自作カードを入れよう</h2>' +
      '<p class="hero-sub">3枚まで。<strong>長所</strong>は誰かの手札に、<strong>短所</strong>はこの対戦のお題に必ず出ます。</p>' +
      timerHtml(v.deadline, "締め切りまで") +
    '</div>' +
    (done
      ? '<div class="panel" style="text-align:center;">' +
          '<div style="font-weight:900; color:var(--gold-light); margin-bottom:6px;">✅ 提出しました</div>' +
          (p.custom && p.custom.length
            ? '<div class="chip-list" style="justify-content:center;">' + p.custom.map(c => '<span class="chip">' + (c.kind === "flaw" ? "短所：" : "長所：") + esc(c.t) + '</span>').join("") + '</div>'
            : '<div class="muted">自作カードなしで参加します</div>') +
          (waiting.length ? '<p class="muted" style="margin:10px 0 0;">待っている人：' + waiting.map(esc).join("、") + '</p>' : '') +
        '</div>'
      : '<div class="panel">' +
          S.custom.map((c, i) => (
            '<div class="custom-row">' +
              '<div class="seg-grid custom-kind">' +
                '<button type="button" class="seg-btn ' + (c.kind === "strength" ? "active" : "") + '" onclick="setCustomKind(' + i + ',\'strength\')">長所</button>' +
                '<button type="button" class="seg-btn ' + (c.kind === "flaw" ? "active" : "") + '" onclick="setCustomKind(' + i + ',\'flaw\')">短所</button>' +
              '</div>' +
              '<input id="custom-' + i + '" type="text" maxlength="30" value="' + esc(c.text) + '" oninput="S.custom[' + i + '].text=this.value" placeholder="' + (c.kind === "flaw" ? "例：靴下を裏返しで脱ぐ" : "例：毎朝パンを焼いてくれる") + '" />' +
            '</div>'
          )).join("") +
          '<div class="btn-grid" style="margin-top:10px;">' +
            '<button type="button" class="btn primary" onclick="submitCustom(false)">これで決定</button>' +
            '<button type="button" class="btn" onclick="submitCustom(true)">入れずに進む</button>' +
          '</div>' +
          '<p class="muted" style="margin:8px 0 0; font-size:12px;">ほかの参加者に表示されます。人を傷つける言葉や個人情報は書かないでください。</p>' +
        '</div>')
  );
}
