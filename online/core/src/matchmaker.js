// ランダムマッチの待ち合わせ（Matchmaker）。全体で1つだけの Durable Object。
// ストレージに保存するのは次の起床時刻（alarm）だけで、待っている人の名前と待ち始めた時刻は WebSocket の attachment に持つ。
//
// 接続（docs/PROTOCOL.md）
//   ・つないだら最初に {type:"hello", name} を受け取る（URL には何も載せない）。helloTimeoutMs 以内に来なければ 4408
//   ・hello の前のメッセージ・hello の後のメッセージは読まない。長すぎれば 4009、送りすぎなら 4008 で閉じる
// 組み方
//   ・4人そろえば即開始、2人以上なら最初の人が pairWaitMs 待ったら開始、1人なら soloWaitMs で CPU を足して開始する
//   ・どの場合も CPU で最低 MIN_TOTAL 人にそろえる（「相手がいなくて遊べない」を作らない）
//   ・組み分け（evaluate）は1つずつ順に行う。部屋を作るのを待つ間に次の組み分けが走っても同じ人を使わないよう、
//     部屋を作る前に組の全員に matched の印を付ける。閉じた接続は組に入れない
//   ・部屋を作れなかったら、組の全員に理由を送って 4000 で閉じる。例外は console.error に出し、少し後にやり直す
// 停止モード（maintenance.js）：新しい接続は 503。次にメッセージ・切断・アラームが届いた時点で、待っている全員を 4010 で閉じる。組まない
import { DurableObject } from "cloudflare:workers";
import { cleanText } from "./text.js";
import { createRoomObject } from "./rooms.js";
import { isMaintenance, maintenanceResponse, closeForMaintenance } from "./maintenance.js";
import { NAME_MAX_LEN, MAX_PLAYERS, MAX_MSG_CHARS, MIN_TOTAL, MSG_PER_SEC, PRE_HELLO_MAX_MSGS, timingFrom } from "./limits.js";

const OPEN = 1; // WebSocket の readyState：つながっている

function closeWs(ws, code, reason) {
  try { ws.close(code, reason); } catch (e) { /* すでに閉じている */ }
}

export class Matchmaker extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.timing = timingFrom(env);
    this.maintenance = isMaintenance(env);
    this.chain = Promise.resolve();
    this.counts = new WeakMap(); // 接続 → { at, n }（メモリだけ）
    this.alarmAt = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
    ctx.blockConcurrencyWhile(async () => { this.alarmAt = await ctx.storage.getAlarm(); });
  }

  // 待っている人（hello 済み・まだ組になっていない・つながっている）を待ち始めた順に
  waiting() {
    return this.ctx.getWebSockets()
      .filter(ws => ws.readyState === OPEN)
      .map(ws => ({ ws, a: ws.deserializeAttachment() || {} }))
      .filter(x => x.a.queued && !x.a.matched)
      .sort((x, y) => x.a.at - y.a.at);
  }

  // 組み分けは1つずつ順に行う
  run(fn) {
    const p = this.chain.then(fn).catch(async e => {
      console.error("matchmaker: 組み分けで例外", e && e.stack ? e.stack : e);
      try { await this.setAlarmAt(Date.now() + this.timing.retryMs); } catch (e2) { console.error("matchmaker: アラームを設定できません", e2); }
    });
    this.chain = p;
    return p;
  }

  async setAlarmAt(t) {
    if (t === this.alarmAt) return;
    await this.ctx.storage.setAlarm(t);
    this.alarmAt = t;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (this.maintenance) return maintenanceResponse();
    if (url.pathname === "/health") return Response.json({ ok: true });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ at: Date.now(), queued: false }); // hello を待つ
    setTimeout(() => {
      const a = server.deserializeAttachment() || {};
      if (!a.queued && !a.matched && server.readyState === OPEN) closeWs(server, 4408, "hello timeout");
    }, this.timing.helloTimeoutMs);
    return new Response(null, { status: 101, webSocket: client });
  }

  async evaluate() {
    if (this.maintenance) return; // 停止モードでは組まない
    const t = this.timing;
    let list = this.waiting();
    while (list.length >= MAX_PLAYERS) {
      await this.form(list.slice(0, MAX_PLAYERS));
      list = this.waiting();
    }
    const now = Date.now();
    if (list.length >= 2 && now - list[0].a.at >= t.pairWaitMs) await this.form(list);
    else if (list.length === 1 && now - list[0].a.at >= t.soloWaitMs) await this.form(list);

    list = this.waiting();
    if (!list.length) return;
    const startAt = list[0].a.at + (list.length >= 2 ? t.pairWaitMs : t.soloWaitMs);
    await this.setAlarmAt(startAt);
    const msg = JSON.stringify({ type: "queue", waiting: list.length, startAt, now: Date.now() });
    for (const x of list) { try { x.ws.send(msg); } catch (e) { /* noop */ } }
  }

  async form(group) {
    // 部屋を作るのを待つ間に、ほかの組み分けがこの人たちを使わないように、先に印を付ける
    for (const x of group) x.ws.serializeAttachment({ ...x.a, matched: true });
    const players = group.map(x => ({ name: x.a.name, token: crypto.randomUUID() }));
    let result;
    try {
      result = await createRoomObject(this.env, { mode: "match", players, cpu: Math.max(0, MIN_TOTAL - players.length) });
    } catch (e) {
      console.error("matchmaker: 部屋を作れませんでした", e && e.stack ? e.stack : e);
      result = { ok: false };
    }
    group.forEach((x, i) => {
      try {
        if (result.ok) {
          x.ws.send(JSON.stringify({ type: "matched", code: result.code, token: players[i].token }));
          closeWs(x.ws, 1000, "matched");
        } else {
          x.ws.send(JSON.stringify({ type: "error", fatal: true, message: "部屋を作れませんでした。もう一度お試しください" }));
          closeWs(x.ws, 4000, "rejected");
        }
      } catch (e) { /* すでに閉じている */ }
    });
  }

  async alarm() {
    this.alarmAt = null;
    if (this.maintenance) { this.closeAllForMaintenance(); return; }
    await this.run(() => this.evaluate());
  }

  // 停止モード：つながっている全員に理由を送って 4010 で閉じる
  closeAllForMaintenance() {
    for (const ws of this.ctx.getWebSockets()) if (ws.readyState === OPEN) closeForMaintenance(ws);
  }

  // 受け取るのは最初の hello だけ
  async webSocketMessage(ws, raw) {
    if (this.maintenance) { this.closeAllForMaintenance(); return; }
    const a = ws.deserializeAttachment() || {};
    const now = Date.now();
    let c = this.counts.get(ws);
    if (!c || (a.queued && now - c.at >= 1000)) { c = { at: now, n: 0 }; this.counts.set(ws, c); }
    c.n += 1;
    if (c.n > (a.queued ? MSG_PER_SEC : PRE_HELLO_MAX_MSGS)) { closeWs(ws, 4008, "too many messages"); return; }
    if (typeof raw !== "string") return;
    if (raw.length > MAX_MSG_CHARS) { closeWs(ws, 4009, "too large"); return; }
    if (a.queued || a.matched) return;
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== "object" || msg.type !== "hello") return;
    ws.serializeAttachment({ at: now, queued: true, name: cleanText(msg.name, NAME_MAX_LEN) || "プレイヤー" });
    await this.run(() => this.evaluate());
  }

  async webSocketClose(ws) {
    closeWs(ws, 1000, "bye");
    if (this.maintenance) { this.closeAllForMaintenance(); return; }
    const a = ws.deserializeAttachment() || {};
    if (!a.queued || a.matched) return;
    ws.serializeAttachment({ ...a, matched: true }); // もう組に入れない
    await this.run(() => this.evaluate());
  }

  async webSocketError(ws) { await this.webSocketClose(ws); }
}
