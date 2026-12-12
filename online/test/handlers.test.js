// メッセージの種類ごとの処理（core/src/handlers.js）。Durable Object なしで ctx を組んで確かめる。
import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { handleMessage, isKnownMessage } from "../core/src/handlers.js";
import { createRoom, addPlayer, startCustom, waitingFor } from "../core/src/phases.js";
import { sha256Hex } from "../core/src/auth.js";
import { TIMING } from "../core/src/limits.js";

const T0 = 1_700_000_000_000;

function setup(n = 2) {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  const ps = [];
  for (let i = 0; i < n; i++) { const p = addPlayer(st, { name: "人" + i }); p.seen = true; ps.push(p); }
  return { st, ps };
}
function ctxFor(st, pid, sockets) {
  const s = sockets || new Set(st.players.filter(p => !p.isAI).map(p => p.id));
  return {
    st, pid, me: st.players.find(p => p.id === pid), now: T0, timing: TIMING, sockets: s,
    waiting: () => waitingFor(st, s, T0, TIMING), effects: [], quiet: false
  };
}
function deckCode(obj) {
  return "z" + zlib.deflateRawSync(Buffer.from(JSON.stringify(obj))).toString("base64url");
}

test("H1：知らない種類・Object.prototype の名前の種類は読まない", () => {
  for (const t of ["constructor", "__proto__", "toString", "hasOwnProperty", "hello", "", "nope"]) {
    assert.equal(isKnownMessage(t), false, t);
  }
  for (const t of ["rename", "settings", "deck", "addCpu", "kick", "start", "custom", "draft", "select", "vote", "ready", "leave", "lock"]) {
    assert.equal(isKnownMessage(t), true, t);
  }
});

test("ホストだけの操作は、ホスト以外・違う段階ではエラー文を返し、何も変えない", async () => {
  const { st, ps } = setup(2);
  const before = JSON.stringify(st);
  assert.equal(await handleMessage(ctxFor(st, ps[1].id), { type: "settings", rule: "blackjack" }), "設定を変えられるのはホストだけです");
  assert.equal(await handleMessage(ctxFor(st, ps[1].id), { type: "addCpu" }), "CPU を足せるのはホストだけです");
  assert.equal(await handleMessage(ctxFor(st, ps[1].id), { type: "kick", pid: ps[0].id }), "外せるのはホストだけです");
  assert.equal(JSON.stringify(st), before);
  startCustom(st, T0);
  assert.equal(await handleMessage(ctxFor(st, ps[0].id), { type: "settings", rule: "blackjack" }), "設定を変えられるのはホストだけです");
  assert.equal(st.settings.rule, "normal");
});

test("M3：デッキの展開を待つ間に開始された（段階が変わった）ら、デッキを差し替えない", async () => {
  const { st, ps } = setup(2);
  const code = deckCode({ v: 1, f: { a: ["追加の短所"], r: [] }, s: { a: [], r: [] } });
  const ctx = ctxFor(st, ps[0].id);
  const pending = handleMessage(ctx, { type: "deck", code });
  startCustom(st, T0); // 展開の await の間に「開始」が割り込んだ場合
  const err = await pending;
  assert.equal(err, "デッキを変えられるのはロビーにいるホストだけです");
  assert.equal(st.deck, null);
});

test("デッキ：読めるコードなら差し替え、読めなければエラー、null で標準に戻す", async () => {
  const { st, ps } = setup(2);
  const ctx = ctxFor(st, ps[0].id);
  assert.equal(await handleMessage(ctx, { type: "deck", code: deckCode({ v: 1, f: { a: ["追加の短所"], r: [] }, s: { a: [], r: [] } }) }), null);
  assert.ok(st.deck && st.deck.flaws.includes("追加の短所"));
  assert.equal(await handleMessage(ctx, { type: "deck", code: "zzzz" }), "デッキの URL かコードが読めません（コピーし直してください）");
  assert.equal(await handleMessage(ctx, { type: "deck", code: 123 }), "デッキのコードが読めません");
  assert.equal(await handleMessage(ctx, { type: "deck", code: null }), null);
  assert.equal(st.deck, null);
});

test("L12：外すと接続を 4003 で閉じる副作用を返し、合言葉の SHA-256 を覚える", async () => {
  const { st, ps } = setup(3);
  const token = ps[1].token;
  const ctx = ctxFor(st, ps[0].id);
  assert.equal(await handleMessage(ctx, { type: "kick", pid: ps[1].id }), null);
  assert.ok(!st.players.some(p => p.id === ps[1].id));
  assert.deepEqual(ctx.effects, [{ kind: "close", pid: ps[1].id, code: 4003, reason: "kicked", message: "ホストが部屋から外しました" }]);
  assert.deepEqual(st.banned, [await sha256Hex(token)]);
  assert.ok(!JSON.stringify(st.banned).includes(token), "合言葉そのものは覚えない");
  // 自分・知らない相手・文字列でない pid は何もしない
  for (const pid of [ps[0].id, "p-unknown", { toString: () => ps[2].id }, null]) {
    assert.equal(await handleMessage(ctxFor(st, ps[0].id), { type: "kick", pid }), null);
  }
  assert.equal(st.players.length, 2);
});

test("M2：ホストが切断して hostGraceMs たっていれば、開始を押した人へその場でホストを移して開始する", async () => {
  const { st, ps } = setup(3);
  st.players[0].leftAt = T0 - TIMING.hostGraceMs;
  const sockets = new Set([ps[1].id, ps[2].id]);
  const err = await handleMessage(ctxFor(st, ps[2].id, sockets), { type: "start" });
  assert.equal(err, null);
  assert.equal(st.hostId, ps[2].id);
  assert.equal(st.status, "custom");
});

test("横取り：ホストが切断して間もない（hostGraceMs 未満）なら、開始・もう一度でホストを移さない", async () => {
  const { st, ps } = setup(3);
  st.players[0].leftAt = T0 - TIMING.hostGraceMs + 1;
  const sockets = new Set([ps[1].id, ps[2].id]);
  assert.equal(await handleMessage(ctxFor(st, ps[2].id, sockets), { type: "start" }), "開始できるのはホストだけです");
  assert.equal(st.hostId, ps[0].id);
  assert.equal(st.status, "lobby");
  st.status = "final";
  assert.equal(await handleMessage(ctxFor(st, ps[2].id, sockets), { type: "start" }), "開始できるのはホストだけです");
  assert.equal(st.hostId, ps[0].id);
  assert.equal(st.status, "final");
});

test("横取り：引き継いだ「開始」が失敗したら、ホストも元へ戻す（外す操作に使えない）", async () => {
  const { st, ps } = setup(2);
  st.players[0].leftAt = T0 - TIMING.hostGraceMs;
  st.deck = { flaws: ["x"], strengths: ["y"] }; // デッキが足りず、開始は失敗する
  const sockets = new Set([ps[1].id]);
  const err = await handleMessage(ctxFor(st, ps[1].id, sockets), { type: "start" });
  assert.match(err, /デッキが足りません/);
  assert.equal(st.hostId, ps[0].id, "失敗したらホストは元のまま");
  assert.equal(await handleMessage(ctxFor(st, ps[1].id, sockets), { type: "kick", pid: ps[0].id }), "外せるのはホストだけです");
  assert.ok(st.players.some(p => p.id === ps[0].id));
});

test("部屋の鍵：ホストだけが on/off でき、ロビーでも対戦中でも使える。真偽値以外は断る", async () => {
  const { st, ps } = setup(2);
  assert.equal(st.locked, false);
  assert.equal(await handleMessage(ctxFor(st, ps[1].id), { type: "lock", on: true }), "鍵をかけられるのはホストだけです");
  assert.equal(st.locked, false);
  assert.equal(await handleMessage(ctxFor(st, ps[0].id), { type: "lock", on: true }), null);
  assert.equal(st.locked, true);
  startCustom(st, T0);
  assert.equal(await handleMessage(ctxFor(st, ps[0].id), { type: "lock", on: false }), null);
  assert.equal(st.locked, false);
  assert.equal(await handleMessage(ctxFor(st, ps[0].id), { type: "lock", on: "yes" }), "鍵の指定が読めません");
  assert.equal(st.locked, false);
});

test("名前の変更は1人1分に5回まで。超えたら保存せずにエラー文（同じ名前は数えない）", async () => {
  const { st, ps } = setup(2);
  const at = (now) => ({ ...ctxFor(st, ps[0].id), now });
  for (let i = 0; i < 5; i++) assert.equal(await handleMessage(at(T0 + i), { type: "rename", name: "名" + i }), null);
  assert.equal(await handleMessage(at(T0 + 5), { type: "rename", name: "名4" }), null, "同じ名前は何もしない");
  const before = JSON.stringify(st);
  assert.match(await handleMessage(at(T0 + 10), { type: "rename", name: "もう一回" }), /1分に5回まで/);
  assert.equal(JSON.stringify(st), before, "断ったときは何も変えない");
  assert.equal(await handleMessage({ ...ctxFor(st, ps[1].id), now: T0 + 10 }, { type: "rename", name: "別の人" }), null, "人ごとに数える");
  assert.equal(await handleMessage(at(T0 + 60000), { type: "rename", name: "もう一回" }), null, "1分たてば変えられる");
});

test("M2：ホストがつながっていれば、ほかの人の開始は断る", async () => {
  const { st, ps } = setup(2);
  assert.equal(await handleMessage(ctxFor(st, ps[1].id), { type: "start" }), "開始できるのはホストだけです");
  assert.equal(st.hostId, ps[0].id);
  assert.equal(st.status, "lobby");
});

test("M2：対戦中にホストが切断しても、開始の操作ではホストを移さない（段階が違う）", async () => {
  const { st, ps } = setup(2);
  startCustom(st, T0);
  st.players[0].leftAt = T0;
  assert.equal(await handleMessage(ctxFor(st, ps[1].id, new Set([ps[1].id])), { type: "start" }), "開始できるのはホストだけです");
  assert.equal(st.hostId, ps[0].id);
});

test("L16：もう一度（final での start）はロビーへ戻し、前の対戦のものを消す", async () => {
  const { st, ps } = setup(2);
  st.status = "final"; st.round = 3; st.history = [{ round: 1 }]; st.players[0].score = 2; st.players[0].hand = [{ t: "x" }];
  assert.equal(await handleMessage(ctxFor(st, ps[0].id), { type: "start" }), null);
  assert.equal(st.status, "lobby");
  assert.equal(st.round, 0);
  assert.deepEqual(st.history, []);
  assert.equal(st.players[0].score, 0);
  assert.deepEqual(st.players[0].hand, []);
});

test("下書きは quiet（配信しない・保存はまとめて）として扱う", async () => {
  const { st, ps } = setup(2);
  startCustom(st, T0);
  const ctx = ctxFor(st, ps[0].id);
  assert.equal(await handleMessage(ctx, { type: "draft", cards: [{ kind: "flaw", text: "x" }] }), null);
  assert.equal(ctx.quiet, true);
  assert.deepEqual(st.players[0].draft, { cards: [{ kind: "flaw", t: "x" }] });
});

test("抜ける（leave）はロビーだけ。4002 で閉じる副作用を返す", async () => {
  const { st, ps } = setup(2);
  const ctx = ctxFor(st, ps[1].id);
  assert.equal(await handleMessage(ctx, { type: "leave" }), null);
  assert.deepEqual(ctx.effects, [{ kind: "close", pid: ps[1].id, code: 4002, reason: "left" }]);
  const { st: s2, ps: q2 } = setup(2);
  startCustom(s2, T0);
  const c2 = ctxFor(s2, q2[1].id);
  assert.equal(await handleMessage(c2, { type: "leave" }), null);
  assert.deepEqual(c2.effects, []);
  assert.equal(s2.players.length, 2);
});

test("形の違うメッセージ（null の欄・配列・巨大な番号）でも例外にならない", async () => {
  const { st, ps } = setup(2);
  const bad = [
    { type: "settings", rule: null, joker: "yes", selectSec: 1e9 },
    { type: "rename", name: null },
    { type: "rename", name: { toString: () => "x" } },
    { type: "addCpu", extra: [1, 2, 3] },
    { type: "custom", cards: null },
    { type: "select", indices: null },
    { type: "vote", target: ["x"] },
    { type: "draft", cards: "x", indices: { length: 1e9 } }
  ];
  for (const m of bad) await handleMessage(ctxFor(st, ps[0].id), m);
  startCustom(st, T0);
  for (const m of bad) await handleMessage(ctxFor(st, ps[0].id), m);
  await handleMessage(ctxFor(st, ps[0].id), { type: "custom", cards: [null, { kind: "flaw", text: null }, { kind: "__proto__", text: "ok" }, { kind: "flaw", text: "4枚目は読まない" }] });
  assert.deepEqual(st.players[0].custom, [{ kind: "strength", t: "ok" }]);
});
