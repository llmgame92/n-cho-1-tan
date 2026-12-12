// 文字の小道具の正本（shared/text.js）：esc()・cleanText()・cleanMultiline()。
// cleanText() はオンライン版のサーバー（名前・自作カード・JOKER・共有デッキ）と 1台版の入力の両方が使う。
import test from "node:test";
import assert from "node:assert/strict";
import { esc, cleanText, cleanMultiline, NG_WORDS } from "../../shared/text.js";
import * as onlineText from "../core/src/text.js";

// 直す前の cleanText()（online/core/src/game.js、commit b98c743）をそのまま写したもの。比べる相手としてだけ使う。
const OLD_NG = ["死ね", "しね", "殺す", "ころす", "ちんこ", "ちんちん", "まんこ", "セックス", "レイプ", "強姦",
  "きちがい", "キチガイ", "ガイジ", "かたわ", "チョン", "支那", "sex", "fuck", "shit", "nigger", "ニガー"];
const OLD_URL_RE = /(https?:\/\/|www\.)\S*|\b[\w-]+\.(com|net|org|jp|io|me|ly|gg|xyz)\b\S*/gi;
function oldCleanText(raw, maxLen) {
  let s = String(raw == null ? "" : raw).normalize("NFKC");
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "");
  s = s.replace(OLD_URL_RE, "");
  s = s.replace(/\s+/g, " ").trim();
  const lower = s.toLowerCase();
  for (const w of OLD_NG) {
    let idx = lower.indexOf(w.toLowerCase());
    while (idx >= 0) {
      s = s.slice(0, idx) + "＊".repeat(w.length) + s.slice(idx + w.length);
      idx = s.toLowerCase().indexOf(w.toLowerCase(), idx + w.length);
    }
  }
  return Array.from(s).slice(0, maxLen).join("");
}

test("esc：HTML の特別な文字を実体参照にする", () => {
  assert.equal(esc(`<img src=x onerror="alert('1')">&`), "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;");
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
  assert.equal(esc(12), "12");
});

test("オンライン版の text.js は shared の cleanText をそのまま出している", () => {
  assert.equal(onlineText.cleanText("ＡＢＣ", 10), "ABC");
  assert.deepEqual([...onlineText.NG_WORDS], [...NG_WORDS]);
});

test("cleanText：これまでの決まった入力で、直す前と同じ結果になる", () => {
  const cases = [["  あいうえおかきくけこさしすせそ  ", 12], [null, 10], [undefined, 10], ["a   b　 c", 10], ["a\nb\tc", 10], ["😀😀😀", 2],
    ["ＡＢＣ１２３", 10], ["a\u0000b\u200bc\u202ed\ufeffe", 10], ["見て https://example.com/x?y=1 ね", 30], ["www.example.org です", 30],
    ["evil.xyz/abc へ", 30], ["しね", 10], ["FUCK you", 10], ["<b>", 10], ["my-site.com って", 30], ["a-b-c.jp", 30], ["ShIt sex SEX", 30],
    ["-x.com と --y.net と a.b.com", 40], ["ちんちんこ", 10], ["見てexample.comね", 30], ["a.com b.com c", 30], ["xwww.a.com", 30], [12345, 3]];
  for (const [s, n] of cases) assert.equal(cleanText(s, n), oldCleanText(s, n), JSON.stringify(s));
});

test("cleanText：ランダムな入力 5000 通りで、直す前と同じ結果になる（İ と、上限の8倍を超える長さは除く）", () => {
  const parts = ["a", "b", "Z", "-", "_", ".", "com", "jp", "net", "x", " ", "　", "\n", "\t", "http://", "https://", "www.", "/", "?", ":",
    "見", "て", "ね", "ｘ", "Ａ", "１", "sex", "SEX", "Fuck", "しね", "死ね", "ちん", "こ", "ちんちん", "<", ">", "&", "😀", "﷽", "ｶﾞ",
    "\u200b", "\u202e", "\ufeff", "\u0000", "\u0085", "\u2028"];
  let seed = 12345;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let k = 0; k < 5000; k++) {
    const maxLen = [5, 12, 30, 40][rnd(4)];
    let s = "";
    const n = rnd(25);
    for (let i = 0; i < n; i++) s += parts[rnd(parts.length)];
    if (s.length > maxLen * 8) s = s.slice(0, maxLen * 8);
    assert.equal(cleanText(s, maxLen), oldCleanText(s, maxLen), JSON.stringify(s) + " / " + maxLen);
  }
});

test("cleanText：İ（小文字にすると長さが変わる文字）の後ろでも伏せ字をすり抜けない", () => {
  for (const w of ["sex", "fuck", "SHIT", "死ね", "ニガー"]) {
    const out = cleanText("İİİ" + w, 30);
    assert.ok(!out.toLowerCase().includes(w.toLowerCase()), out);
    assert.ok(out.includes("＊".repeat(w.length)), out);
  }
  // 直す前はすり抜けていた（比べる相手の確認）
  assert.ok(oldCleanText("İİİsex", 30).includes("sex"));
});

test("cleanText：長い入力でも、長さに比例しない短い時間で終わる（20,000文字・64KB）", () => {
  const inputs = [
    ["a- 20,000", "a-".repeat(10000), 12], ["sex 20,000", "sex".repeat(6667), 12], ["a. 20,000", "a.".repeat(10000), 12],
    ["-a 20,000", "-a".repeat(10000), 12], ["http:// 20,000", "http://".repeat(2858), 12], ["﷽ 20,000（NFKC で18倍）", "﷽".repeat(20000), 12],
    ["İ 20,000", "İ".repeat(20000), 12], ["a- 64KB（デッキの1枚）", "a-".repeat(32768), 40], ["sex 64KB", "sex".repeat(21846), 40],
    ["a- 64KB（改行あり・コメント）", ("a-".repeat(100) + "\n").repeat(320), 80]
  ];
  const times = [];
  for (const [label, s, n] of inputs) {
    const fn = label.includes("コメント") ? cleanMultiline : cleanText;
    fn(s, n);   // 1回目（正規表現の準備）を除いて測る
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) fn(s, n);
    const ms = (performance.now() - t0) / 5;
    times.push(label + " " + ms.toFixed(2) + "ms");
    assert.ok(ms < 20, label + " に " + ms.toFixed(1) + "ms かかった");
  }
  console.log("  cleanText の時間：" + times.join(" / "));
});

test("cleanText：先に切らなくても（上限を大きくしても）正規表現が長さの二乗にならない", () => {
  const times = [];
  for (const [label, s] of [["a- 20,000", "a-".repeat(10000)], ["a. 20,000", "a.".repeat(10000)], ["-a 20,000", "-a".repeat(10000)],
    ["sex 20,000", "sex".repeat(6667)], ["a- 64KB", "a-".repeat(32768)]]) {
    const t0 = performance.now();
    cleanText(s, 1e6);
    const ms = performance.now() - t0;
    times.push(label + " " + ms.toFixed(1) + "ms");
    assert.ok(ms < 100, label + " に " + ms.toFixed(1) + "ms かかった");
  }
  console.log("  上限なしの時間：" + times.join(" / "));
});

test("cleanMultiline：改行を残し、行ごとに cleanText と同じ掃除をする", () => {
  assert.equal(cleanMultiline("1行目\n2行目", 80), "1行目\n2行目");
  assert.equal(cleanMultiline("  a  \r\n\n\n  b\u200b  \n\n", 80), "a\n\nb");
  assert.equal(cleanMultiline("見て https://example.com ね\nしね", 80), "見て ね\n＊＊");
  assert.equal(cleanMultiline("\u202eあ\u2028い", 80), "あ\nい");
  assert.equal(cleanMultiline("😀".repeat(100), 80), "😀".repeat(80));
  assert.equal(cleanMultiline(null, 80), "");
});

test("cleanText：Default_Ignorable の見えない文字（ソフトハイフン・ハングルの埋め字・タグ文字など）を NFKC の前後どちらでも消す", () => {
  assert.equal(cleanText("死­ね", 10), "＊＊", "ソフトハイフンを挟んでも伏せ字になる");
  for (const ch of ["­", "͏", "؜", "ᅟ", "ᅠ", "ㅤ", "ﾠ", "\u{e0001}", "\u{e0041}", "\u{e007f}", "᠎", "️", "⁤"]) {
    assert.equal(cleanText("し" + ch + "ね", 10), "＊＊", "U+" + ch.codePointAt(0).toString(16));
    assert.equal(cleanText("ホスト" + ch, 12), "ホスト", "U+" + ch.codePointAt(0).toString(16));
    assert.equal(cleanText(ch.repeat(5), 12), "", "見えない文字だけの名前は空になる");
  }
  // NFKC で見えない文字に変わるもの（U+3164・U+FFA0 は NFKC で U+1160 になる）も残らない
  assert.equal("ㅤ".normalize("NFKC"), "ᅠ");
  assert.equal(cleanText("ﾎｽﾄﾠ", 12), "ホスト");
});
