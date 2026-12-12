// 結合試験 ⑧：ストレージへの書き込み（無料枠は1日10万行）を、意味のないところで増やさないこと。
// 書き込みの回数は wrangler dev の観測の口で数える（put・setAlarm・deleteAll・delete・deleteAlarm）。
// 観測の口は Durable Object ごとに分けて数えられないので、ほかの部屋のアラーム（片付け・締め切り）が混ざらないよう、
// 試験ごとに新しいサーバーを立てる（it() が立てて、終わったら止めて消す）。
import test from "node:test";
import assert from "node:assert/strict";
import { startServer, newRoom, join, connect, match, api, sleep, obsClear, obsCount, writes, uncaught, TIMING } from "./server.js";

let srv;
function it(name, fn) {
  test(name, async () => {
    srv = await startServer();
    try { await fn(); } finally { await srv.cleanup(); srv = null; }
  });
}

// 観測の口に記録が届くまで1秒ほどかかるので、終わってから settleMs 待って数える
async function measure(fn, settleMs = 2000) {
  await sleep(300);
  await obsClear();
  await fn();
  await sleep(settleMs);
  const c = await obsCount();
  return { n: writes(c), detail: c };
}

it("⑧ 何も変えないメッセージは書き込まない（保存もアラームもしない）", async () => {
  const code = await newRoom();
  const a = await join(code, { name: "A" });
  const b = await join(code, { name: "B" });
  await a.waitFor(s => s.players.length === 2);
  const states = a.states.length;
  const r = await measure(async () => {
    const noops = [
      [a, { type: "ready" }],                          // ロビーでは読まない
      [a, { type: "rename", name: "A" }],              // 同じ名前
      [a, { type: "settings", rule: "normal" }],       // 同じ設定
      [a, { type: "settings", rule: "constructor" }],  // 決まった値以外
      [b, { type: "settings", rule: "blackjack" }],    // ホストでない → エラーだけ
      [b, { type: "start" }],                          // ホストでない → エラーだけ
      [b, { type: "kick", pid: a.pid }],               // ホストでない → エラーだけ
      [a, { type: "kick", pid: a.pid }],               // 自分は外せない
      [a, { type: "vote", target: b.pid }],            // 段階違い
      [a, { type: "select", indices: [0] }],           // 段階違い
      [a, { type: "custom", cards: [] }],              // 段階違い
      [a, { type: "draft", cards: [] }],               // ロビーの下書きは読まない
      [a, { type: "nope" }],
      [a, "null"],
      [a, "{\"type\":\"hello\",\"name\":\"again\"}"]   // 2通目の hello
    ];
    for (const [c, m] of noops) { c.send(m); await sleep(120); }
  });
  assert.equal(r.n, 0, JSON.stringify(r.detail));
  assert.equal(a.states.length, states, "配信もしない");
  assert.ok(b.errors.length >= 3);
  a.close(); b.close();
});

it("⑧ 入れなかった接続（満員）・hello の来ない接続・hello の前のメッセージは書き込まない", async () => {
  const full = await newRoom();
  const members = [];
  for (let i = 0; i < 4; i++) members.push(await join(full, { name: "F" + i }));
  const r = await measure(async () => {
    const tries = [];
    for (let i = 0; i < 3; i++) {
      const x = connect(`/api/rooms/${full}/ws`, "full" + i);
      await x.open;
      x.send({ type: "start" }); // hello の前のメッセージ
      x.send({ type: "hello", name: "X" });
      tries.push(x);
    }
    const silent = connect(`/api/rooms/${full}/ws`, "silent"); // hello を送らない
    await silent.open;
    await Promise.all(tries.map(t => t.waitClose()));
    for (const t of tries) assert.equal(t.closed.code, 4000);
    await sleep(TIMING.helloTimeoutMs + 300); // サーバーが hello の待ちで閉じる
  });
  assert.equal(r.n, 0, JSON.stringify(r.detail));
  members.forEach(m => m.close());
});

it("⑧ 対戦中の部屋に入れなかった接続は書き込まない", async () => {
  const started = await newRoom();
  const s1 = await join(started, { name: "S1" });
  s1.send({ type: "addCpu" });
  await s1.waitFor(s => s.players.length === 2);
  s1.send({ type: "start" });
  await s1.waitFor(s => s.status === "custom");
  // 自作カードの締め切り（customMs）のアラームが混ざらないうちに測る
  const r = await measure(async () => {
    const tries = [];
    for (let i = 0; i < 3; i++) {
      const y = connect(`/api/rooms/${started}/ws`, "late" + i);
      await y.open;
      y.send({ type: "hello", name: "Y" });
      tries.push(y);
    }
    await Promise.all(tries.map(t => t.waitClose()));
    for (const t of tries) assert.equal(t.closed.code, 4000);
  }, 1500);
  assert.ok(Date.now() < s1.last().deadline - 200 + (Date.now() - s1.last().now), "締め切りの前に測り終えた");
  assert.equal(r.n, 0, JSON.stringify(r.detail));
  s1.close();
});

it("⑧ 送りすぎは 4008 で閉じる（hello の前も後も）", async () => {
  const code = await newRoom();
  const a = await join(code, { name: "A" });
  for (let i = 0; i < 12; i++) a.send({ type: "ready" });
  const pre = connect(`/api/rooms/${code}/ws`, "pre");
  await pre.open;
  for (let i = 0; i < 8; i++) pre.send({ type: "ready" });
  const [ca, cp] = await Promise.all([a.waitClose(), pre.waitClose()]);
  assert.equal(ca.code, 4008);
  assert.equal(cp.code, 4008);
});

it("⑧ 下書きはまとめて1回で保存し、配信しない", async () => {
  const code = await newRoom();
  const a = await join(code, { name: "A" });
  const b = await join(code, { name: "B" });
  a.send({ type: "start" });
  await Promise.all([a, b].map(c => c.waitFor(s => s.status === "custom")));
  const n = b.states.length;
  const r = await measure(async () => {
    for (let i = 0; i < 5; i++) a.send({ type: "draft", cards: [{ kind: "strength", text: "下書き" + i }] });
  }, TIMING.draftFlushMs + 2000);
  assert.equal(r.detail.durable_object_storage_put || 0, 1, JSON.stringify(r.detail));
  assert.equal(r.n, 1, JSON.stringify(r.detail));
  assert.equal(b.states.length, n, "ほかの人へは配らない");
  a.close(); b.close();
});

let ghostCode = null;
it("⑧ 誰も来なかったランダムマッチの部屋は、作る・片付けるだけ（締め切りで進めない）", async () => {
  const mark = srv.log().length;
  const r = await measure(async () => {
    const m = await match("ghost");
    const got = await m.waitMsg(x => x.type === "matched", TIMING.soloWaitMs + 8000);
    assert.ok(got.code);
    ghostCode = got.code;
    // 部屋にはつながない。締め切り（customMs）と片付け（idleCloseMs）を過ぎるまで待つ
    await sleep(Math.max(TIMING.customMs, TIMING.idleCloseMs) + 2500);
  });
  // 待ち合わせのアラーム1・部屋の保存1・部屋のアラーム1・片付け1
  assert.ok(r.n <= 4, JSON.stringify(r.detail));
  console.log("誰も来なかったランダムマッチの部屋の書き込み:", r.n, JSON.stringify(r.detail));
  assert.deepEqual(uncaught(srv, mark), []);
  assert.equal((await api("/api/rooms/" + ghostCode)).status, 404, "片付いている");
});
