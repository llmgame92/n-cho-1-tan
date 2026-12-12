// ランダムマッチ（core/src/matchmaker.js）の組み分けを、Durable Object なしで確かめる（H4 の再現）。
// matchmaker.js は "cloudflare:workers" を import するので、その1行だけを小さな代わりに差し替えて読み込む。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../core/src");

async function loadMatchmaker() {
  const source = fs.readFileSync(path.join(SRC, "matchmaker.js"), "utf8")
    .replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }")
    .replaceAll('from "./', 'from "' + pathToFileURL(SRC).href + "/");
  globalThis.WebSocketRequestResponsePair ??= class {};
  return (await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"))).Matchmaker;
}

function fakeSocket(name, at) {
  return {
    a: { at, queued: true, name }, readyState: 1, sent: [], closedWith: null,
    deserializeAttachment() { return this.a; },
    serializeAttachment(a) { this.a = a; },
    send(s) { this.sent.push(JSON.parse(s)); },
    close(code) { this.closedWith = code; this.readyState = 3; }
  };
}

// 部屋を作る呼び出しを止めておき、あとでまとめて返す（await の途中で次の組み分けが走る状況を作る）
function setup(sockets) {
  const releases = [];
  let calls = 0;
  const ctx = {
    setWebSocketAutoResponse() {},
    blockConcurrencyWhile: fn => fn(),
    getWebSockets: () => sockets,
    storage: { setAlarm: async () => {}, getAlarm: async () => null }
  };
  const env = {
    ROOMS: {
      idFromName: c => c,
      get: () => ({ fetch: () => { calls++; return new Promise(r => releases.push(() => r(Response.json({ ok: true })))); } })
    }
  };
  return { ctx, env, releases, calls: () => calls };
}

test("H4：組み分けが同時に2回走っても、同じ人で部屋を2つ作らない", async () => {
  const Matchmaker = await loadMatchmaker();
  const now = Date.now();
  const sockets = Array.from({ length: 4 }, (_, i) => fakeSocket("p" + i, now + i));
  const s = setup(sockets);
  const mm = new Matchmaker(s.ctx, s.env);
  const run1 = mm.evaluate(); // 順番待ち（run）を通さずに直接2回呼んでも
  const run2 = mm.evaluate();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(s.calls(), 1, "部屋を作る前に組の全員に印を付けるので、2回目は同じ人を使わない");
  s.releases.forEach(r => r());
  await Promise.all([run1, run2]);
  for (const ws of sockets) assert.equal(ws.sent.filter(m => m.type === "matched").length, 1);
});

test("H4：9人が同時に来たら 4人・4人の2部屋を作り、残りの1人は待たせる。閉じた接続は組に入れない", async () => {
  const Matchmaker = await loadMatchmaker();
  const now = Date.now();
  const sockets = Array.from({ length: 10 }, (_, i) => fakeSocket("p" + i, now + i));
  sockets[3].readyState = 3; // 閉じた接続
  const s = setup(sockets);
  const mm = new Matchmaker(s.ctx, s.env);
  const runs = Array.from({ length: 9 }, () => mm.run(() => mm.evaluate()));
  for (let i = 0; i < 20 && s.releases.length < 2; i++) {
    s.releases.splice(0).forEach(r => r());
    await new Promise(r => setTimeout(r, 5));
  }
  s.releases.splice(0).forEach(r => r());
  await Promise.all(runs);
  assert.equal(s.calls(), 2);
  const matched = sockets.filter(ws => ws.sent.some(m => m.type === "matched"));
  assert.equal(matched.length, 8);
  assert.ok(!matched.includes(sockets[3]), "閉じた接続は組に入れない");
  const codes = new Map();
  for (const ws of matched) { const c = ws.sent.find(m => m.type === "matched").code; codes.set(c, (codes.get(c) || 0) + 1); }
  assert.deepEqual([...codes.values()], [4, 4]);
  const waiting = sockets.filter(ws => ws.readyState === 1 && !ws.a.matched);
  assert.equal(waiting.length, 1);
  assert.equal(waiting[0].sent.at(-1).type, "queue");
});

test("H4：部屋を作れなかったら、組の全員に理由を送って 4000 で閉じ、例外は外へ出さない", async () => {
  const Matchmaker = await loadMatchmaker();
  const now = Date.now();
  const sockets = Array.from({ length: 4 }, (_, i) => fakeSocket("p" + i, now + i));
  const s = setup(sockets);
  s.env.ROOMS.get = () => ({ fetch: async () => { throw new Error("down"); } });
  const mm = new Matchmaker(s.ctx, s.env);
  const orig = console.error; console.error = () => {};
  try { await mm.run(() => mm.evaluate()); } finally { console.error = orig; }
  for (const ws of sockets) {
    assert.equal(ws.closedWith, 4000);
    assert.ok(ws.sent.some(m => m.type === "error" && m.fatal));
  }
});
