// N長1短 online の画面: 部屋の画面（ロビー・自作カード）と、状態ごとの振り分け。
// viewRoom() は { top, main, bar, cue } を返す（views/game.js の先頭の説明・render.js）。

import { OFFLINE_URL } from "../config.js";
import { S, countFlaws, flawRoom, inviteUrl, isHost, me } from "../state.js";
import { esc } from "../util.js";
import { barStatus, busyAttr, lockHtml, playerBadges, segBtn, timerHtml } from "./parts.js";
import { viewFinal, viewSelect, viewTally, viewVote } from "./game.js";

// クリップボードも共有も使えない（安全でない接続＝LAN の http など）か
function manualCopy() { return !window.isSecureContext || !(navigator.clipboard && navigator.clipboard.writeText); }

export function viewRoom() {
  const v = S.view;
  if (!v) {
    return { main: '<div class="hero"><div class="hero-emblem">◆ CONNECTING ◆</div><h1 class="hero-title hero-title--m" tabindex="-1">部屋に接続しています…</h1>' +
      '<button type="button" class="btn" data-action="back-to-title">タイトルへ</button></div>' };
  }
  // 対戦中の画面は、真ん中の段のいちばん下に部屋の鍵（ホストは切り替え・ほかの人は鍵の状態）を出す
  const lock = o => { const h = lockHtml(v); if (h) o.main += '<div class="panel lock-panel">' + h + '</div>'; return o; };
  switch (v.status) {
    case "lobby": return viewLobby(v);
    case "custom": return lock(viewCustom(v));
    case "select": return lock(viewSelect(v));
    case "vote": return lock(viewVote(v));
    case "tally": return lock(viewTally(v));
    case "final": return lock(viewFinal(v));
  }
  return { main: "" };
}

function viewLobby(v) {
  const host = isHost();
  const s = v.settings;
  const rounds = Number(v.maxRounds) || 3;
  const main = (
    '<div class="hero hero-room">' +
      '<h1 class="sr-only" tabindex="-1">部屋のロビー</h1>' +
      '<div class="hero-emblem">◆ ROOM ◆</div>' +
      // 読み上げでは1文字ずつ区切って読む（見た目のコードは選んでコピーできるよう、そのまま出す）
      '<p class="room-code"><span class="sr-only">部屋コード ' + esc(Array.from(String(v.code)).join(" ")) + '</span><span aria-hidden="true">' + esc(v.code) + '</span></p>' +
      '<p class="hero-sub room-hint">このコードか招待 URL を友だちに送ってください</p>' +
      '<div class="btn-row">' +
        '<button type="button" class="btn primary" data-action="copy-invite">🔗 招待 URL を送る</button>' +
        '<button type="button" class="btn subtle" data-action="copy-code">コードをコピー</button>' +
      '</div>' +
      // クリップボードが使えない（LAN の http など）ときは、選んでコピーできる欄を出す
      (manualCopy()
        ? '<div class="manual-copy">' +
            '<label class="setting-label" for="invite-url">招待 URL（選んで長押しでコピー）</label>' +
            '<input id="invite-url" type="text" readonly value="' + esc(inviteUrl()) + '" data-select-all="1" />' +
            '<label class="setting-label mt-8" for="invite-code">部屋コード</label>' +
            '<input id="invite-code" type="text" readonly value="' + esc(v.code) + '" data-select-all="1" />' +
          '</div>'
        : '') +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">参加者（' + v.players.length + ' / 4）</div>' +
      '<div class="lobby-list">' +
        v.players.map(p => (
          '<div class="lobby-row">' +
            '<span class="conn-dot ' + (p.connected ? 'on' : '') + '"></span>' +
            '<strong>' + esc(p.name) + '</strong>' + playerBadges(p, v) +
            (host && p.id !== v.youId ? '<button type="button" class="btn subtle mini" data-action="kick" data-pid="' + esc(p.id) + '"' + busyAttr("kick:" + p.id) + ' aria-label="' + esc(p.name) + ' を外す">外す</button>' : '') +
          '</div>'
        )).join("") +
      '</div>' +
      (host && v.players.length < 4 ? '<button type="button" class="btn subtle block mt-10" data-action="add-cpu"' + busyAttr("addCpu") + '>＋ CPU を入れる</button>' : '') +
      lockHtml(v) +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-group">' +
        '<span class="setting-label">ルール' + (host ? '' : '（ホストが決めます）') + '</span>' +
        '<div class="seg-grid">' +
          segBtn(host, s.rule === "normal", "rule", "normal", "N長1短（通常）") +
          segBtn(host, s.rule === "blackjack", "rule", "blackjack", "N長2短（ブラックジャック）") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">ジョーカー（自由記述の長所を全員の手札に1枚）</span>' +
        '<div class="seg-grid">' +
          segBtn(host, !s.joker, "joker", "false", "OFF") +
          segBtn(host, !!s.joker, "joker", "true", "ON") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">長所を選ぶ時間</span>' +
        '<div class="seg-row">' +
          [60, 90, 120].map(n => segBtn(host, s.selectSec === n, "selectSec", String(n), n + "秒")).join("") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">デッキ</span>' +
        '<div class="deck-now">' + (v.deck.shared ? '🃏 共有デッキ' : '標準デッキ') + '（短所' + Number(v.deck.flaws) + '・長所' + Number(v.deck.strengths) + '）' +
          (host && v.deck.shared ? '<button type="button" class="btn subtle mini" data-action="reset-deck"' + busyAttr("deck") + '>標準に戻す</button>' : '') +
        '</div>' +
        (host
          ? '<div class="join-row deck-row">' +
              '<input id="deck-input" type="text" autocomplete="off" aria-label="共有デッキの URL かコード" value="' + esc(S.deckInput) + '" data-bind="deck" data-enter="load-deck" placeholder="共有デッキの URL を貼り付け" />' +
              '<button type="button" class="btn" data-action="load-deck"' + busyAttr("deck") + '>読み込む</button>' +
            '</div>' +
            '<p class="muted mt-6">デッキは<a class="link-inherit" href="' + OFFLINE_URL + '" target="_blank" rel="noopener">1台版</a>の「デッキ編集」→「このデッキを共有」で作れます。</p>'
          : '') +
        (v.deck.shortage ? '<p class="deck-warn">' + esc(v.deck.shortage) + '</p>' : '') +
      '</div>' +
      (host && v.players.length < 2 ? '<p class="muted mt-8">2人以上で始められます。CPU を入れても始められます。</p>' : '') +
    '</div>'
  );
  return {
    main,
    cue: "settings",
    bar: host
      ? '<button type="button" class="btn primary bar-main" data-action="start-game"' + busyAttr("start") + '>対戦をはじめる（全' + rounds + '回戦）</button>'
      : barStatus("ホストが始めるのを待っています…")
  };
}

function viewCustom(v) {
  const p = me();
  const done = p && p.customDone;
  // 自分が出した自作カードは you.custom にだけ入っている（参加者一覧には載らない。提出前のほかの人のカードは見えない設計）
  const mine = v.you && Array.isArray(v.you.custom) ? v.you.custom : [];
  const waiting = v.players.filter(q => !q.isAI && !q.customDone && q.connected).map(q => q.name);
  // 自作の短所は全員で customFlawLimit 枚まで（表に出す短所の数 = 回数。N長2短でも伏せる方には使わない）。あといくつ入れられるか（入力中の分を引く）
  const left = flawRoom(v);
  const filled = S.custom.filter(c => c.text.trim()).length;
  const max = S.custom.length;
  const top =
    '<div class="round-strip">' +
      '<div class="round-main">' +
        '<h1 class="round-now round-now--custom" tabindex="-1">自作カードを入れよう</h1>' +
        '<p class="phase-name"><b class="gold-text">1人' + max + '枚まで</b>（入れなくてもOK）</p>' +
      '</div>' +
      '<div class="round-side">' + timerHtml(v.deadline, "締め切り") + '</div>' +
    '</div>';
  if (done) {
    return {
      top,
      main:
        '<div class="panel center">' +
          (mine.length
            ? '<div class="setting-label">入れたカード（' + mine.length + '枚）</div><div class="chip-list center">' + mine.map(c => '<span class="chip">' + (c.kind === "flaw" ? "短所：" : "長所：") + esc(c.t) + '</span>').join("") + '</div>'
            : '<div class="muted">自作カードなしで参加します</div>') +
          (waiting.length ? '<p class="muted mt-10">待っている人：' + waiting.map(esc).join("、") + '</p>' : '') +
        '</div>',
      bar: barStatus("✅ 提出しました（ほかの人を待っています）")
    };
  }
  return {
    top,
    main:
      '<div class="panel">' +
        '<div class="count-big"><strong>入れたカード</strong><span class="n" aria-live="polite">' + filled + ' <small>/ ' + max + '枚</small></span></div>' +
        S.custom.map((c, i) => (
          '<p class="slot-no" id="slot-' + i + '">' + (i + 1) + '枚目</p>' +
          '<div class="custom-row">' +
            '<div class="seg-grid custom-kind" role="group" aria-label="' + (i + 1) + '枚目の種類">' +
              '<button type="button" class="seg-btn ' + (c.kind === "strength" ? "active" : "") + '" aria-pressed="' + (c.kind === "strength") + '" data-action="set-custom-kind" data-index="' + i + '" data-kind="strength">長所</button>' +
              '<button type="button" class="seg-btn ' + (c.kind === "flaw" ? "active" : "") + '" aria-pressed="' + (c.kind === "flaw") + '" data-action="set-custom-kind" data-index="' + i + '" data-kind="flaw"' + (c.kind !== "flaw" && left <= 0 ? ' aria-disabled="true" aria-describedby="flaw-left"' : '') + '>短所</button>' +
            '</div>' +
            '<input id="custom-' + i + '" type="text" maxlength="30" aria-label="' + (i + 1) + '枚目の' + (c.kind === "flaw" ? "短所" : "長所") + '（30文字まで）" value="' + esc(c.text) + '" data-bind="custom" data-index="' + i + '" placeholder="' + (c.kind === "flaw" ? "例：靴下を裏返しで脱ぐ" : "例：毎朝パンを焼いてくれる") + '" />' +
          '</div>'
        )).join("") +
        '<p class="muted custom-note' + (left < 0 ? ' field-error' : '') + '" id="flaw-left" aria-live="polite">' +
          (left < 0 ? '短所が多すぎます。ほかの人が先に入れたので、あと' + (left + countFlaws()) + '枚までです。どれかを長所に変えてください'
            : '長所は誰かの手札に、短所はどこかの回のお題に。短所は全員で' + (Number(v.customFlawLimit) || 0) + '枚まで（あと' + left + '枚）') +
          (v.settings && v.settings.rule === "blackjack" ? '（伏せる2枚目には使いません）' : '') + '</p>' +
        '<p class="muted custom-note">ほかの参加者に表示されます。人を傷つける言葉や個人情報は書かないでください。</p>' +
      '</div>',
    bar:
      '<button type="button" class="btn" data-action="skip-custom"' + busyAttr("custom") + '>入れずに進む</button>' +
      '<button type="button" class="btn primary bar-main" data-action="submit-custom"' + (filled === 0 ? ' disabled' : busyAttr("custom")) + '>この' + filled + '枚で決定</button>'
  };
}
