// N長1短 online の画面: WebSocket の開け閉め・ping・送信だけを受け持つ。画面の切り替え・効果音・演出は session.js。
// 同時に開いておく接続は1本だけ（部屋かランダムマッチのどちらか）。通信先は同じサーバーの
// /api/rooms/<コード>/ws と /api/match だけ。

const PING = '{"type":"ping"}';   // サーバーはこの文字列にだけ Durable Object を起こさずに pong を返す
const PING_MS = 30000;

let cur = null;   // いまの接続 { ws, kind, done, pingTimer }

function wsUrl(path) {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return proto + "//" + location.host + path;
}

function finish(c) {
  if (!c || c.done) return;
  c.done = true;
  clearInterval(c.pingTimer);
  c.ws.onopen = c.ws.onmessage = c.ws.onclose = c.ws.onerror = null;
}

// 接続を開く。前の接続は閉じる。handlers: onOpen() / onMessage(obj) / onClose({ code, reason, opened })
export function connect(path, kind, handlers) {
  disconnect();
  const ws = new WebSocket(wsUrl(path));
  const c = { ws, kind, done: false, opened: false, pingTimer: null };
  cur = c;
  ws.onopen = () => {
    c.opened = true;
    c.pingTimer = setInterval(() => { if (ws.readyState === 1) ws.send(PING); }, PING_MS);
    if (handlers.onOpen) handlers.onOpen();
  };
  ws.onmessage = ev => {
    let m;
    try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (!m || typeof m !== "object" || m.type === "pong") return;
    if (handlers.onMessage) handlers.onMessage(m);
  };
  ws.onclose = ev => {
    const opened = c.opened;
    finish(c);
    if (cur === c) cur = null;
    if (handlers.onClose) handlers.onClose({ code: ev.code, reason: ev.reason, opened });
  };
}

// 自分から閉じる（このときは onClose を呼ばない）
export function disconnect() {
  const c = cur;
  cur = null;
  if (!c) return;
  finish(c);
  try { c.ws.close(1000, "leave"); } catch (e) { /* noop */ }
}

export function isOpen() { return !!cur && !cur.done && cur.ws.readyState === 1; }
export function connectedKind() { return cur ? cur.kind : null; }

// 1通送る。つながっていなければ false。
export function send(obj) {
  if (!isOpen()) return false;
  cur.ws.send(JSON.stringify(obj));
  return true;
}
