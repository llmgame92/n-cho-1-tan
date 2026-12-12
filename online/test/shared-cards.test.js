// カードのデータの正本（shared/cards.js）と、その写し（scripts/sync-shared.mjs）。
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as shared from "../../shared/cards.js";
import * as onlineData from "../core/src/data.js";
import * as onlineCopy from "../core/src/shared/cards.js";
import * as localCopy from "../../local/public/js/shared/cards.js";
import { cleanText } from "../../shared/text.js";

const { FLAWS, STRENGTHS, CONTRADICTIONS, POSITIONS, isContradicting } = shared;
const sha = a => createHash("sha256").update(JSON.stringify(a)).digest("hex");

test("FLAWS・STRENGTHS の並び（共有コードの番号）は v1 のまま：先頭からの並びのハッシュが変わらない", () => {
  // 途中への挿入・削除・並べ替えをすると、配った共有 URL の「外した番号」が別のカードを指すようになる。
  // 末尾に足すのはよい（ここは v1 の枚数ぶんだけを見る）。
  assert.ok(FLAWS.length >= 24 && STRENGTHS.length >= 59);
  assert.equal(sha(FLAWS.slice(0, 24)), "10d6af2aacefa9e3f8719a3ef4f053966ddb5bd4fd74ed9ee89402f5edf6e96a");
  assert.equal(sha(STRENGTHS.slice(0, 59)), "66bec052dded756f446f2c2c02383394349fcb19b5c5fc5598e9f86e115dcee1");
});

test("初期カードに重複が無い（掃除したあとの文でも）", () => {
  for (const list of [FLAWS, STRENGTHS]) {
    assert.equal(new Set(list).size, list.length);
    assert.equal(new Set(list.map(t => cleanText(t, Infinity))).size, list.length);
  }
});

test("矛盾の組：短所は FLAWS に、長所は STRENGTHS にある", () => {
  for (const [f, list] of Object.entries(CONTRADICTIONS)) {
    assert.ok(FLAWS.includes(f), f);
    for (const s of list) assert.ok(STRENGTHS.includes(s), s);
  }
  assert.equal(isContradicting("絶対に怒らない", ["キレやすい"]), true);
  assert.equal(isContradicting("絶対に怒らない", ["謝らない", "キレやすい"]), true);
  assert.equal(isContradicting("素直", ["キレやすい"]), false);
  assert.equal(isContradicting("素直", []), false);
});

test("Object.prototype の名前の短所（constructor・__proto__ など）でも例外にならず、矛盾なしになる", () => {
  const names = Object.getOwnPropertyNames(Object.prototype).concat(["__proto__", "prototype", "hasOwnProperty", "then"]);
  for (const name of names) {
    assert.equal(isContradicting("素直", [name]), false, name);
    assert.equal(isContradicting(name, [name]), false, name);
    // データとして持っている CONTRADICTIONS を直接引いても Object.prototype の値を拾わない（オンライン版の game.js の書き方でも安全）
    assert.equal(CONTRADICTIONS[name], undefined, name);
    assert.deepEqual((CONTRADICTIONS[name] || []).includes("素直"), false, name);
  }
});

test("データは凍結されていて、書き換えられない", () => {
  for (const o of [FLAWS, STRENGTHS, CONTRADICTIONS, CONTRADICTIONS["キレやすい"], POSITIONS, POSITIONS[0], POSITIONS[0].grad, shared.JOKER_IDEAS, shared.STRONG_KEYWORDS]) {
    assert.ok(Object.isFrozen(o));
  }
});

test("オンライン版の data.js は shared の写しをそのまま出している（今までの名前で）", () => {
  for (const name of ["POSITIONS", "FLAWS", "STRENGTHS", "CONTRADICTIONS", "JOKER_IDEAS", "HEAVY_FLAWS", "STRONG_KEYWORDS"]) {
    assert.equal(onlineData[name], onlineCopy[name], name);
    assert.deepEqual(onlineCopy[name], shared[name], name);
    assert.deepEqual(localCopy[name], shared[name], name);
  }
});

test("写し（local/public/js/shared・online/core/src/shared・shared/limits.js）が正本と同じ（sync-shared.mjs --check）", () => {
  const script = fileURLToPath(new URL("../../scripts/sync-shared.mjs", import.meta.url));
  // 違えば終了コード 1 で例外になり、出力に違うファイルの一覧が出る
  const out = execFileSync(process.execPath, [script, "--check"], { encoding: "utf8" });
  assert.match(out, /^OK/);
});
