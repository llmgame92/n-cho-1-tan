// N長1短ゲーム（1台で遊ぶ版）: タイトル画面（モード・ルール・人数・プレイヤーの設定）。
import { esc } from "../shared/text.js";
import { state, deckCounts, NAME_MAX_LEN } from "../state.js";
import { n } from "./parts.js";

const TERMS_URL = "https://n-cho-1-tan-online.pages.dev/terms.html";
const SOURCE_VIDEO_URL = "https://www.youtube.com/watch?v=XOJwDgUwL_M";
const ONLINE_URL = "https://n-cho-1-tan-online.pages.dev/";

// 「どちらか1つを選ぶ」ボタンの組
function segGroup(id, label, buttons, { row = false } = {}) {
  return (
    '<div class="setting-group">' +
      '<span class="setting-label" id="' + id + '">' + label + "</span>" +
      '<div class="' + (row ? "seg-row" : "seg-grid") + '" role="group" aria-labelledby="' + id + '">' +
        buttons.map(b => (
          '<button type="button" class="seg-btn' + (b.active ? " active" : "") + '" data-action="' + b.action + '" data-value="' + esc(b.value) + '" aria-pressed="' + (b.active ? "true" : "false") + '">' + b.label + "</button>"
        )).join("") +
      "</div>" +
    "</div>"
  );
}

export function viewTitle() {
  const s = state.setup;
  const jokerOn = s.mode === "solo" ? s.soloJoker : s.multiJoker;
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ CLASSIC TABLETOP CARD GAME ◆</div>' +
      '<h1 class="hero-title" tabindex="-1" data-screen-heading>N長1短ゲーム</h1>' +
      '<p class="hero-sub">指定されたポジションで、強烈な「短所」を手札の「長所」で相殺せよ。<br>より少ない枚数で「これなら許せる」と思わせた人の勝ち。</p>' +
      '<p class="hero-sub hero-meta">v0.0.1｜非公式ファンメイド版｜原案：たむらかえさん（<a class="link-inherit" href="' + SOURCE_VIDEO_URL + '" target="_blank" rel="noopener noreferrer">どんじゃす #16</a>）｜プログラムは生成AIを使って作成しました｜<a class="link-inherit" href="' + TERMS_URL + '" target="_blank" rel="noopener">免責事項</a></p>' +
      '<div class="hero-actions">' +
        '<button type="button" class="btn subtle" data-action="open-rules">📖 くわしいルール</button>' +
        '<a class="btn primary" href="' + ONLINE_URL + '">🌐 オンライン対戦（N長1短 online）</a>' +
        '<button type="button" class="btn subtle" data-action="open-deck">🃏 デッキ編集（短所' + n(deckCounts().flaws) + "・長所" + n(deckCounts().strengths) + "）</button>" +
      "</div>" +
    "</div>" +

    // はじめての人の入口（遊び方ガイドを開く）と、3つの流れの要約
    '<section class="guide-entry-wrap" aria-label="はじめての人へ">' +
      '<button type="button" class="guide-entry" data-action="open-guide">' +
        '<span class="ge-icon" aria-hidden="true">🔰</span>' +
        '<span>はじめての人へ　30秒で分かる遊び方<span class="ge-sub">お題 → 長所を選ぶ → みんなで投票、の3ステップ</span></span>' +
      "</button>" +
      '<ol class="steps-mini">' +
        "<li><b>1</b>テーマと短所が出る</li>" +
        "<li><b>2</b>許せる長所を選ぶ<br>（少ないほど強い）</li>" +
        "<li><b>3</b>一番許せる人に投票</li>" +
      "</ol>" +
    "</section>" +

    '<div class="panel">' +
      segGroup("label-mode", "モード選択", [
        { action: "set-mode", value: "solo", label: "ソロモード（SNSシェア）", active: s.mode === "solo" },
        { action: "set-mode", value: "multi", label: "対戦モード（2〜4人）", active: s.mode === "multi" }
      ]) +
      segGroup("label-rule", "ルール", [
        { action: "set-rule", value: "normal", label: "N長1短（通常）", active: s.rule === "normal" },
        { action: "set-rule", value: "blackjack", label: "N長2短（ブラックジャック）", active: s.rule === "blackjack" }
      ]) +
      segGroup("label-joker", s.mode === "solo" ? "ジョーカー（自由記述の長所カード1枚）" : "ジョーカー（全員の手札に1枚）", [
        { action: "set-joker", value: "off", label: "OFF", active: !jokerOn },
        { action: "set-joker", value: "on", label: "ON", active: jokerOn }
      ]) +
      (s.mode === "solo"
        ? '<div class="setting-group">' +
            '<div class="muted info-box">' +
              "遊ぶたびにランダムなテーマ（ポジション）・短所・手札10枚が配られます。1回きりで、結果を画像付きで𝕏にシェアし、同じ条件のプレイヤーといいね数で勝負できます。" +
            "</div>" +
          "</div>"
        : segGroup("label-count", "参加人数", [2, 3, 4].map(k => ({ action: "set-count", value: String(k), label: k + "人", active: s.playerCount === k })), { row: true }) +
          '<div class="setting-group" role="group" aria-labelledby="label-players">' +
            '<span class="setting-label" id="label-players">プレイヤー設定</span>' +
            s.players.slice(0, s.playerCount).map((p, i) => (
              '<div class="player-row">' +
                '<span class="player-badge" aria-hidden="true">P' + n(i + 1) + "</span>" +
                '<input id="player-name-' + n(i) + '" type="text" maxlength="' + n(NAME_MAX_LEN) + '" autocomplete="off" aria-label="P' + n(i + 1) + ' の名前" data-action="player-name" data-index="' + n(i) + '" value="' + esc(p.name) + '" />' +
                '<button type="button" class="role-btn' + (p.isAI ? "" : " human") + '" data-action="toggle-role" data-index="' + n(i) + '" aria-label="P' + n(i + 1) + " は" + (p.isAI ? "CPU" : "人間") + "（押すと" + (p.isAI ? "人間" : "CPU") + 'に切り替え）">' +
                  (p.isAI ? "CPU" : "人間") +
                "</button>" +
              "</div>"
            )).join("") +
          "</div>") +

      '<button type="button" class="btn primary block start-btn" data-action="' + (s.mode === "solo" ? "start-solo" : "start-multi") + '">' +
        (s.mode === "solo" ? "ソロモードをはじめる" : "対戦をはじめる（全3回戦）") +
      "</button>" +
    "</div>"
  );
}
