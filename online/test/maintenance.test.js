// 停止モード（core/src/maintenance.js。環境変数 MAINTENANCE が "1"）の単体試験。
// 本番では、Hibernation API で受けた WebSocket はコードの更新（vars を変えた deploy:core）の後もつながったまま残り、
// 次に届いたメッセージ・切断・アラームを新しいコード（停止モード）が受ける（Cloudflare の Durable Objects の WebSockets の説明。
// 強制の更新では切れる）。手元の wrangler dev は設定を変えると作り直しになり、接続がすべて 1006 で切れるので、
// 4010 の経路は Durable Object を node で読み込んで確かめる。
// 新しい要求が 503 になることは結合試験（integration/maintenance.test.js）で確かめる。
import test from "node:test";
import assert from "node:assert/strict";
import { loadDO, fakeSocket } from "./helpers/load-do.js";
import { isMaintenance, MAINTENANCE_MESSAGE } from "../core/src/maintenance.js";
import { createRoom, addPlayer, startCustom } from "../core/src/phases.js";
import { TIMING } from "../core/src/limits.js";

const ENV = { MAINTENANCE: "1" };

function fakeCtx(st, sockets, { failPut = false } = {}) {
  const calls = { put: 0, setAlarm: [], deleteAll: 0 };
  return {
    calls,
    setWebSocketAutoResponse() {},
    blockConcurrencyWhile: fn => fn(),
    getWebSockets: () => sockets,
    acceptWebSocket() {},
    storage: {
      get: async () => st,
      getAlarm: async () => null,
      put: async () => { calls.put++; if (failPut) throw new Error("boom"); },
      setAlarm: async t => { calls.setAlarm.push(t); },
      deleteAll: async () => { calls.deleteAll++; }
    }
  };
}

function gameInProgress() {
  const st = createRoom({ code: "ABCDE", mode: "room", now: Date.now() });
  const a = addPlayer(st, { name: "A" }), b = addPlayer(st, { name: "B" });
  a.seen = b.seen = true;
  startCustom(st, Date.now());
  return { st, a, b };
}

// 対戦の中身（段階・回・締め切り・手札・提出）が変わっていないか
const game = st => JSON.stringify({ status: st.status, round: st.round, deadline: st.deadline, hostId: st.hostId,
  players: st.players.map(p => ({ id: p.id, hand: p.hand, custom: p.custom, customDone: p.customDone, selected: p.selected, score: p.score })) });

const settle = () => new Promise(r => setTimeout(r, 20));
const MAINT_ERROR = { type: "error", fatal: true, message: MAINTENANCE_MESSAGE };

test("isMaintenance は MAINTENANCE が文字列の \"1\" のときだけ", () => {
  assert.equal(isMaintenance({ MAINTENANCE: "1" }), true);
  for (const v of ["0", "", "true", 1, undefined]) assert.equal(isMaintenance({ MAINTENANCE: v }), false, String(v));
  assert.equal(isMaintenance(undefined), false);
});

test("停止モードの部屋：1人からメッセージが届いたら、その部屋の全員に理由を送って 4010 で閉じ、対戦は進めない", async () => {
  const { GameRoom } = await loadDO("room.js");
  const { st, a, b } = gameInProgress();
  const before = game(st);
  const wa = fakeSocket({ pid: a.id }), wb = fakeSocket({ pid: b.id }), pre = fakeSocket({ at: Date.now() });
  const ctx = fakeCtx(st, [wa, wb, pre]);
  const room = new GameRoom(ctx, ENV);
  await settle();
  const t0 = Date.now();
  await room.webSocketMessage(wa, JSON.stringify({ type: "custom", cards: [] }));
  for (const ws of [wa, wb, pre]) {
    assert.equal(ws.closedWith, 4010);
    assert.deepEqual(ws.sent, [MAINT_ERROR], "理由だけを送る（state は配らない）");
  }
  assert.equal(game(room.st), before, "メッセージは処理しない");
  // 切断を1回の書き込みで記録し、20分後の片付けのアラームだけを付ける
  assert.equal(ctx.calls.put, 1);
  assert.ok(room.st.players.every(p => p.leftAt >= t0));
  assert.ok(room.st.lastActive >= t0);
  assert.deepEqual(ctx.calls.setAlarm, [room.st.lastActive + TIMING.idleCloseMs]);
  assert.equal(ctx.calls.deleteAll, 0);
  // あとから届く切断の知らせでは、もう書き込まない
  await room.webSocketClose(wa);
  await room.webSocketClose(wb);
  assert.equal(ctx.calls.put, 1);
});

test("停止モードの部屋：ロビーで1人が送っても、黙っている人も閉じる（ping は自動応答で部屋を起こさないため）", async () => {
  const { GameRoom } = await loadDO("room.js");
  const st = createRoom({ code: "ABCDE", mode: "room", now: Date.now() });
  const a = addPlayer(st, { name: "A" }), b = addPlayer(st, { name: "B" });
  a.seen = b.seen = true;
  const wa = fakeSocket({ pid: a.id }), wb = fakeSocket({ pid: b.id });
  const room = new GameRoom(fakeCtx(st, [wa, wb]), ENV);
  await settle();
  await room.webSocketMessage(wa, JSON.stringify({ type: "rename", name: "Z" }));
  assert.equal(wa.closedWith, 4010);
  assert.equal(wb.closedWith, 4010);
  assert.equal(room.st.players[0].name, "A", "名前の変更も行わない");
});

test("停止モードの部屋：アラームが鳴ったら全員を 4010 で閉じ、締め切りを過ぎていても対戦は進めない", async () => {
  const { GameRoom } = await loadDO("room.js");
  const { st, a, b } = gameInProgress();
  st.deadline = Date.now() - 1000; // 締め切りを過ぎている
  const before = game(st);
  const sockets = [fakeSocket({ pid: a.id }), fakeSocket({ pid: b.id }), fakeSocket({ at: Date.now() })];
  const ctx = fakeCtx(st, sockets);
  const room = new GameRoom(ctx, ENV);
  await settle();
  await room.alarm();
  for (const ws of sockets) {
    assert.equal(ws.closedWith, 4010);
    assert.deepEqual(ws.sent, [MAINT_ERROR]);
  }
  assert.equal(game(room.st), before);
  assert.deepEqual(ctx.calls.setAlarm, [room.st.lastActive + TIMING.idleCloseMs], "締め切りのアラームは付け直さない");
  assert.equal(ctx.calls.deleteAll, 0, "閉じたばかりの部屋は消さない");
});

test("停止モードの部屋：誰もいないまま20分たっていれば、アラームで部屋を片付ける", async () => {
  const { GameRoom } = await loadDO("room.js");
  const { st } = gameInProgress();
  st.players.forEach(p => { p.leftAt = Date.now() - TIMING.idleCloseMs - 1000; });
  st.lastActive = Date.now() - TIMING.idleCloseMs - 1000;
  const ctx = fakeCtx(st, []);
  const room = new GameRoom(ctx, ENV);
  await settle();
  await room.alarm();
  assert.equal(ctx.calls.deleteAll, 1);
});

test("停止モードの部屋：保存に失敗しても全員を閉じる。やり直しのアラームは間を空ける", async () => {
  const { GameRoom } = await loadDO("room.js");
  const { st, a } = gameInProgress();
  const wa = fakeSocket({ pid: a.id });
  const ctx = fakeCtx(st, [wa], { failPut: true });
  const room = new GameRoom(ctx, ENV);
  await settle();
  const orig = console.error; console.error = () => {};
  const t0 = Date.now();
  try { await room.alarm(); } finally { console.error = orig; }
  assert.equal(wa.closedWith, 4010);
  assert.equal(ctx.calls.setAlarm.length, 1);
  assert.ok(ctx.calls.setAlarm[0] >= t0 + TIMING.retryMs, "すぐには鳴らさない");
});

test("停止モードの部屋：新しい接続・部屋の作成は 503 maintenance", async () => {
  const { GameRoom } = await loadDO("room.js");
  const room = new GameRoom(fakeCtx(null, []), ENV);
  await settle();
  for (const req of [new Request("https://room/ws", { headers: { Upgrade: "websocket" } }), new Request("https://room/init", { method: "POST", body: "{}" })]) {
    const r = await room.fetch(req);
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { ok: false, error: "maintenance" });
  }
});

test("停止モードの待ち合わせ：1人から届いたら待っている全員を 4010 で閉じ、組まない", async () => {
  const { Matchmaker } = await loadDO("matchmaker.js");
  const now = Date.now();
  const sockets = Array.from({ length: 4 }, (_, i) => fakeSocket({ at: now + i, queued: true, name: "p" + i }));
  let created = 0;
  const env = { ...ENV, ROOMS: { idFromName: c => c, get: () => ({ fetch: async () => { created++; return Response.json({ ok: true }); } }) } };
  const ctx = fakeCtx(null, sockets);
  const mm = new Matchmaker(ctx, env);
  await settle();
  // hello の前の1人が送っただけで、待っている全員を閉じる
  const pre = fakeSocket({ at: now, queued: false });
  sockets.push(pre);
  await mm.webSocketMessage(pre, JSON.stringify({ type: "hello", name: "x" }));
  for (const ws of sockets) {
    assert.equal(ws.closedWith, 4010);
    assert.deepEqual(ws.sent, [MAINT_ERROR]);
  }
  await mm.alarm(); // 閉じた後のアラームでは何も送らない
  for (const ws of sockets) assert.equal(ws.sent.length, 1);
  assert.equal(created, 0, "部屋を作らない");
  const r = await mm.fetch(new Request("https://match/ws", { headers: { Upgrade: "websocket" } }));
  assert.equal(r.status, 503);
});
