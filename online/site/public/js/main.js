// N長1短 online の画面: 入口。index.html から <script type="module"> で読み込む（読み込むスクリプトはこれ1つ）。
// 状態はすべてサーバーが持ち、画面は表示と操作の送信だけを受け持つ。
//
// ファイルの分け方（矢印は import の向き。循環は無い）
//   config.js   定数（版・リンク先・公式サーバーかどうか）
//   storage.js  localStorage の読み書き
//   state.js    画面の状態 S と、そこから読むだけの関数（me・isHost・残り秒数・優勝者）
//   util.js     esc()・トースト・コピー
//   sfx.js      効果音      fx.js  演出（紙吹雪・光の粒・フラッシュ・揺れ）
//   api.js      HTTP（/api/health・/api/rooms）
//   net.js      WebSocket の開け閉め・送信（画面には触れない）
//   render.js   描画の土台（上のバー・本体・下の決定ボタン・残り時間）→ views/
//   views/      各画面の HTML（title / room / game / parts）
//   banner.js   画面下のバナー        modal.js  ルール説明の開閉
//   actions.js  部屋の中での操作 → net・render
//   session.js  画面の流れ（タイトル・マッチング・部屋・つながらない）とサーバーからの受信 → net・api・render
//   events.js   data-action の委譲 → actions・session・banner・modal
import { S } from "./state.js";
import { getToken } from "./storage.js";
import { showToast } from "./util.js";
import { initSfx } from "./sfx.js";
import { FX } from "./fx.js";
import { render, initRender } from "./render.js";
import { connectRoom, initSession } from "./session.js";
import { initEvents } from "./events.js";
import { initModal } from "./modal.js";

initSfx();
FX.init();
initRender();
initEvents();
initModal();
initSession();

// 起動：招待 URL（?r=<部屋コード>）で開いたら、一度入った部屋へは自動で戻る
(function start() {
  const params = new URLSearchParams(location.search);
  const code = (params.get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length === 5) {
    S.joinCode = code;
    if (getToken(code) && S.name) { connectRoom(code); return; }
  }
  render();
  if (code.length === 5) {
    const el = document.getElementById(S.name ? "code-input" : "name-input");
    if (el) el.focus();
    showToast(S.name ? "「部屋に入る」を押してください" : "名前を入れて「部屋に入る」を押してください");
  }
})();
