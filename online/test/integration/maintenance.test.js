// 結合試験：停止モード（環境変数 MAINTENANCE が "1"。docs/PROTOCOL.md「緊急停止」）。
// 試験の中で設定の vars を書き換えて wrangler dev に読み直させる。
// 手元では読み直しでつながっている WebSocket がすべて 1006 で切れる（本番は Hibernation API の接続が更新の後も残る）ので、
// 「つながっている接続に次のメッセージ・切断・アラームで 4010」は単体試験（test/maintenance.test.js）で確かめる。
// ここでは、新しい要求がすべて 503 maintenance になること・切れた人が入り直せないこと・戻したら続きから遊べることを確かめる。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, newRoom, join, connect, match, api, sleep, ADMIN_TOKEN } from "./server.js";

let srv;
before(async () => { srv = await startServer(); });
after(async () => { if (srv) await srv.cleanup(); });

async function waitHealth(status) {
  for (let i = 0; i < 120; i++) {
    const r = await api("/api/health").catch(() => null);
    if (r && r.status === status) return r;
    await sleep(250);
  }
  throw new Error("health が " + status + " になりません");
}

test("停止モード：新しい要求はすべて 503 maintenance・つながっていた人は入り直せない・戻すと続きから遊べる", async () => {
  const code = await newRoom();
  const a = await join(code, { name: "A" });
  a.send({ type: "addCpu" });
  await a.waitFor(s => s.players.length === 2);
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  const m = await match("M");
  await m.waitMsg(x => x.type === "queue");

  srv.setVars({ MAINTENANCE: "1" });
  const h = await waitHealth(503);
  assert.deepEqual(h.body, { ok: false, error: "maintenance" });
  assert.equal(h.headers.get("access-control-allow-origin"), "*", "稼働確認はどこからでも読める");

  // つながっていた接続は切れる（手元では読み直しで 1006。4010 の経路は単体試験）
  const [ca, cm] = await Promise.all([a.waitClose(), m.waitClose()]);
  assert.ok([1006, 4010].includes(ca.code), String(ca.code));
  assert.ok([1006, 4010].includes(cm.code), String(cm.code));

  // 新しい要求はすべて 503 maintenance
  const auth = { Authorization: "Bearer " + ADMIN_TOKEN };
  for (const [p, init] of [
    ["/api/rooms", { method: "POST" }],
    ["/api/rooms/" + code, {}],
    ["/api/rooms/" + code + "/ws", {}],
    ["/api/match", {}],
    ["/api/contact", { method: "POST", body: JSON.stringify({ kind: "bug", message: "x" }) }],
    ["/api/admin/inbox", { headers: auth }],
    ["/api/rooms", { method: "GET" }],
    ["/api/nope", {}]
  ]) {
    const r = await api(p, init);
    assert.equal(r.status, 503, p);
    assert.deepEqual(r.body, { ok: false, error: "maintenance" }, p);
  }
  // WebSocket もつながらない（手順の中で 503 になる）
  const again = connect(`/api/rooms/${code}/ws`, "again");
  const m2 = connect("/api/match", "m2");
  await Promise.all([again.open, m2.open]);
  assert.equal(again.opened, false);
  assert.equal(m2.opened, false);

  // 戻すと、同じ合言葉で続きから遊べる（停止モードの間に部屋を消さない・対戦を進めない）
  srv.setVars({ MAINTENANCE: "0" });
  await waitHealth(200);
  const a2 = await join(code, { name: "A", token: a.token });
  assert.equal(a2.pid, a.pid);
  assert.ok(["custom", "select"].includes(a2.last().status), a2.last().status);
  a2.close();
});
