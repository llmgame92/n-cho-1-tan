// 画面の esc()（site/public/js/util.js）。人が入れた文を HTML に入れる前に必ず通すもの。
import test from "node:test";
import assert from "node:assert/strict";
import { esc } from "../site/public/js/util.js";

test("esc：HTML の特別な文字を実体参照にする", () => {
  assert.equal(esc(`<img src=x onerror="alert('1')">&`), "&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;");
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
  assert.equal(esc(12), "12");
});
