// 結合試験 ⑪：対戦の途中でサーバーが落ちても、状態とアラーム（締め切り）が戻ること。
// 再起動に数秒かかるので、この試験だけ「選ぶ」段階を長くする。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, newRoom, join, api, sleep } from "./server.js";

const SELECT_MS = 15000;
let srv;
before(async () => { srv = await startServer({ timing: { selectMs: SELECT_MS } }); });
after(async () => { if (srv) await srv.cleanup(); });

async function soloGameAtSelect(name) {
  const code = await newRoom();
  const a = await join(code, { name });
  a.send({ type: "addCpu" });
  await a.waitFor(s => s.players.length === 2);
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  a.send({ type: "custom", cards: [{ kind: "flaw", text: name + "の短所" }] });
  const s = await a.waitFor(x => x.status === "select");
  return { code, a, s, at: Date.now() };
}

test("⑪ 対戦の途中で再起動しても、同じ段階・同じ手札に戻り、締め切りのアラームも残る", async () => {
  const x = await soloGameAtSelect("X"); // 再起動のあとすぐつなぎ直す部屋
  const y = await soloGameAtSelect("Y"); // 誰もつながらないまま締め切りを待つ部屋
  await srv.restart();
  const x2 = await join(x.code, { name: "X", token: x.a.token });
  assert.equal(x2.pid, x.a.pid);
  const s = x2.last();
  assert.equal(s.status, "select");
  assert.equal(s.round, 1);
  assert.equal(s.flaws.visible, "Xの短所");
  assert.equal(s.deadline, x.s.deadline, "締め切りも同じ");
  assert.deepEqual(s.you.hand, x.s.you.hand);
  // y：誰もつながっていなくても、締め切りのアラームで投票へ進む
  const wait = y.s.deadline - y.s.now - (Date.now() - y.at) + 2500;
  if (wait > 0) await sleep(wait);
  const info = await api("/api/rooms/" + y.code);
  assert.equal(info.status, 200);
  assert.notEqual(info.body.status, "select", "締め切りのアラームが再起動のあとも動いた");
  x2.close();
});
