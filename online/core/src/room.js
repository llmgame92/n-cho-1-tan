// 1部屋 = 1 Durable Object（GameRoom）。WebSocket はハイバネーションで受け、状態は毎回保存する。
// 保存するのは部屋の状態 1件（キー "st"）だけ。誰もつながらないまま IDLE_CLOSE_MS たつと alarm() で消す。
// つないだら最初に hello（合言葉と名前）を受け取る。URL には何も載せない（docs/PROTOCOL.md）。
// 受け取るメッセージ：hello / rename / settings / deck / addCpu / kick / start / custom / select / vote / ready / leave（それ以外は無視）。
//   ・長さが MAX_MSG_CHARS を超えるものは 4009 で閉じる。JSON でないもの・オブジェクトでないものは読まない
//   ・hello の前のメッセージは無視し、HELLO_TIMEOUT_MS 以内に hello が来なければ 4408 で閉じる
//   ・1秒に MSG_PER_SEC 通を超えて送ってきた接続は 4008 で閉じる
//   ・ホストだけの操作（settings / deck / addCpu / kick / start）は hostId で確かめる
//   ・値の範囲（ルール名・秒数・カード番号・投票先など）は、ここと game.js で決まった値だけを受け付ける
import { DurableObject } from "cloudflare:workers";
import {
  createRoom, addPlayer, removePlayer, startCustom, submitCustom, submitSelection, castVote,
  advanceIfReady, onDeadline, viewFor, cleanText, deckShortage
} from "./game.js";
import { MAX_PLAYERS, NAME_MAX_LEN, IDLE_CLOSE_MS, MAX_MSG_CHARS, HELLO_TIMEOUT_MS, MSG_PER_SEC } from "./limits.js";
import { decodeDeck } from "./deckcode.js";

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    this.rate = new WeakMap(); // 接続 → { at: 数え始めた時刻, n: 通数 }（メモリだけ）
    // ping は Durable Object を起こさずに返す（費用がかからない）
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
    ctx.blockConcurrencyWhile(async () => { this.st = (await ctx.storage.get("st")) || null; });
  }

  connectedIds(exclude) {
    const set = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const a = ws.deserializeAttachment();
      if (a && a.pid) set.add(a.pid);
    }
    return set;
  }

  async save() {
    await this.ctx.storage.put("st", this.st);
    const next = [this.st.deadline || 0, this.st.lastActive + IDLE_CLOSE_MS].filter(t => t > 0);
    await this.ctx.storage.setAlarm(Math.min(...next));
  }

  broadcast(exclude) {
    const connected = this.connectedIds(exclude);
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const a = ws.deserializeAttachment();
      if (!a || !a.pid) continue;
      try { ws.send(JSON.stringify(viewFor(this.st, a.pid, connected, now))); } catch (e) { /* 切断済み */ }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const now = Date.now();

    if (url.pathname === "/init" && request.method === "POST") {
      if (this.st) return Response.json({ error: "exists" }, { status: 409 });
      const body = await request.json();
      this.st = createRoom({ code: body.code, mode: body.mode, settings: body.settings, now });
      for (const p of body.players || []) addPlayer(this.st, { name: p.name, token: p.token, isAI: false });
      for (let i = 0; i < (body.cpu || 0); i++) addPlayer(this.st, { isAI: true });
      // ランダムマッチは集まった時点で自作カードの入力へ進む
      if (this.st.mode === "match") startCustom(this.st, now);
      await this.save();
      return Response.json({ ok: true });
    }

    if (url.pathname === "/info") {
      if (!this.st) return Response.json({ exists: false }, { status: 404 });
      return Response.json({ exists: true, status: this.st.status, players: this.st.players.length, max: MAX_PLAYERS });
    }

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
      if (!this.st) return Response.json({ error: "not found" }, { status: 404 });
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ at: now }); // pid はまだ無い（hello を待つ）
      this.armHelloTimeout(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("not found", { status: 404 });
  }

  // hello が来ないまま HELLO_TIMEOUT_MS たった接続を 4408 で閉じる。
  // タイマーが残っている間は Durable Object がハイバネーションしないので、ここで確実に閉じられる。
  armHelloTimeout(ws) {
    setTimeout(() => {
      const a = ws.deserializeAttachment();
      if (a && !a.pid) { try { ws.close(4408, "hello timeout"); } catch (e) { /* noop */ } }
    }, HELLO_TIMEOUT_MS);
  }

  // 1秒あたりの通数を数える。超えたら 4008 で閉じて true を返す。
  tooFast(ws) {
    const now = Date.now();
    let r = this.rate.get(ws);
    if (!r || now - r.at >= 1000) { r = { at: now, n: 0 }; this.rate.set(ws, r); }
    r.n += 1;
    if (r.n <= MSG_PER_SEC) return false;
    try { ws.close(4008, "too many messages"); } catch (e) { /* noop */ }
    return true;
  }

  // 入れないときは理由を送ってから 4000 で閉じる
  reject(ws, message) {
    try { ws.send(JSON.stringify({ type: "error", fatal: true, message })); ws.close(4000, "rejected"); } catch (e) { /* noop */ }
  }

  // hello：合言葉が合えばその参加者としてつなぎ直し、合わなければ新しい参加者として入れる
  async hello(ws, msg) {
    if (!this.st) { try { ws.close(4004, "room gone"); } catch (e) { /* noop */ } return; }
    const now = Date.now();
    const token = typeof msg.token === "string" ? msg.token : "";
    let me = token ? this.st.players.find(p => p.token === token) : null;
    if (!me) {
      if (this.st.mode !== "room" || this.st.status !== "lobby") return this.reject(ws, "この部屋はすでに対戦中です");
      if (this.st.players.length >= MAX_PLAYERS) return this.reject(ws, "この部屋は満員です（4人まで）");
      me = addPlayer(this.st, { name: cleanText(msg.name, NAME_MAX_LEN), isAI: false });
    }
    // 同じ人の古い接続は閉じる（タブを2つ開いた場合など）
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      const b = other.deserializeAttachment();
      if (b && b.pid === me.id) { try { other.close(4001, "replaced"); } catch (e) { /* noop */ } }
    }
    ws.serializeAttachment({ pid: me.id });
    this.st.lastActive = now;
    ws.send(JSON.stringify({ type: "joined", pid: me.id, token: me.token, code: this.st.code }));
    advanceIfReady(this.st, now, this.connectedIds());
    await this.save();
    this.broadcast();
  }

  async webSocketMessage(ws, raw) {
    if (this.tooFast(ws)) return;
    if (typeof raw !== "string") return;
    if (raw.length > MAX_MSG_CHARS) { try { ws.close(4009, "too large"); } catch (e) { /* noop */ } return; }
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
    const a = ws.deserializeAttachment();
    if (!a || !a.pid) {
      if (msg.type === "hello") await this.hello(ws, msg);
      return; // hello の前のメッセージは無視する
    }
    if (!this.st) { try { ws.close(4004, "room gone"); } catch (e) { /* noop */ } return; }
    const pid = a.pid;
    const me = this.st.players.find(p => p.id === pid);
    if (!me) { try { ws.close(4002, "removed"); } catch (e) { /* noop */ } return; }
    const now = Date.now();
    const isHost = this.st.hostId === pid;
    const st = this.st;
    let err = null;

    switch (msg.type) {
      case "rename":
        if (st.status === "lobby") me.name = cleanText(msg.name, NAME_MAX_LEN) || me.name;
        break;
      case "settings":
        if (!isHost || st.status !== "lobby") { err = "設定を変えられるのはホストだけです"; break; }
        if (msg.rule === "normal" || msg.rule === "blackjack") st.settings.rule = msg.rule;
        if (typeof msg.joker === "boolean") st.settings.joker = msg.joker;
        if ([60, 90, 120].includes(msg.selectSec)) st.settings.selectSec = msg.selectSec;
        break;
      case "deck": {
        if (!isHost || st.status !== "lobby") { err = "デッキを変えられるのはホストだけです"; break; }
        if (msg.code === null || msg.code === "") { st.deck = null; break; }
        if (typeof msg.code !== "string") { err = "デッキのコードが読めません"; break; }
        const deck = await decodeDeck(msg.code);
        if (!deck) { err = "デッキの URL かコードが読めません（コピーし直してください）"; break; }
        st.deck = deck;
        break;
      }
      case "addCpu":
        if (!isHost || st.status !== "lobby") { err = "CPU を足せるのはホストだけです"; break; }
        if (st.players.length >= MAX_PLAYERS) { err = "4人までです"; break; }
        addPlayer(st, { isAI: true });
        break;
      case "kick": {
        if (!isHost || st.status !== "lobby") { err = "外せるのはホストだけです"; break; }
        const target = st.players.find(p => p.id === msg.pid);
        if (!target || target.id === pid) break;
        removePlayer(st, target.id);
        for (const w of this.ctx.getWebSockets()) {
          const b = w.deserializeAttachment();
          if (b && b.pid === target.id) {
            try { w.send(JSON.stringify({ type: "error", fatal: true, message: "ホストが部屋から外しました" })); w.close(4003, "kicked"); } catch (e) { /* noop */ }
          }
        }
        break;
      }
      case "start":
        if (!isHost || (st.status !== "lobby" && st.status !== "final")) { err = "開始できるのはホストだけです"; break; }
        if (st.status === "final") {
          // もう一度：つながっていない人は外してロビーへ戻す
          const connected = this.connectedIds();
          st.players.filter(p => !p.isAI && !connected.has(p.id)).forEach(p => removePlayer(st, p.id));
          st.status = "lobby";
          st.deadline = 0;
          break;
        }
        if (st.players.length < 2) { err = "2人以上で始められます（CPU を足せます）"; break; }
        if (deckShortage(st)) { err = deckShortage(st); break; }
        startCustom(st, now);
        break;
      case "custom":
        if (!submitCustom(st, pid, msg.cards)) err = "いまは自作カードを出せません";
        break;
      case "select":
        err = submitSelection(st, pid, msg.indices, msg.jokerText);
        break;
      case "vote":
        err = castVote(st, pid, msg.target);
        break;
      case "ready":
        if (st.status === "tally") me.ready = true;
        break;
      case "leave":
        if (st.status === "lobby") {
          removePlayer(st, pid);
          try { ws.close(4002, "left"); } catch (e) { /* noop */ }
        }
        break;
      default:
        return;
    }

    if (err) { ws.send(JSON.stringify({ type: "error", message: err })); return; }
    st.lastActive = now;
    advanceIfReady(st, now, this.connectedIds(msg.type === "leave" ? ws : undefined));
    await this.save();
    this.broadcast(msg.type === "leave" ? ws : undefined);
  }

  async webSocketClose(ws) {
    try { ws.close(1000, "bye"); } catch (e) { /* noop */ }
    const a = ws.deserializeAttachment();
    if (!this.st || !a || !a.pid) return; // hello の前・入れなかった接続は何も変えない
    const now = Date.now();
    const connected = this.connectedIds(ws);
    // ロビーで抜けたホストは、つながっている人へ引き継ぐ
    if (this.st.status === "lobby" && this.st.hostId === a.pid && !connected.has(a.pid)) {
      const next = this.st.players.find(p => !p.isAI && connected.has(p.id));
      if (next) this.st.hostId = next.id;
    }
    advanceIfReady(this.st, now, connected);
    await this.save();
    this.broadcast(ws);
  }

  async webSocketError(ws) { await this.webSocketClose(ws); }

  async alarm() {
    if (!this.st) return;
    const now = Date.now();
    const connected = this.connectedIds();
    if (connected.size === 0 && now >= this.st.lastActive + IDLE_CLOSE_MS) {
      await this.ctx.storage.deleteAll();
      this.st = null;
      for (const ws of this.ctx.getWebSockets()) { try { ws.close(4004, "room gone"); } catch (e) { /* noop */ } }
      return;
    }
    if (connected.size > 0) this.st.lastActive = Math.max(this.st.lastActive, now - 1000);
    if (onDeadline(this.st, now)) advanceIfReady(this.st, now, connected);
    await this.save();
    this.broadcast();
  }
}
