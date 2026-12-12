// N長1短 online の画面: WebSocket の開け閉め・ping・送信だけを受け持つ。画面の切り替え・効果音・演出は session.js。
// 同時に開いておく接続は1本だけ（部屋かランダムマッチのどちらか）。通信先は同じサーバーの
// /api/rooms/<コード>/ws と /api/match だけで、URL には合言葉も名前も載せない（つないだ後に hello で送る。docs/PROTOCOL.md）。
//
// 半開きの接続（回線が切れたのにブラウザが気づかない状態）は、ping を送って PONG_MS 以内に何も届かなければ
// 自分で閉じたことにして onClose を呼ぶ（code 0・reason "timeout"）。

const PING = '{"type":"ping"}';   // サーバーはこの文字列にだけ Durable Object を起こさずに pong を返す
const PING_MS = 20000;            // ping を送る間隔
const PONG_MS = 10000;            // ping のあと、これ以内に何も届かなければ切れているとみなす

let cur = null;   // いまの接続 { ws, kind, handlers, done, opened, pingTimer, pongTimer }

function wsUrl(path) {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return proto + "//" + location.host + path;
}

function finish(c) {
  c.done = true;
  clearInterval(c.pingTimer);
  clearTimeout(c.pongTimer);
  c.ws.onopen = c.ws.onmessage = c.ws.onclose = c.ws.onerror = null;
}

// 接続が終わった（サーバーが閉じた・回線が切れた・半開きを見つけた）。onClose を1回だけ呼ぶ。
function drop(c, code, reason) {
  if (c.done) return;
  finish(c);
  try { c.ws.close(); } catch (e) { /* noop */ }
  if (cur === c) cur = null;
  if (c.handlers.onClose) c.handlers.onClose({ code, reason, opened: c.opened });
}

function probe(c, ms) {
  if (c.done || c.ws.readyState !== 1) return;
  try { c.ws.send(PING); } catch (e) { return; }
  if (!c.pongTimer) c.pongTimer = setTimeout(() => drop(c, 0, "timeout"), ms);
}

// 接続を開く。前の接続は onClose を呼ばずに閉じる。
// handlers: onOpen() / onMessage(obj) / onClose({ code, reason, opened })
export function connect(path, kind, handlers) {
  disconnect();
  const ws = new WebSocket(wsUrl(path));
  const c = { ws, kind, handlers, done: false, opened: false, pingTimer: null, pongTimer: null };
  cur = c;
  ws.onopen = () => {
    c.opened = true;
    c.pingTimer = setInterval(() => probe(c, PONG_MS), PING_MS);
    if (handlers.onOpen) handlers.onOpen();
  };
  ws.onmessage = ev => {
    clearTimeout(c.pongTimer);   // 何か届けば生きている
    c.pongTimer = null;
    let m;
    try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (!m || typeof m !== "object" || Array.isArray(m) || m.type === "pong") return;
    if (handlers.onMessage) handlers.onMessage(m);
  };
  ws.onclose = ev => drop(c, ev.code, ev.reason);
}

// 自分から閉じる（このときは onClose を呼ばない）
export function disconnect() {
  const c = cur;
  cur = null;
  if (!c || c.done) return;
  finish(c);
  try { c.ws.close(1000, "leave"); } catch (e) { /* noop */ }
}

// 切れたものとして扱う（オフラインになったときなど）。onClose を呼ぶ。
export function abandon(reason) { if (cur) drop(cur, 0, reason); }

// いまの接続が生きているかをすぐ確かめる（画面が戻ってきたときなど）。ms 以内に返事が無ければ onClose。
export function probeNow(ms) { if (cur && cur.opened) probe(cur, ms); }

export function isOpen() { return !!cur && !cur.done && cur.ws.readyState === 1; }

// 1通送る。つながっていなければ false。
export function send(obj) {
  if (!isOpen()) return false;
  cur.ws.send(JSON.stringify(obj));
  return true;
}
