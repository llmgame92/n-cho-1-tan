// N長1短 online の画面: 入口。index.html から <script type="module"> で読み込む。
// 状態はすべてサーバーが持ち、画面は表示と操作の送信だけを受け持つ。
//
// ファイルの分け方
//   config.js   定数（版・リンク先・公式サーバーかどうか）
//   storage.js  localStorage の読み書き（キーは3種類だけ）
//   state.js    画面の状態 S
//   util.js     esc()・トースト・コピー
//   net.js      サーバーとの通信（WebSocket・/api/*）と画面の切り替え
//   actions.js  部屋の中での操作（サーバーへ送るメッセージ）
//   servers.js  みんなのサーバー
//   banner.js   画面下のバナー
//   render.js   描画の土台
//   views/      各画面の HTML（title / room / game / parts）
//
// 効果音 SFX と演出 FX は fx.js（ふつうの <script>）が先に用意する。
import { S } from "./state.js";
import { getToken } from "./storage.js";
import { showToast, copyText } from "./util.js";
import { render, openRuleModal, closeRuleModal, toggleSound } from "./render.js";
import { startMatch, createRoom, joinRoom, connectRoom, retryOnline, backToTitle, leaveRoom } from "./net.js";
import {
  setSetting, loadDeck, resetDeck, addCpu, kick, startGame, copyInvite,
  setCustomKind, submitCustom, toggleCard, summonJoker, submitSelection, vote, ready
} from "./actions.js";
import { toggleServers } from "./servers.js";
import { closeBanner } from "./banner.js";

// 画面の HTML の onclick / oninput から呼ぶものだけを window に出す（これ以外は外から触れない）。
Object.assign(window, {
  S,
  openRuleModal, closeRuleModal, toggleSound,
  startMatch, createRoom, joinRoom, retryOnline, backToTitle, leaveRoom,
  setSetting, loadDeck, resetDeck, addCpu, kick, startGame, copyInvite, copyText,
  setCustomKind, submitCustom, toggleCard, summonJoker, submitSelection, vote, ready,
  toggleServers, closeBanner
});

// ---------------------------------------------------------------------------
// 起動
// ---------------------------------------------------------------------------
(function init() {
  const params = new URLSearchParams(location.search);
  const code = (params.get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length === 5) {
    S.joinCode = code;
    if (getToken(code) && S.name) { connectRoom(code); return; }  // 一度入った部屋へは自動で戻る
  }
  render();
  if (code.length === 5) {
    const el = document.getElementById(S.name ? "code-input" : "name-input");
    if (el) el.focus();
    showToast(S.name ? "「部屋に入る」を押してください" : "名前を入れて「部屋に入る」を押してください");
  }
})();
