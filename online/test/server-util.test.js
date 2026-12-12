// サーバー側の小道具（auth・ratelimit・errors・contact・limits の timingFrom・rooms・cpu）。
import test from "node:test";
import assert from "node:assert/strict";
import { bearerMatches, sha256Hex } from "../core/src/auth.js";
import { allowLocal, allow, BUCKETS } from "../core/src/ratelimit.js";
import { isCapacityError, errorResponse } from "../core/src/errors.js";
import { cleanContact, readCapped } from "../core/src/contact.js";
import { TIMING, timingFrom, IP_CREATE_PER_MIN, ROOM_CODE_RETRIES } from "../core/src/limits.js";
import { createRoomObject } from "../core/src/rooms.js";
import { isRoomCode } from "../core/src/codes.js";
import { cpuJokerText } from "../core/src/cpu.js";

// --- L6：運営者用の合言葉 -------------------------------------------------------------
test("L6：Authorization の比べ方は一致だけを通し、未設定の合言葉では常に通さない", async () => {
  assert.equal(await bearerMatches("Bearer s3cret", "s3cret"), true);
  assert.equal(await bearerMatches("Bearer s3cre", "s3cret"), false);
  assert.equal(await bearerMatches("Bearer s3cretX", "s3cret"), false);
  assert.equal(await bearerMatches("s3cret", "s3cret"), false);
  assert.equal(await bearerMatches(null, "s3cret"), false);
  assert.equal(await bearerMatches("Bearer ", ""), false);
  assert.equal(await bearerMatches("Bearer undefined", undefined), false);
});

test("sha256Hex は 64 文字の16進", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

// --- 回数の制限 ------------------------------------------------------------------------
test("H2：isolate の中の数え方は、60秒に perMin 回まで通し、時間がたてば数え直す", () => {
  const store = new Map();
  for (let i = 0; i < 3; i++) assert.equal(allowLocal(store, "k", 3, 1000), true);
  assert.equal(allowLocal(store, "k", 3, 1000), false);
  assert.equal(allowLocal(store, "other", 3, 1000), true, "鍵ごとに数える");
  assert.equal(allowLocal(store, "k", 3, 61000), true, "60秒たてば数え直す");
});

test("H2：Rate Limiting バインディングがあれば使い、無ければ isolate の中で数える。呼び出しが失敗したら通す", async () => {
  const calls = [];
  const env = { RL_CREATE: { limit: async o => { calls.push(o); return { success: calls.length <= 1 }; } } };
  assert.equal(await allow(env, "create", "1.2.3.4"), true);
  assert.equal(await allow(env, "create", "1.2.3.4"), false);
  assert.deepEqual(calls[0], { key: "1.2.3.4" });
  const broken = { RL_CREATE: { limit: async () => { throw new Error("down"); } } };
  const orig = console.error; console.error = () => {};
  try { assert.equal(await allow(broken, "create", "1.2.3.4"), true); } finally { console.error = orig; }
  const ip = "local-test-" + Math.random();
  let ok = 0;
  for (let i = 0; i < IP_CREATE_PER_MIN + 5; i++) if (await allow({}, "create", ip)) ok++;
  assert.equal(ok, IP_CREATE_PER_MIN);
  assert.deepEqual(Object.keys(BUCKETS).sort(), ["admin", "create", "health", "join", "match"]);
});

// --- M5：500 と 503 --------------------------------------------------------------------
test("M5：無料枠・容量の例外だけ 503 capacity、ほかの例外は 500 internal", async () => {
  assert.equal(isCapacityError(new Error("Exceeded allowed rows written in Durable Objects free tier.")), true);
  assert.equal(isCapacityError(Object.assign(new Error("x"), { overloaded: true })), true);
  assert.equal(isCapacityError(new Error("Durable Object is overloaded. Too many requests queued.")), true);
  assert.equal(isCapacityError(new TypeError("Cannot read properties of undefined (reading 'x')")), false);
  assert.equal(isCapacityError(null), false);
  // 不具合（RangeError・TypeError など）は、文面に容量らしい語があっても internal
  assert.equal(isCapacityError(new RangeError("Maximum call stack size exceeded")), false);
  assert.equal(isCapacityError(new RangeError("Invalid array length")), false);
  assert.equal(isCapacityError(new TypeError("quota is not a function")), false);
  assert.equal(isCapacityError(new ReferenceError("storage limit is not defined")), false);
  // 一般的な語だけでは容量切れにしない
  for (const m of ["Exceeded the deadline", "value exceeded", "too many requests", "limit"]) assert.equal(isCapacityError(new Error(m)), false, m);
  // 容量に特有の文面
  for (const m of ["Exceeded allowed volume of requests in Durable Objects free tier.", "Daily quota reached", "SQLITE_FULL: database or disk is full",
    "Durable Object storage limit exceeded"]) assert.equal(isCapacityError(new Error(m)), true, m);
  assert.equal(errorResponse(new RangeError("Maximum call stack size exceeded")).status, 500);
  const r1 = errorResponse(new TypeError("bug"));
  assert.equal(r1.status, 500);
  assert.deepEqual(await r1.json(), { ok: false, error: "internal" });
  const r2 = errorResponse(new Error("exceeded the daily free tier"));
  assert.equal(r2.status, 503);
  assert.deepEqual(await r2.json(), { ok: false, error: "capacity" });
});

// --- L8・L9：お問い合わせ ----------------------------------------------------------------
test("L8：お問い合わせの文から制御文字・見えない文字・方向制御文字を消す（本文だけ改行を残す）", () => {
  const bidi = "‮⁦⁧⁨⁩‎‏؜​﻿\u0007";
  assert.equal(cleanContact("あ" + bidi + "い\r\nう", 100, true), "あい\nう");
  assert.equal(cleanContact("a" + bidi + "b\nc", 100, false), "abc");
  assert.equal(cleanContact("foo@example.com https://example.com/x", 100, false), "foo@example.com https://example.com/x", "URL・メールのドメインは消さない");
  assert.equal(cleanContact("ＡＢＣ", 100, false), "ABC");
  assert.equal(cleanContact(null, 100, true), "");
  assert.equal(cleanContact({ toString: () => "x" }, 100, true), "");
  assert.equal(cleanContact("😀".repeat(10), 3, false), "😀😀😀");
});

test("L9：本文は上限まで読む（Content-Length と実際の大きさの両方）", async () => {
  const small = new Request("https://x/", { method: "POST", body: "abc" });
  assert.equal(await readCapped(small, 10), "abc");
  const big = new Request("https://x/", { method: "POST", body: "a".repeat(11) });
  assert.equal(await readCapped(big, 10), null);
  const lying = new Request("https://x/", { method: "POST", body: "a".repeat(11), headers: { "Content-Length": "3" } });
  assert.equal(await readCapped(lying, 10), null, "Content-Length が小さくても、読んだ大きさで止める");
  const declared = new Request("https://x/", { method: "POST", body: "a", headers: { "Content-Length": "999999" } });
  assert.equal(await readCapped(declared, 10), null);
  assert.equal(await readCapped(new Request("https://x/", { method: "POST" }), 10), "");
});

// --- 試験用の時間の設定 -------------------------------------------------------------------
test("timingFrom：TEST_TIMING が無ければ本番の値。あれば知っている鍵の正の数だけ上書きする", () => {
  assert.equal(timingFrom({}), TIMING);
  assert.equal(timingFrom(undefined), TIMING);
  assert.equal(timingFrom({ TEST_TIMING: "not json" }), TIMING);
  const t = timingFrom({ TEST_TIMING: JSON.stringify({ graceMs: 1500, hostGraceMs: -1, unknown: 5, customMs: "x", idleCloseMs: Infinity }) });
  assert.equal(t.graceMs, 1500);
  assert.equal(t.hostGraceMs, TIMING.hostGraceMs);
  assert.equal(t.customMs, TIMING.customMs);
  assert.equal(t.idleCloseMs, TIMING.idleCloseMs);
  assert.ok(!("unknown" in t));
  assert.equal(TIMING.graceMs, 20000, "PROTOCOL の切断の猶予 20 秒");
  assert.equal(TIMING.hostGraceMs, 30000, "PROTOCOL のホストの引き継ぎ 30 秒");
  assert.equal(TIMING.helloTimeoutMs, 10000, "PROTOCOL の hello 10 秒");
});

// --- 部屋を作る（index.js と matchmaker.js で共通） -------------------------------------------
function fakeEnv(statuses) {
  const seen = [];
  return {
    seen,
    ROOMS: {
      idFromName: name => name,
      get: id => ({
        fetch: async (url, init) => {
          seen.push({ id, body: JSON.parse(init.body) });
          const s = statuses.shift();
          return Response.json(s === 503 ? { ok: false, error: "capacity" } : {}, { status: s });
        }
      })
    }
  };
}

test("部屋を作る：コードが重なったら（409）作り直し、成功したらそのコードを返す", async () => {
  const env = fakeEnv([409, 409, 200]);
  const r = await createRoomObject(env, { mode: "match", players: [{ name: "a", token: "t" }], cpu: 2 });
  assert.equal(r.ok, true);
  assert.equal(env.seen.length, 3);
  assert.ok(isRoomCode(r.code));
  assert.equal(env.seen[2].id, r.code);
  assert.deepEqual(env.seen[2].body, { mode: "match", players: [{ name: "a", token: "t" }], cpu: 2, code: r.code });
});

test("部屋を作る：503 は capacity・それ以外の失敗は internal・重なり続けたら internal", async () => {
  assert.deepEqual(await createRoomObject(fakeEnv([503]), { mode: "room" }), { ok: false, error: "capacity" });
  assert.deepEqual(await createRoomObject(fakeEnv([500]), { mode: "room" }), { ok: false, error: "internal" });
  const orig = console.error; console.error = () => {};
  try {
    const env = fakeEnv(Array(ROOM_CODE_RETRIES).fill(409));
    assert.deepEqual(await createRoomObject(env, { mode: "room" }), { ok: false, error: "internal" });
    assert.equal(env.seen.length, ROOM_CODE_RETRIES);
  } finally { console.error = orig; }
});

// --- CPU ----------------------------------------------------------------------------------
test("H1：CPU の JOKER の文は、ポジションの名前が Object.prototype の名前でも例外にならない", () => {
  for (const name of ["constructor", "__proto__", "toString"]) {
    const st = { position: { name }, flaws: { visible: "x" } };
    assert.equal(typeof cpuJokerText(st), "string", name);
  }
});
