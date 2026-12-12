// 結合試験 ②：ランダムマッチ（Matchmaker）に同時に大勢つないでも、組が重ならないこと。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, join, match, sleep, uncaught, TIMING } from "./server.js";

let srv;
before(async () => { srv = await startServer(); });
after(async () => { if (srv) await srv.cleanup(); });

// 受け取った matched を部屋ごとにまとめ、部屋の人間の数と、コードを受け取った人の数を比べる
async function checkRooms(results) {
  const byCode = new Map();
  for (const r of results) {
    if (!byCode.has(r.code)) byCode.set(r.code, []);
    byCode.get(r.code).push(r);
  }
  const rooms = [];
  for (const [code, list] of byCode) {
    const cs = [];
    for (const r of list) cs.push(await join(code, { name: r.name, token: r.token }));
    const st = await cs[0].waitFor(s => s.players.filter(p => !p.isAI).every(p => p.connected), 8000, "all connected");
    const humans = st.players.filter(p => !p.isAI);
    rooms.push({ code, recipients: list.length, humans: humans.length, total: st.players.length });
    assert.equal(new Set(cs.map(c => c.pid)).size, list.length, "合言葉ごとに別の参加者");
    cs.forEach(c => c.close());
  }
  return rooms;
}

test("② 9人が同時につないでも、部屋の人間の数とコードを受け取った人の数が一致し、部屋の数も正しい", async () => {
  const mark = srv.log().length;
  const ms = await Promise.all(Array.from({ length: 9 }, (_, i) => match("同時" + i)));
  const got = await Promise.all(ms.map(m => m.waitMsg(x => x.type === "matched" || (x.type === "error" && x.fatal), TIMING.soloWaitMs + 10000, "matched")));
  assert.ok(got.every(g => g.type === "matched"), JSON.stringify(got));
  const results = got.map((g, i) => ({ code: g.code, token: g.token, name: "同時" + i }));
  assert.equal(new Set(results.map(r => r.token)).size, 9, "合言葉は全員ちがう");
  const rooms = await checkRooms(results);
  rooms.sort((a, b) => b.recipients - a.recipients);
  assert.deepEqual(rooms.map(r => [r.recipients, r.humans]), [[4, 4], [4, 4], [1, 1]], JSON.stringify(rooms));
  assert.deepEqual(rooms.map(r => r.total), [4, 4, 3], "1人の部屋は CPU で3人にそろえる");
  assert.deepEqual(uncaught(srv, mark), []);
});

test("② 待っている間に閉じた人は組に入れない", async () => {
  const [a, b, c] = await Promise.all(["残る1", "残る2", "抜ける"].map(n => match(n)));
  await sleep(200);
  c.close();
  const got = await Promise.all([a, b].map(m => m.waitMsg(x => x.type === "matched", TIMING.pairWaitMs + 8000)));
  assert.equal(got[0].code, got[1].code);
  const rooms = await checkRooms([{ ...got[0], name: "残る1" }, { ...got[1], name: "残る2" }]);
  assert.deepEqual(rooms.map(r => [r.recipients, r.humans, r.total]), [[2, 2, 3]]);
});

test("② 2人なら pairWaitMs、1人なら soloWaitMs 待ってから始める（queue で待ち時間を知らせる）", async () => {
  const t0 = Date.now();
  const solo = await match("ひとり");
  const q = await solo.waitMsg(x => x.type === "queue");
  assert.equal(q.waiting, 1);
  assert.ok(q.startAt - q.now <= TIMING.soloWaitMs && q.startAt - q.now > TIMING.soloWaitMs - 1000);
  const m = await solo.waitMsg(x => x.type === "matched", TIMING.soloWaitMs + 8000);
  assert.ok(Date.now() - t0 >= TIMING.soloWaitMs - 300);
  assert.ok(m.code && m.token);
});

test("② hello の後のメッセージ・大きすぎるメッセージ・送りすぎ", async () => {
  const a = await match("A");
  await a.waitMsg(x => x.type === "queue");
  a.send({ type: "hello", name: "2回目" });
  a.send("null");
  await sleep(200);
  assert.equal(a.closed, null);
  for (let i = 0; i < 12; i++) a.send({ type: "x" });
  assert.equal((await a.waitClose()).code, 4008);
  const b = await match("B");
  b.send("x".repeat(25000));
  assert.equal((await b.waitClose()).code, 4009);
});
