// N長1短 online の画面: 画面の状態（S）。ゲームの本当の状態はサーバーが持ち、ここは表示と入力中の内容だけ。

import { loadName } from "./storage.js";

export const S = {
  screen: "title",          // title | queue | room | down
  down: null,               // { limited: bool } つながらない理由
  name: loadName(),
  joinCode: "",
  ws: null,
  wsKind: null,             // match | room
  code: null,
  view: null,
  offset: 0,                // サーバー時刻 - 手元の時刻
  queue: null,
  sel: [],
  jokerText: "",
  custom: [{ kind: "strength", text: "" }, { kind: "strength", text: "" }, { kind: "flaw", text: "" }],
  lastStatus: null,
  lastRound: 0,
  reconnectTries: 0,
  reconnectTimer: null,
  leaving: false,
  connState: "ok",          // ok | reconnecting
  composing: false,
  renderPending: false,
  pingTimer: null
};
