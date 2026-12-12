// 部屋（core/src/room.js）の入室・保存の制限と、稼働確認（core/src/index.js の /api/health）の単体試験。
//   ・鍵（st.locked）がかかっている部屋：新しい人の hello は 4005 で閉じ、合言葉で戻る人は入れる
//   ・入室でホストを横取りしない（ホストの切断から hostGraceMs たつまでは移さない）
//   ・保存は部屋ごとに1分 ROOM_SAVES_PER_MIN 回まで。超えた分はアラーム（とタイマー）でまとめて保存し、状態を失わない
//   ・/api/health は Durable Object を呼ばない
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadDO, fakeSocket, SRC } from "./helpers/load-do.js";
import { createRoom, addPlayer } from "../core/src/phases.js";
import { TIMING, ROOM_SAVES_PER_MIN } from "../core/src/limits.js";

function fakeCtx(st, sockets) {
  const calls = { put: 0, setAlarm: [], saved: null };
  return {
    calls,
    setWebSocketAutoResponse() {},
    blockConcurrencyWhile: fn => fn(),
    getWebSockets: () => sockets,
    acceptWebSocket() {},
    storage: {
      get: async () => st,
      getAlarm: async () => null,
      put: async (k, v) => { calls.put++; calls.saved = JSON.parse(JSON.stringify(v)); },
      setAlarm: async t => { calls.setAlarm.push(t); },
      deleteAll: async () => {}
    }
  };
}
const settle = () => new Promise(r => setTimeout(r, 20));

function lobby() {
  const st = createRoom({ code: "ABCDE", mode: "room", now: Date.now() });
  const host = addPlayer(st, { name: "ホスト" });
  const b = addPlayer(st, { name: "B" });
  host.seen = b.seen = true;
  return { st, host, b };
}

test("鍵：鍵のかかった部屋に新しい人が hello を送ると、理由を送って 4005 で閉じる。合言葉で戻る人は入れる", async () => {
  const { GameRoom } = await loadDO("room.js");
  const { st, host, b } = lobby();
  st.locked = true;
  b.leftAt = Date.now() - 1000; // B は切断中（あとで合言葉で戻る）
  const wh = fakeSocket({ pid: host.id });
  const newcomer = fakeSocket({ at: Date.now() });
  const back = fakeSocket({ at: Date.now() });
  const sockets = [wh, newcomer, back];
  const ctx = fakeCtx(st, sockets);
  const room = new GameRoom(ctx, {});
  await settle();
  await room.webSocketMessage(newcomer, JSON.stringify({ type: "hello", name: "新しい人" }));
  assert.equal(newcomer.closedWith, 4005);
  assert.deepEqual(newcomer.sent, [{ type: "error", fatal: true, message: "この部屋には、いま新しい人は入れません（ホストが鍵をかけています）" }]);
  assert.equal(room.st.players.length, 2, "入れていない");
  assert.equal(ctx.calls.put, 0, "断ったときは保存しない");
  // 合言葉で戻る人（B）は入れる
  await room.webSocketMessage(back, JSON.stringify({ type: "hello", token: b.token }));
  assert.equal(back.closedWith, null);
  assert.equal(back.sent[0].type, "joined");
  const state = back.sent.find(m => m.type === "state");
  assert.equal(state.locked, true, "state に locked が入る");
  // 鍵を外せば入れる
  room.st.locked = false;
  const later = fakeSocket({ at: Date.now() });
  sockets.push(later);
  await room.webSocketMessage(later, JSON.stringify({ type: "hello", name: "あとの人" }));
  assert.equal(later.closedWith, null);
  assert.equal(room.st.players.length, 3);
});

test("横取り：ホストが切断して間もない部屋に新しい人が入っても、ホストを移さない。hostGraceMs たてば移す", async () => {
  const { GameRoom } = await loadDO("room.js");
  const { st, host, b } = lobby();
  host.leftAt = Date.now() - 1000; // ホストのスマホが一瞬バックグラウンドへ
  const wb = fakeSocket({ pid: b.id });
  const newcomer = fakeSocket({ at: Date.now() });
  const ctx = fakeCtx(st, [wb, newcomer]);
  const room = new GameRoom(ctx, {});
  await settle();
  await room.webSocketMessage(newcomer, JSON.stringify({ type: "hello", name: "新しい人" }));
  assert.equal(newcomer.sent[0].type, "joined");
  assert.equal(room.st.hostId, host.id, "30秒たつまではホストのまま");
  room.st.players.find(p => p.id === host.id).leftAt = Date.now() - TIMING.hostGraceMs;
  await room.alarm();
  assert.equal(room.st.hostId, b.id, "hostGraceMs たてば、つながっている人（入った順）へ移す");
});

test("保存の上限：1分に ROOM_SAVES_PER_MIN 回を超えた分はその場で保存せず、アラームでまとめて保存する（状態は失わない）", async () => {
  const { GameRoom } = await loadDO("room.js");
  const { st, host, b } = lobby();
  const wh = fakeSocket({ pid: host.id }), wb = fakeSocket({ pid: b.id });
  const ctx = fakeCtx(st, [wh, wb]);
  const room = new GameRoom(ctx, {});
  await settle();
  const t0 = Date.now();
  // 状態が変わる処理を、1分の上限より多く続ける
  let on = false;
  for (let i = 0; i < ROOM_SAVES_PER_MIN + 5; i++) {
    on = !on;
    await room.run(() => { room.st.locked = on; }); // 送る回数の上限（4008）を避けて、step() を直接通す
  }
  try {
    assert.equal(ctx.calls.put, ROOM_SAVES_PER_MIN, "上限までは保存する");
    assert.equal(room.dirty, true, "超えた分は保存していない変更として残る");
    assert.equal(room.st.locked, on, "メモリの状態は最新");
    const due = room.deferredAt;
    assert.ok(due >= t0 + 60000 - 50 && due <= t0 + 60000 + 1000, "窓の終わりに保存する");
    assert.equal(ctx.calls.setAlarm.at(-1), due, "アラームを窓の終わりに付ける");
    assert.ok(room.deferTimer, "それまでタイマーを残す（ハイバネーションで状態を失わない）");
    // 窓が終わってアラームが鳴ったら、まとめて1回保存する
    room.saves.at -= 60000;
    await room.alarm();
    assert.equal(ctx.calls.put, ROOM_SAVES_PER_MIN + 1);
    assert.equal(room.dirty, false);
    assert.equal(ctx.calls.saved.locked, on, "最後の状態が保存されている");
    assert.equal(room.deferredAt, null);
  } finally {
    clearTimeout(room.deferTimer);
  }
});

test("/api/health は Durable Object を呼ばずに返し、IP ごとの回数制限（429 rate）をかける", async () => {
  // index.js を node で読む：Durable Object のクラスの re-export だけ外す（cloudflare:workers を読まないため）
  const source = fs.readFileSync(path.join(SRC, "index.js"), "utf8")
    .replace(/^export \{ \w+ \} from "\.\/(room|matchmaker|board)\.js";$/gm, "")
    .replaceAll('from "./', 'from "' + pathToFileURL(SRC).href + "/");
  const { default: worker } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
  const boom = { get() { throw new Error("Durable Object を呼んだ"); }, idFromName() { throw new Error("Durable Object を呼んだ"); } };
  let allowed = true;
  const env = { MATCH: boom, ROOMS: boom, BOARD: boom, MAINTENANCE: "0", RL_HEALTH: { limit: async () => ({ success: allowed }) } };
  const req = () => new Request("https://example.test/api/health", { headers: { "CF-Connecting-IP": "203.0.113.1" } });
  const ok = await worker.fetch(req(), env);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).ok, true);
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), "*");
  allowed = false;
  const limited = await worker.fetch(req(), env);
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { ok: false, error: "rate" });
  const maint = await worker.fetch(req(), { ...env, MAINTENANCE: "1" });
  assert.equal(maint.status, 503, "停止モードは env だけで分かる");
});
