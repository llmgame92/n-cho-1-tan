// 1部屋 = 1 Durable Object（GameRoom）。ここは「配線」だけを受け持つ：接続（hello）・回数の制限・保存・アラーム・配信。
// メッセージの種類ごとの検証と処理は handlers.js、ゲームの進行は phases.js、各人に送るものは view.js にある。
//
// 処理の順番と、失敗したとき（run() / step()）
//   ・メッセージ・切断・アラーム・部屋の作成・下書きのまとめ書きは、run() で1つずつ順に処理する
//     （共有デッキの展開などの await の途中で、次のメッセージが割り込まない）
//   ・処理の前に状態の写し（JSON）を取り、例外が起きたら写しへ戻す。保存も配信もせず、送った人には失敗を知らせ、
//     例外は console.error に出す。アラームで retryMs 後にやり直す（失敗が続くと間をあける）
//   ・状態が変わったときだけ保存し（キー "st" の1件）、変わったときだけ全員へ state を配る。
//     アラームは時刻が変わるときだけ設定し直す（書き込みを増やさない）
//   ・保存は部屋ごとに1分 ROOM_SAVES_PER_MIN 回まで（無料枠の書き込みを守る。save()）。超えた分はその場で保存せず、
//     窓の終わり（deferredAt）にアラームでまとめて保存する。それまでの間はタイマーを残して Durable Object をメモリに留め、
//     タイマーでも同じ時刻に保存する（ハイバネーションで保存前の状態を失わないため。先に来た方が保存し、後の方は何もしない）
// 接続（docs/PROTOCOL.md）
//   ・/ws は部屋が無ければ 404。つないだら最初の hello（合言葉・名前）を待ち、helloTimeoutMs で 4408 で閉じる
//   ・hello の前のメッセージ・hello の2通目・知らない種類のメッセージは読まない
//   ・長さが MAX_MSG_CHARS を超えたら 4009、送る回数が多すぎたら 4008 で閉じる（limits.js の MSG_PER_SEC・MSG_PER_MIN）
//   ・同じ人が別の接続でつないだら古い方を 4001、ホストに外された人は 4003、部屋から抜けた人は 4002 で閉じる
//   ・ホストが鍵をかけている部屋（st.locked）に新しい人が hello を送ったら、理由を送って 4005 で閉じる（合言葉で戻る人は入れる）
// 切断の猶予・ホストの引き継ぎ：phases.js の waitingFor()・hostTransferDue()。そのための時刻をアラームに入れる。
// 保存するもの：部屋の状態 1件（"st"）。最後の人が切断してから idleCloseMs たつと deleteAll() で消す（つながっている人がいる間は消さない）。
// ランダムマッチで作ったのに誰も来なかった部屋は、締め切りが来ても進めずに止めておく（誰も見ない対戦のために書き込まない）。
// 停止モード（maintenance.js）：新しい接続・部屋の作成は 503。次にメッセージ・切断・アラームが届いた時点で、
// その部屋につながっている全員に理由を送って 4010 で閉じる（ping は自動応答で Durable Object を起こさないため、
// 起きたついでに全員を閉じる）。対戦は進めない（締め切りのアラームは付け直さず、誰もいなくなってから20分で片付けるだけ）。
import { DurableObject } from "cloudflare:workers";
import {
  createRoom, addPlayer, startCustom, isBanned, waitingFor, nobodyCame, hostAwaySince, hostTransferDue,
  pickHost, phaseMs, advanceIfReady, onDeadline
} from "./phases.js";
import { viewFor } from "./view.js";
import { handleMessage, isKnownMessage } from "./handlers.js";
import { isRoomCode } from "./codes.js";
import { sha256Hex } from "./auth.js";
import { isCapacityError } from "./errors.js";
import { isMaintenance, maintenanceResponse, closeForMaintenance } from "./maintenance.js";
import {
  MAX_PLAYERS, MAX_MSG_CHARS, MSG_PER_SEC, MSG_PER_MIN, PRE_HELLO_MAX_MSGS, ROOM_SAVES_PER_MIN, timingFrom
} from "./limits.js";

const OPEN = 1; // WebSocket の readyState：つながっている
const IN_GAME = ["custom", "select", "vote", "tally"];
const MSG_FAILED = "サーバーで問題が起きたため、いまの操作は取り消しました。もう一度お試しください";
const MSG_BUSY = "混み合っているため、いまの操作は取り消しました。少し時間をおいてお試しください";
const LOCKED_CLOSE = 4005;
const LOCKED_MESSAGE = "この部屋には、いま新しい人は入れません（ホストが鍵をかけています）";

function closeWs(ws, code, reason) {
  try { ws.close(code, reason); } catch (e) { /* すでに閉じている */ }
}

// 下書き（players[].draft）を除いた状態の JSON
function withoutDrafts(st) {
  return JSON.stringify(st, (k, v) => (k === "draft" ? undefined : v));
}

function sendJson(ws, data) {
  try { ws.send(JSON.stringify(data)); } catch (e) { /* すでに閉じている */ }
}

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.timing = timingFrom(env);
    this.maintenance = isMaintenance(env);
    this.st = null;
    this.alarmAt = null;            // 設定してあるアラームの時刻（無ければ null）
    this.chain = Promise.resolve(); // run() の順番待ち
    this.rates = new Map();         // 参加者 ID → 送った回数（メモリだけ）
    this.preHello = new WeakMap();  // hello の前の接続 → 送った回数（メモリだけ）
    this.dirty = false;             // 保存していない変更（下書き）がある
    this.flushTimer = null;
    this.failures = 0;              // 続けて失敗した回数（やり直しの間隔に使う）
    this.saves = { at: 0, n: 0 };   // 保存の回数（1分の窓。メモリだけ）
    this.deferredAt = null;         // 回数を超えて後回しにした保存を行う時刻（無ければ null）
    this.deferTimer = null;
    // ping は Durable Object を起こさずに返す（費用がかからない）
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
    ctx.blockConcurrencyWhile(async () => {
      this.st = (await ctx.storage.get("st")) || null;
      this.alarmAt = await ctx.storage.getAlarm();
    });
  }

  // ---------------------------------------------------------------------------
  // 接続の一覧
  // ---------------------------------------------------------------------------
  openSockets(exclude) {
    return this.ctx.getWebSockets()
      .filter(ws => ws !== exclude && ws.readyState === OPEN)
      .map(ws => ({ ws, a: ws.deserializeAttachment() || {} }));
  }

  // hello を済ませてつながっている人の ID
  socketIds(exclude) {
    return new Set(this.openSockets(exclude).filter(x => x.a.pid && !x.a.replaced).map(x => x.a.pid));
  }

  // ---------------------------------------------------------------------------
  // 1つずつ順に処理する
  // ---------------------------------------------------------------------------
  // opts.exclude：数えない接続（いま閉じた接続）
  run(fn, opts) {
    const p = this.chain.then(() => this.step(fn, opts || {}));
    this.chain = p.catch(() => {});
    return p;
  }

  // job：{ now, effects, onFail, quiet, broadcast, flush, deleteRoom, exclude, response }
  async step(fn, opts) {
    const job = { now: Date.now(), effects: [], onFail: null, quiet: false, broadcast: false, flush: false, deleteRoom: false, exclude: opts.exclude || null, response: null };
    const before = this.st === null ? null : JSON.stringify(this.st);
    let changed = false;
    try {
      if (this.st) this.recordDisconnects(job);
      await fn(job);
      if (job.deleteRoom) { await this.deleteRoom(); return job; }
      if (this.st && !this.maintenance) this.housekeeping(job);
      changed = this.st !== null && JSON.stringify(this.st) !== before;
      // 下書き（quiet）は、下書きのほかに何も変わっていなければ、保存をまとめて後で・配信もしない
      if (changed && job.quiet && before !== null && withoutDrafts(JSON.parse(before)) !== withoutDrafts(this.st)) job.quiet = false;
      if (changed && !job.quiet) await this.save(job.now);
      else if (changed) this.markDirty();
      else if (job.flush && this.dirty) await this.save(job.now);
      this.failures = 0;
    } catch (e) {
      job.failed = true;
      job.capacity = isCapacityError(e);
      console.error("room " + (this.st && this.st.code) + ": 処理を取り消しました", e && e.stack ? e.stack : e);
      this.st = before === null ? null : JSON.parse(before);
      this.failures += 1;
      job.effects = job.onFail ? [job.onFail(job.capacity)] : [];
    }
    if (this.st) {
      try { await this.syncAlarm(job.now, job.exclude); } catch (e) { console.error("room " + this.st.code + ": アラームを設定できません", e); }
    }
    this.applyEffects(job.effects);
    if (!job.failed && ((changed && !job.quiet) || job.broadcast)) this.broadcast(job.exclude);
    return job;
  }

  // 閉じたのに記録していない切断を記録する（webSocketClose が来ないまま接続が消えた場合も、ここで拾う）
  recordDisconnects(job) {
    const sockets = this.socketIds(job.exclude);
    let left = false;
    for (const p of this.st.players) {
      if (p.isAI || !p.seen) continue;
      if (sockets.has(p.id)) { if (p.leftAt != null) p.leftAt = null; }
      else if (p.leftAt == null) { p.leftAt = job.now; left = true; }
    }
    if (left && sockets.size === 0) this.st.lastActive = job.now; // 最後の人が切断した時刻
  }

  // ホストの引き継ぎと、そろったら段階を進める
  housekeeping(job) {
    const st = this.st;
    const sockets = this.socketIds(job.exclude);
    if (hostTransferDue(st, sockets, job.now, this.timing)) pickHost(st, sockets, null);
    advanceIfReady(st, job.now, waitingFor(st, sockets, job.now, this.timing), this.timing);
  }

  async persist() {
    await this.ctx.storage.put("st", this.st);
    this.dirty = false;
    this.deferredAt = null;
  }

  // 保存する。この1分の保存が ROOM_SAVES_PER_MIN 回に達していたら、保存せずに窓の終わりへ後回しにする
  // （状態はメモリにあり、配信もする。後回しの保存は alarm() と deferTimer が行う）
  async save(now) {
    if (now - this.saves.at >= 60000) this.saves = { at: now, n: 0 };
    if (this.saves.n >= ROOM_SAVES_PER_MIN) {
      this.dirty = true;
      this.deferredAt = this.saves.at + 60000;
      if (!this.deferTimer) {
        this.deferTimer = setTimeout(() => {
          this.deferTimer = null;
          this.run(job => { job.flush = true; });
        }, Math.max(0, this.deferredAt - now));
      }
      return;
    }
    this.saves.n += 1;
    await this.persist();
  }

  // 下書きは、draftFlushMs の間に届いたものをまとめて1回で保存する
  markDirty() {
    this.dirty = true;
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.run(job => { job.flush = true; });
    }, this.timing.draftFlushMs);
  }

  async deleteRoom() {
    await this.ctx.storage.deleteAll();
    this.st = null;
    this.alarmAt = null;
    this.dirty = false;
    this.deferredAt = null;
    for (const { ws } of this.openSockets()) closeWs(ws, 4004, "room gone");
  }

  // 次に起きる時刻：締め切り・切断の猶予の終わり・ホストの引き継ぎ・誰もいない部屋を消す時刻・やり直し のうち一番早いもの
  nextAlarm(now, exclude) {
    const st = this.st;
    const t = this.timing;
    const sockets = this.socketIds(exclude);
    const times = [];
    if (this.maintenance) {
      if (sockets.size === 0) times.push(st.lastActive + t.idleCloseMs); // 停止モードでは片付けだけ
    } else if (IN_GAME.includes(st.status) && st.deadline && !nobodyCame(st)) {
      times.push(st.deadline);
      for (const p of st.players) {
        if (p.isAI || !p.seen || sockets.has(p.id) || p.leftAt == null) continue;
        const end = p.leftAt + t.graceMs;
        if (end > now && end < st.deadline) times.push(end);
      }
    }
    const away = hostAwaySince(st, sockets);
    if (!this.maintenance && away !== null && sockets.size > 0) times.push(Math.max(now, away + t.hostGraceMs));
    if (!this.maintenance && sockets.size === 0) times.push(st.lastActive + t.idleCloseMs);
    if (this.dirty && this.deferredAt !== null) times.push(this.deferredAt); // 後回しにした保存
    let next = times.length ? Math.min(...times) : null;
    // 処理に失敗している間は間を空けてやり直す（過ぎた締め切りのまま、すぐ鳴り続けないように。
    // 例外は step() で受け止めるので、Cloudflare のアラームの自動の再試行は効かない）
    if (this.failures > 0) next = Math.max(next ?? 0, now + t.retryMs * 2 ** Math.min(this.failures - 1, 8));
    return next;
  }

  // アラームの時刻が変わるときだけ設定する。要らなくなったアラームは消さずに残す（鳴っても何も変わらない。消すのも書き込みになる）
  async syncAlarm(now, exclude) {
    const next = this.nextAlarm(now, exclude);
    if (next === null || next === this.alarmAt) return;
    await this.ctx.storage.setAlarm(next);
    this.alarmAt = next;
  }

  // 成功したとき（失敗したときは onFail の分だけ）実行する副作用
  applyEffects(effects) {
    for (const e of effects) {
      if (e.kind === "send") { sendJson(e.ws, e.data); continue; }
      if (e.kind !== "close") continue;
      const targets = e.ws ? [e.ws] : this.openSockets().filter(x => x.a.pid === e.pid).map(x => x.ws);
      for (const ws of targets) {
        if (e.message) sendJson(ws, { type: "error", fatal: true, message: e.message });
        if (e.replaced) { try { ws.serializeAttachment({ replaced: true }); } catch (err) { /* noop */ } }
        closeWs(ws, e.code, e.reason);
      }
    }
  }

  // 各人へ state を配る。viewFor の例外（不具合）と送信の失敗（切断済み）は分けて扱う
  broadcast(exclude) {
    if (!this.st) return;
    const now = Date.now();
    const list = this.openSockets(exclude).filter(x => x.a.pid && !x.a.replaced);
    const connected = new Set(list.map(x => x.a.pid));
    for (const { ws, a } of list) {
      let text;
      try { text = JSON.stringify(viewFor(this.st, a.pid, connected, now, this.timing)); }
      catch (e) { console.error("room " + this.st.code + ": viewFor で例外", e && e.stack ? e.stack : e); continue; }
      try { ws.send(text); } catch (e) { /* 切断済み */ }
    }
  }

  // ---------------------------------------------------------------------------
  // HTTP（index.js と rooms.js から）
  // ---------------------------------------------------------------------------
  async fetch(request) {
    const url = new URL(request.url);
    if (this.maintenance) return maintenanceResponse();

    if (url.pathname === "/init" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const job = await this.run(job => this.init(job, body));
      if (job.failed) {
        return job.capacity
          ? Response.json({ ok: false, error: "capacity" }, { status: 503 })
          : Response.json({ ok: false, error: "internal" }, { status: 500 });
      }
      return job.response;
    }

    if (url.pathname === "/info") {
      if (!this.st) return Response.json({ exists: false }, { status: 404 });
      return Response.json({ exists: true, status: this.st.status, players: this.st.players.length, max: MAX_PLAYERS });
    }

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
      if (!this.st) return Response.json({ error: "not found" }, { status: 404 });
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ at: Date.now() }); // pid はまだ無い（hello を待つ）
      // タイマーが残っている間は Durable Object がハイバネーションしないので、時間どおりに閉じられる
      setTimeout(() => {
        const a = server.deserializeAttachment() || {};
        if (!a.pid && !a.replaced && server.readyState === OPEN) closeWs(server, 4408, "hello timeout");
      }, this.timing.helloTimeoutMs);
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("not found", { status: 404 });
  }

  // 部屋を作る（index.js の「部屋を立てる」と、matchmaker.js の「ランダムマッチ」から。rooms.js を通る）
  init(job, body) {
    if (this.st) { job.response = Response.json({ ok: false, error: "exists" }, { status: 409 }); return; }
    if (!body || typeof body !== "object" || !isRoomCode(body.code) || (body.mode !== "room" && body.mode !== "match")) {
      job.response = Response.json({ ok: false, error: "bad request" }, { status: 400 });
      return;
    }
    const st = createRoom({ code: body.code, mode: body.mode, now: job.now });
    const players = Array.isArray(body.players) ? body.players.slice(0, MAX_PLAYERS) : [];
    for (const p of players) addPlayer(st, { name: p && p.name, token: p && p.token, isAI: false });
    const cpu = Math.min(MAX_PLAYERS - st.players.length, Math.max(0, Math.floor(Number(body.cpu) || 0)));
    for (let i = 0; i < cpu; i++) addPlayer(st, { isAI: true });
    if (st.mode === "match") startCustom(st, job.now, this.timing); // ランダムマッチは集まった時点で自作カードの入力へ
    this.st = st;
    job.response = Response.json({ ok: true });
  }

  // ---------------------------------------------------------------------------
  // WebSocket
  // ---------------------------------------------------------------------------
  // 送る回数が多すぎるか。hello の後は参加者ごと（つなぎ直しても数え直さない）、hello の前は接続ごとに数える
  tooMany(ws, a) {
    if (!a.pid) {
      const n = (this.preHello.get(ws) || 0) + 1;
      this.preHello.set(ws, n);
      return n > PRE_HELLO_MAX_MSGS;
    }
    const now = Date.now();
    let r = this.rates.get(a.pid);
    if (!r) {
      if (this.rates.size > MAX_PLAYERS * 8) this.rates.clear();
      r = { sec: now, ns: 0, min: now, nm: 0 };
      this.rates.set(a.pid, r);
    }
    if (now - r.sec >= 1000) { r.sec = now; r.ns = 0; }
    if (now - r.min >= 60000) { r.min = now; r.nm = 0; }
    r.ns += 1;
    r.nm += 1;
    return r.ns > MSG_PER_SEC || r.nm > MSG_PER_MIN;
  }

  async webSocketMessage(ws, raw) {
    if (this.maintenance) { await this.maintenanceSweep(); return; }
    const a = ws.deserializeAttachment() || {};
    if (a.replaced) return; // 別の接続に置き換えた古い接続からのものは読まない
    if (this.tooMany(ws, a)) { closeWs(ws, 4008, "too many messages"); return; }
    if (typeof raw !== "string") return;
    if (raw.length > MAX_MSG_CHARS) { closeWs(ws, 4009, "too large"); return; }
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.type !== "string") return;
    if (!a.pid) {
      if (msg.type === "hello") await this.run(job => this.hello(job, ws, msg));
      return; // hello の前のメッセージは読まない
    }
    if (!isKnownMessage(msg.type)) return;
    await this.run(job => this.message(job, ws, a.pid, msg));
  }

  // hello：合言葉が合えばその参加者としてつなぎ直し、合わなければ新しい参加者として入れる（入れなければ理由を送って閉じる）
  async hello(job, ws, msg) {
    const st = this.st;
    if (!st) { job.effects.push({ kind: "close", ws, code: 4004, reason: "room gone" }); return; }
    job.onFail = () => ({ kind: "close", ws, code: 1011, reason: "internal error" });
    const reject = (code, reason, message) => { job.effects.push({ kind: "close", ws, code, reason, message }); };
    const token = typeof msg.token === "string" && msg.token.length <= 100 ? msg.token : "";
    let me = token ? st.players.find(p => !p.isAI && p.token === token) : null;
    if (!me) {
      if (token && isBanned(st, await sha256Hex(token))) return reject(4003, "kicked", "ホストにこの部屋から外されています");
      if (st.locked) return reject(LOCKED_CLOSE, "locked", LOCKED_MESSAGE);
      if (st.mode !== "room" || st.status !== "lobby") return reject(4000, "rejected", "この部屋はすでに対戦中です");
      if (st.players.length >= MAX_PLAYERS) return reject(4000, "rejected", "この部屋は満員です（" + MAX_PLAYERS + "人まで）");
      me = addPlayer(st, { name: msg.name, isAI: false });
    }
    // 誰も来ないまま締め切りを過ぎて止めていたランダムマッチの部屋：来た人のために、いまの段階の締め切りを付け直す
    if (nobodyCame(st) && IN_GAME.includes(st.status) && st.deadline && job.now >= st.deadline) {
      st.deadline = job.now + phaseMs(st, this.timing);
    }
    // 同じ人の古い接続は閉じる（タブを2つ開いた場合など）
    for (const { ws: other, a } of this.openSockets(ws)) {
      if (a.pid === me.id) job.effects.push({ kind: "close", ws: other, code: 4001, reason: "replaced", replaced: true });
    }
    ws.serializeAttachment({ pid: me.id });
    me.seen = true;
    me.leftAt = null;
    // ホストの引き継ぎは、入ってきた人がいても hostGraceMs（30秒）を待つ（step() の housekeeping() が hostTransferDue() で行う）。
    // 入り直しを繰り返してホストを横取りできないように、ここではその場で移さない
    job.effects.push({ kind: "send", ws, data: { type: "joined", pid: me.id, token: me.token, code: st.code } });
    job.broadcast = true; // 状態が変わらなくても、つないだ人へは必ず state を送る
  }

  async message(job, ws, pid, msg) {
    const st = this.st;
    if (!st) { job.effects.push({ kind: "close", ws, code: 4004, reason: "room gone" }); return; }
    const me = st.players.find(p => p.id === pid);
    if (!me) { job.effects.push({ kind: "close", ws, code: 4002, reason: "removed" }); return; }
    job.onFail = capacity => ({ kind: "send", ws, data: { type: "error", message: capacity ? MSG_BUSY : MSG_FAILED } });
    const sockets = this.socketIds();
    const ctx = {
      st, me, pid, now: job.now, timing: this.timing, sockets,
      waiting: () => waitingFor(st, sockets, job.now, this.timing),
      effects: job.effects,
      quiet: false
    };
    const err = await handleMessage(ctx, msg);
    job.quiet = ctx.quiet;
    if (err) job.effects.push({ kind: "send", ws, data: { type: "error", message: err } });
  }

  async webSocketClose(ws) {
    closeWs(ws, 1000, "bye");
    if (this.maintenance) { await this.maintenanceSweep(); return; }
    const a = ws.deserializeAttachment() || {};
    if (!a.pid || a.replaced) return; // hello の前・入れなかった・置き換えた接続は、何も変えない（保存も配信もしない）
    await this.run(() => {}, { exclude: ws }); // 切断の記録・猶予のアラーム・ほかの人への配信は step() が行う
  }

  async webSocketError(ws) { await this.webSocketClose(ws); }

  // 停止モード：つながっている全員に理由を送って 4010 で閉じ、その切断を記録する（そこから20分で片付ける）。
  // 閉じるのは保存より前に直接行う（保存に失敗しても閉じる）。誰もいないまま20分たっていれば部屋を消す
  maintenanceSweep() {
    return this.run(job => this.sweepForMaintenance(job));
  }
  sweepForMaintenance(job) {
    for (const { ws } of this.openSockets()) closeForMaintenance(ws);
    if (!this.st) return;
    this.recordDisconnects(job);
    if (this.socketIds().size === 0 && job.now >= this.st.lastActive + this.timing.idleCloseMs) job.deleteRoom = true;
  }

  async alarm() {
    this.alarmAt = null; // 鳴ったアラームはもう残っていない
    await this.run(job => {
      job.flush = true; // 後回しにした保存があれば、ここで保存する
      const st = this.st;
      if (this.maintenance) { this.sweepForMaintenance(job); return; }
      if (!st) return;
      if (this.socketIds().size === 0 && job.now >= st.lastActive + this.timing.idleCloseMs) { job.deleteRoom = true; return; }
      if (!nobodyCame(st)) onDeadline(st, job.now, this.timing);
    });
  }
}
