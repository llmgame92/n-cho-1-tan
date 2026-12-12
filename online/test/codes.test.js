// 部屋コード（core/src/codes.js）
import test from "node:test";
import assert from "node:assert/strict";
import { newRoomCode, isRoomCode } from "../core/src/codes.js";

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
  // 注：形の確認は L を通す（作るときの文字には L が無いので、L を含む部屋は存在しない）
  assert.equal(isRoomCode("ABCDL"), true);
});
