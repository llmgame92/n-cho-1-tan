// ランダムマッチの待ち合わせ（Matchmaker）。全体で1つだけの Durable Object。保存するのは次の起床時刻（alarm）だけで、
// 待っている人の名前と待ち始めた時刻は WebSocket の attachment に持つ。
// つないだら最初に hello（名前）を受け取る。URL には何も載せない（docs/PROTOCOL.md）。
// hello の前のメッセージ・hello の後のメッセージは読まない。HELLO_TIMEOUT_MS 以内に hello が来なければ 4408 で閉じる。
// 4人そろえば即開始、2人以上なら PAIR_WAIT_MS で開始、1人なら SOLO_WAIT_MS で CPU を足して開始する。
// どの場合も CPU で最低 MIN_TOTAL 人にそろえる（「相手がいなくて遊べない」を作らない）。
import { DurableObject } from "cloudflare:workers";
import { cleanText } from "./game.js";
import { NAME_MAX_LEN, MAX_PLAYERS, MAX_MSG_CHARS, HELLO_TIMEOUT_MS, MSG_PER_SEC } from "./limits.js";
import { newRoomCode } from "./codes.js";

const PAIR_WAIT_MS = 12 * 1000;
const SOLO_WAIT_MS = 20 * 1000;
const MIN_TOTAL = 3;

export class Matchmaker extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = new WeakMap();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }

  waiting() {
    return this.ctx.getWebSockets()
      .map(ws => ({ ws, a: ws.deserializeAttachment() }))
      .filter(x => x.a && x.a.queued && !x.a.matched)
      .sort((x, y) => x.a.at - y.a.at);
  }

  async fetch(request) {
    if (new URL(request.url).pathname === "/health") return Response.json({ ok: true });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ at: Date.now(), queued: false }); // hello を待つ
    setTimeout(() => {
      const a = server.deserializeAttachment();
      if (a && !a.queued && !a.matched) { try { server.close(4408, "hello timeout"); } catch (e) { /* noop */ } }
    }, HELLO_TIMEOUT_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  async evaluate() {
    const now = Date.now();
    let list = this.waiting();
    while (list.length >= MAX_PLAYERS) {
      await this.form(list.slice(0, MAX_PLAYERS));
      list = this.waiting();
    }
    if (list.length >= 2 && now - list[0].a.at >= PAIR_WAIT_MS) { await this.form(list); list = []; }
    else if (list.length === 1 && now - list[0].a.at >= SOLO_WAIT_MS) { await this.form(list); list = []; }

    list = this.waiting();
    if (list.length) {
      const startAt = list[0].a.at + (list.length >= 2 ? PAIR_WAIT_MS : SOLO_WAIT_MS);
      await this.ctx.storage.setAlarm(startAt);
      for (const x of list) {
        try { x.ws.send(JSON.stringify({ type: "queue", waiting: list.length, startAt, now })); } catch (e) { /* noop */ }
      }
    }
  }

  async form(group) {
    let code = null;
    const players = group.map(x => ({ name: x.a.name, token: crypto.randomUUID() }));
    for (let i = 0; i < 5 && !code; i++) {
      const c = newRoomCode();
      const stub = this.env.ROOMS.get(this.env.ROOMS.idFromName(c));
      const res = await stub.fetch("https://room/init", {
        method: "POST",
        body: JSON.stringify({ code: c, mode: "match", players, cpu: Math.max(0, MIN_TOTAL - players.length) })
      });
      if (res.ok) code = c;
    }
    group.forEach((x, i) => {
      x.ws.serializeAttachment({ ...x.a, matched: true });
      try {
        if (code) x.ws.send(JSON.stringify({ type: "matched", code, token: players[i].token }));
        else x.ws.send(JSON.stringify({ type: "error", fatal: true, message: "部屋を作れませんでした。もう一度お試しください" }));
        x.ws.close(1000, "matched");
      } catch (e) { /* noop */ }
    });
  }

  async alarm() { await this.evaluate(); }

  // 受け取るのは最初の hello だけ
  async webSocketMessage(ws, raw) {
    const now = Date.now();
    let r = this.rate.get(ws);
    if (!r || now - r.at >= 1000) { r = { at: now, n: 0 }; this.rate.set(ws, r); }
    if (++r.n > MSG_PER_SEC) { try { ws.close(4008, "too many messages"); } catch (e) { /* noop */ } return; }
    if (typeof raw !== "string") return;
    if (raw.length > MAX_MSG_CHARS) { try { ws.close(4009, "too large"); } catch (e) { /* noop */ } return; }
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== "object" || msg.type !== "hello") return;
    const a = ws.deserializeAttachment() || {};
    if (a.queued || a.matched) return;
    ws.serializeAttachment({ at: now, queued: true, name: cleanText(msg.name, NAME_MAX_LEN) || "プレイヤー" });
    await this.evaluate();
  }

  async webSocketClose(ws) {
    try { ws.close(1000, "bye"); } catch (e) { /* noop */ }
    const a = ws.deserializeAttachment() || {};
    ws.serializeAttachment({ ...a, matched: true });
    if (a.queued && !a.matched) await this.evaluate();
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }
}
