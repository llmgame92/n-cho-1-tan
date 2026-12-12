// 共有デッキのコード（core/src/deckcode.js → 正本は shared/deckcode.js）。1台版の「このデッキを共有」と同じ作り方でコードを作って読ませる。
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

// ---------------------------------------------------------------------------
// ここから下は 1台版とオンライン版で共通にした shared/deckcode.js のテスト
// ---------------------------------------------------------------------------
import fs from "node:fs";
import {
  encodeDeckCode, decodeDeckEdit, decodeDeck as sharedDecodeDeck, normalizeDeckEdit, emptyDeckEdit,
  activeCards, deckFromEdit, fitDeckCode, deckCodeFits
} from "../../shared/deckcode.js";
import * as localCopy from "../../local/public/js/shared/deckcode.js";
import { DECK_CODE_MAX_LEN } from "../core/src/limits.js";

const FIX = JSON.parse(fs.readFileSync(new URL("./fixtures/deckcodes-v1.json", import.meta.url), "utf8")).fixtures;
const deckOf = exp => ({
  flaws: FLAWS.filter((_, i) => !exp.flaws.removed.includes(i)).concat(exp.flaws.added),
  strengths: STRENGTHS.filter((_, i) => !exp.strengths.removed.includes(i)).concat(exp.strengths.added)
});

test("直す前の 1台版で作った共有コード（fixtures）が、今も同じデッキになる（z・j とも）", async () => {
  assert.ok(FIX.length >= 8 && FIX.some(f => f.code[0] === "z") && FIX.some(f => f.code[0] === "j"));
  for (const f of FIX) {
    const want = deckOf(f.online);
    assert.deepEqual(await decodeDeck(f.code), want, f.name);            // オンライン版（core/src/deckcode.js）
    assert.deepEqual(await localCopy.decodeDeck(f.code), want, f.name);  // 1台版（local/public/js/shared/deckcode.js）
    if (f.sameInBoth) assert.deepEqual(deckOf(f.local), want, f.name);
  }
});

test("直す前は 1台版とオンライン版で違うデッキになったコード（全角英数）が、どちらでもオンライン版の読み方にそろう", async () => {
  const f = FIX.find(x => !x.sameInBoth);
  assert.ok(f, "fixtures に食い違いの例がある");
  assert.notDeepEqual(deckOf(f.local), deckOf(f.online));
  const edit = await localCopy.decodeDeckEdit(f.code);
  assert.deepEqual(deckFromEdit(edit), deckOf(f.online));
});

test("書き出し → 読み込みで同じデッキに戻る（圧縮あり・なし）", async () => {
  const edit = normalizeDeckEdit({
    flaws: { added: ["自作の短所", "<script>x</script>"], removed: [FLAWS[3], FLAWS[0]] },
    strengths: { added: ["😀 絵文字", "長".repeat(40)], removed: [STRENGTHS[58]] }
  });
  for (const compress of [true, false]) {
    const code = await encodeDeckCode(edit, { compress });
    assert.equal(code[0], compress ? "z" : "j");
    assert.deepEqual(await decodeDeckEdit(code), edit);
    assert.deepEqual(await decodeDeckEdit("https://n-cho-1-tan.pages.dev/#deck=" + code), edit);
  }
  // 外した番号は番号の順に並べて書く（同じデッキなら同じコード）
  const again = normalizeDeckEdit({ flaws: { added: ["自作の短所", "<script>x</script>"], removed: [FLAWS[0], FLAWS[3]] }, strengths: edit.strengths });
  assert.equal(await encodeDeckCode(again), await encodeDeckCode(edit));
});

test("外す番号の重複は1つにまとめる（確認の枚数がマイナスにならない）", async () => {
  const edit = await decodeDeckEdit(jcode({ v: 1, f: { a: ["足した1"], r: [0, 0, 0, 1, 1] }, s: { a: [], r: Array(200).fill(1) } }));
  assert.deepEqual(edit.flaws.removed, [FLAWS[0], FLAWS[1]]);
  assert.deepEqual(edit.strengths.removed, [STRENGTHS[1]]);
  assert.equal(activeCards(edit, "flaws").length, FLAWS.length - 2 + 1);
  assert.equal(activeCards(edit, "strengths").length, STRENGTHS.length - 1);
});

test("追加カードが初期カードと同じ文なら、追加ではなく「その初期カードを外さない」になる（どちらの版でも同じ）", async () => {
  // 0番を外して同じ文を追加 → 0番は元の位置に戻り、重複しない
  const d = await decodeDeck(jcode({ v: 1, f: { a: [FLAWS[0], FLAWS[1], "新しい短所"], r: [0, 2] }, s: {} }));
  assert.deepEqual(d.flaws, FLAWS.filter((_, i) => i !== 2).concat(["新しい短所"]));
  // NFKC で同じになる書き方（全角の＆・括弧を半角で）も初期カードとして扱う
  const half = "企業のTwitterをフォロー&リツイートしている(リア垢)";
  const i = FLAWS.indexOf("企業のTwitterをフォロー＆リツイートしている（リア垢）");
  const d2 = await decodeDeck(jcode({ v: 1, f: { a: [half], r: [i] }, s: {} }));
  assert.deepEqual(d2.flaws, FLAWS);
});

test("追加カードは文字列と数値だけ。オブジェクト・配列・真偽値・null と、空・伏せ字だけになったものは捨てる", async () => {
  // 人が書いた「＊」は NFKC で半角の「*」になるので残る（伏せ字の「＊」だけのカードは捨てる）。直す前のオンライン版と同じ
  const d = await decodeDeckEdit(jcode({ v: 1, f: { a: [{}, [], true, false, null, 7, "ok", "  ", "＊", "しね"], r: [] }, s: { a: "x", r: "all" } }));
  assert.deepEqual(d.flaws.added, ["7", "ok", "*"]);
  assert.deepEqual(d.strengths, { added: [], removed: [] });
});

test("見えない文字・方向制御文字・URL は追加カードから消える", async () => {
  const d = await decodeDeckEdit(jcode({ v: 1, f: { a: ["\u202e逆向き\u200b", "見て https://evil.example.com ね", "ゼロ\u200d幅"], r: [] }, s: {} }));
  assert.deepEqual(d.flaws.added, ["逆向き", "見て ね", "ゼロ幅"]);
});

test("展開後64KB の1枚のカードでも、すぐに読み終わる（先に長さを切ってから掃除する）", async () => {
  for (const [card, want] of [["a-".repeat(32700), "a-".repeat(20)], ["sex".repeat(21800), undefined /* 伏せ字だけになるので捨てる */], ["長".repeat(21800), "長".repeat(40)]]) {
    const code = await zcode({ v: 1, f: { a: [card], r: [] }, s: { a: [], r: [] } });
    assert.ok(code.length < DECK_CODE_MAX_LEN);
    const t0 = performance.now();
    const d = await decodeDeckEdit(code);
    const ms = performance.now() - t0;
    assert.equal(d.flaws.added[0], want);
    assert.ok(ms < 100, ms + "ms");
  }
});

test("共有できない大きさ（読み込む側の上限を超える）なら、何枚減らせば収まるかを返す", async () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const card = () => Array.from({ length: 40 }, () => String.fromCharCode(0x4e00 + Math.floor(rnd() * 20000))).join("");
  const edit = normalizeDeckEdit({ flaws: { added: Array.from({ length: 60 }, card), removed: [] }, strengths: { added: Array.from({ length: 140 }, card), removed: [STRENGTHS[0]] } });
  for (const compress of [true, false]) {
    const r = await fitDeckCode(edit, { compress });
    assert.equal(r.ok, false);
    assert.ok(!deckCodeFits(r.code));
    assert.ok(r.removeCount > 0 && r.removeCount < 200, String(r.removeCount));
    // その枚数を後ろから減らすと収まり、1枚少なく減らすと収まらない
    const cut = n => { const e = JSON.parse(JSON.stringify(edit)); let k = n; while (k > 0 && e.strengths.added.length) { e.strengths.added.pop(); k--; } while (k > 0) { e.flaws.added.pop(); k--; } return e; };
    assert.ok(deckCodeFits(await encodeDeckCode(cut(r.removeCount), { compress })));
    assert.ok(!deckCodeFits(await encodeDeckCode(cut(r.removeCount - 1), { compress })));
    // 収まったコードは読み込める
    assert.ok(await decodeDeckEdit(await encodeDeckCode(cut(r.removeCount), { compress })));
  }
  const small = await fitDeckCode(normalizeDeckEdit({ flaws: { added: ["a"], removed: [] } }));
  assert.equal(small.ok, true);
});

test("localStorage から読んだ形の掃除：重複・型の違い・初期カードと同じ文・200枚の上限", () => {
  const e = normalizeDeckEdit({
    flaws: { added: [FLAWS[0], FLAWS[0], "  x  ", "x", 5, null, "\u200bゼロ幅"], removed: "all" },
    strengths: { added: "x", removed: [STRENGTHS[1], STRENGTHS[1], "無いカード", 3] }
  });
  assert.deepEqual(e.flaws, { added: ["x", "5", "ゼロ幅"], removed: [] });
  assert.deepEqual(e.strengths, { added: [], removed: [STRENGTHS[1]] });
  const many = normalizeDeckEdit({ strengths: { added: Array.from({ length: 300 }, (_, i) => "カード" + i), removed: [] } });
  assert.equal(many.strengths.added.length, DECK_MAX_ADDED);
  assert.deepEqual(normalizeDeckEdit(null), emptyDeckEdit());
  assert.deepEqual(normalizeDeckEdit("壊れた値"), emptyDeckEdit());
});

test("オンライン版の decodeDeck と shared の decodeDeck は同じもの", async () => {
  const code = jcode({ v: 1, f: { a: ["共通"], r: [1] }, s: {} });
  assert.deepEqual(await decodeDeck(code), await sharedDecodeDeck(code));
});
