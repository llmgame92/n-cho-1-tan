// 部屋コード（core/src/codes.js）
import test from "node:test";
import assert from "node:assert/strict";
import { newRoomCode, isRoomCode, randomId, ROOM_ALPHABET } from "../core/src/codes.js";

test("作った部屋コードは5文字で、形の確認を通る", () => {
  for (let i = 0; i < 500; i++) {
    const c = newRoomCode();
    assert.equal(c.length, 5);
    assert.ok(isRoomCode(c), c);
    assert.doesNotMatch(c, /[01OIL]/);
  }
});

test("形の違うコードは通さない", () => {
  for (const s of ["ABCD", "ABCDEF", "abcde", "ABCD0", "ABCDO", "ABCD1", "ABCDI", "ABC-E", "", null, undefined, 12345, "ＡＢＣＤＥ"]) {
    assert.equal(isRoomCode(s), false, String(s));
  }
  assert.equal(isRoomCode("AB2Z9"), true);
  // 形の確認は作るときの文字（ROOM_ALPHABET）から組み立てる。作らない文字（L など）は通さない
  assert.equal(isRoomCode("ABCDL"), false);
});

test("部屋コードの文字はすべて ROOM_ALPHABET から・偏りがない（拒否サンプリング）", () => {
  const counts = new Map([...ROOM_ALPHABET].map(c => [c, 0]));
  const N = 4000;
  for (let i = 0; i < N; i++) for (const c of newRoomCode()) counts.set(c, counts.get(c) + 1);
  const expected = (N * 5) / ROOM_ALPHABET.length;
  for (const [c, n] of counts) assert.ok(Math.abs(n - expected) < expected * 0.35, c + ": " + n + " / " + expected);
});

test("randomId は接頭辞＋8文字（L17）", () => {
  for (let i = 0; i < 200; i++) {
    assert.match(randomId("p"), /^p[a-z0-9]{8}$/);
    assert.match(randomId("c"), /^c[a-z0-9]{8}$/);
  }
});
