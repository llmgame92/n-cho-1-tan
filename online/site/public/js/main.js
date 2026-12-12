// N長1短 online の画面: 入口。index.html から <script type="module"> で読み込む（読み込むスクリプトはこれ1つ）。
// 状態はすべてサーバーが持ち、画面は表示と操作の送信だけを受け持つ。
//
// ファイルの分け方（矢印は import の向き。循環は無い）
//   config.js   定数（版・リンク先・公式サーバーかどうか）
//   storage.js  localStorage の読み書き（形を確かめてから使う）
//   state.js    画面の状態 S と、そこから読むだけの関数（me・isHost・残り秒数・優勝者）
//   util.js     esc()・トースト・コピー
//   sfx.js      効果音      fx.js  演出（紙吹雪・光の粒・フラッシュ・揺れ）
//   api.js      HTTP（/api/health・/api/rooms）
//   net.js      WebSocket の開け閉め・送信（画面には触れない）
//   render.js   描画の土台（上のバー・本体・下の決定ボタン・残り時間）→ views/
//   views/      各画面の HTML（title / room / game / parts）
//   focus.js    描き直しをまたいでフォーカスを保つための要素の名前
//   draft.js    書きかけ（自作カード・選んでいる手札）をサーバーの下書きへ送り、戻す
//   banner.js   画面下のバナー        modal.js  ルール説明と確認の <dialog>
//   guide.js    遊び方ガイド（紙芝居4枚の <dialog>）  cutin.js  テーマ・回戦のカットイン
//   actions.js  部屋の中での操作 → net・render
//   session.js  画面の流れ（タイトル・マッチング・部屋・つながらない）とサーバーからの受信 → net・api・render
//   events.js   data-action の委譲 → actions・session・banner・modal
import { S } from "./state.js";
import { getToken, pruneStorage } from "./storage.js";
import { showToast } from "./util.js";
import { initSfx } from "./sfx.js";
import { FX } from "./fx.js";
import { render, initRender } from "./render.js";
import { codeProblem, connectRoom, initSession } from "./session.js";
import { isRoomCode, normalizeCode } from "./config.js";
import { initEvents } from "./events.js";
import { initConfirm, initModal } from "./modal.js";
import { initGuide, openGuideIfFirstTime } from "./guide.js";
import { initCutin } from "./cutin.js";

initSfx();
FX.init();
initRender();
initEvents();
initModal();
initConfirm();
initGuide();
initCutin();
pruneStorage();
initSession();

// 起動：招待 URL（?r=<部屋コード>）で開いたら、一度入った部屋へは自動で戻る
(function start() {
  const params = new URLSearchParams(location.search);
  const raw = params.get("r");
  const code = normalizeCode(raw);
  if (raw !== null) S.cameByInvite = true;   // 遊び方ガイドは、名前を入れて部屋に入った後に出す（session.js）
  if (raw !== null && code) {
    S.joinCode = code;
    if (isRoomCode(code) && getToken(code) && S.name) { connectRoom(code); return; }
    S.codeError = codeProblem(code);
  }
  render();
  // 初めて開いた人には、タイトルで遊び方ガイドを自動で1回出す（招待 URL から来た人は部屋に入った後）
  if (raw === null) openGuideIfFirstTime();
  if (raw !== null && code) {
    const el = document.getElementById(S.codeError ? "code-input" : S.name ? "code-input" : "name-input");
    if (el) el.focus();
    showToast(S.codeError || (S.name ? "「部屋に入る」を押してください" : "名前を入れて「部屋に入る」を押してください"));
  }
})();
