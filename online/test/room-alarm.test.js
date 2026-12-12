// 部屋（core/src/room.js）のアラームの試験。Durable Object を node で読み込んで確かめる（helpers/load-do.js）。
import test from "node:test";
import assert from "node:assert/strict";
import { loadDO, fakeSocket } from "./helpers/load-do.js";
import { createRoom, addPlayer, startCustom } from "../core/src/phases.js";
import { TIMING } from "../core/src/limits.js";

function fakeCtx(st, sockets, failPut) {
  const calls = { put: 0, setAlarm: [] };
  return {
    calls,
    setWebSocketAutoResponse() {},
    blockConcurrencyWhile: fn => fn(),
    getWebSockets: () => sockets,
    storage: {
      get: async () => st,
      getAlarm: async () => null,
      put: async () => { calls.put++; if (failPut()) throw new Error("boom"); },
      setAlarm: async t => { calls.setAlarm.push(t); },
      deleteAll: async () => {}
    }
  };
}

test("締め切りの処理が失敗し続けても、過ぎた締め切りですぐ鳴り直さず、間を空けてやり直す。直れば進む", async () => {
  const { GameRoom } = await loadDO("room.js");
  const st = createRoom({ code: "ABCDE", mode: "room", now: Date.now() });
  const a = addPlayer(st, { name: "A" }), b = addPlayer(st, { name: "B" });
  a.seen = b.seen = true;
  startCustom(st, Date.now());
  st.deadline = Date.now() - 1000;
  let failing = true;
  const ctx = fakeCtx(st, [fakeSocket({ pid: a.id }), fakeSocket({ pid: b.id })], () => failing);
  const room = new GameRoom(ctx, {});
  await new Promise(r => setTimeout(r, 20));
  const orig = console.error; console.error = () => {};
  try {
    let t0 = Date.now();
    await room.alarm();
    assert.equal(room.st.status, "custom", "失敗したら元に戻す");
    assert.ok(ctx.calls.setAlarm.at(-1) >= t0 + TIMING.retryMs, "1回目の失敗：retryMs 後");
    t0 = Date.now();
    await room.alarm();
    assert.ok(ctx.calls.setAlarm.at(-1) >= t0 + 2 * TIMING.retryMs, "2回目の失敗：倍の間を空ける");
  } finally { console.error = orig; }
  failing = false;
  await room.alarm();
  assert.notEqual(room.st.status, "custom", "直れば締め切りの処理が進む");
});
