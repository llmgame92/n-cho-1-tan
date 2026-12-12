// 共有デッキのコード（core/src/deckcode.js）。1台版の「このデッキを共有」と同じ作り方でコードを作って読ませる。
import test from "node:test";
import assert from "node:assert/strict";
import { decodeDeck, extractDeckCode } from "../core/src/deckcode.js";
import { FLAWS, STRENGTHS } from "../core/src/data.js";
import { DECK_MAX_ADDED, DECK_CARD_MAX_LEN } from "../core/src/limits.js";

const b64url = bytes => Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function deflateRaw(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const zcode = async obj => "z" + b64url(await deflateRaw(new TextEncoder().encode(JSON.stringify(obj))));
const jcode = obj => "j" + b64url(new TextEncoder().encode(JSON.stringify(obj)));

test("圧縮あり（z）・なし（j）のどちらも読め、外した初期カードと追加カードが反映される", async () => {
  const obj = { v: 1, f: { a: ["追加の短所"], r: [0, 2] }, s: { a: ["追加の長所"], r: [1] } };
  for (const code of [await zcode(obj), jcode(obj)]) {
    const d = await decodeDeck(code);
    assert.equal(d.flaws.length, FLAWS.length - 2 + 1);
    assert.ok(!d.flaws.includes(FLAWS[0]) && !d.flaws.includes(FLAWS[2]));
    assert.equal(d.flaws.at(-1), "追加の短所");
    assert.equal(d.strengths.length, STRENGTHS.length - 1 + 1);
    assert.ok(!d.strengths.includes(STRENGTHS[1]));
  }
});

test("URL（#deck=…）を貼っても読める", async () => {
  const code = await zcode({ v: 1, f: { a: [], r: [] }, s: { a: [], r: [] } });
  assert.equal(extractDeckCode("https://n-cho-1-tan.pages.dev/#deck=" + code), code);
  const d = await decodeDeck("  https://example.test/?x=1#deck=" + code + "  ");
  assert.equal(d.flaws.length, FLAWS.length);
});

test("形の違うもの・壊れたもの・版の違うものは null", async () => {
  for (const s of ["", null, "abc", "x123", "z!!!", "j" + "A".repeat(16001), jcode({ v: 2 }), jcode([1, 2]), "zAAAA", "j" + b64url(new TextEncoder().encode("{oops"))]) {
    assert.equal(await decodeDeck(s), null, String(s).slice(0, 20));
  }
});

test("追加カードは掃除・重複の除去・文字数と枚数の上限がかかる", async () => {
  const many = Array.from({ length: DECK_MAX_ADDED + 50 }, (_, i) => "カード" + i);
  const d = await decodeDeck(jcode({ v: 1, f: { a: [FLAWS[0], "https://example.com", "ｘ", "ｘ", "長".repeat(100), 123, null], r: [] }, s: { a: many, r: [] } }));
  const added = d.flaws.slice(FLAWS.length);
  // 数字は文字列にして受け取り、null は空として捨てる
  assert.deepEqual(added, ["x", "長".repeat(DECK_CARD_MAX_LEN), "123"]);
  assert.equal(d.strengths.length, STRENGTHS.length + DECK_MAX_ADDED);
});

test("外す番号は整数で範囲内のものだけ使う", async () => {
  const d = await decodeDeck(jcode({ v: 1, f: { a: [], r: [-1, 999, 1.5, "0", 3] }, s: {} }));
  assert.equal(d.flaws.length, FLAWS.length - 1);
  assert.ok(!d.flaws.includes(FLAWS[3]));
});

test("展開すると大きすぎるコード（圧縮爆弾）は読まない", async () => {
  const big = { v: 1, f: { a: ["あ".repeat(70000)], r: [] }, s: { a: [], r: [] } };
  const code = await zcode(big);
  assert.ok(code.length < 16000, "圧縮後は短い");
  assert.equal(await decodeDeck(code), null);
});
