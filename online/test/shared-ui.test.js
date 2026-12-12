// 両方の版で同じ画面の部品（shared/ui/parts.js）の試験。HTML の文字列だけを見る（DOM は使わない）。
import test from "node:test";
import assert from "node:assert/strict";
import * as UI from "../../shared/ui/parts.js";
import { THEME_CUTIN_SEC, ROUND_CUTIN_SEC, REVEAL_SEC } from "../core/src/limits.js";

const POS = { icon: "🏠", name: "ルームメイト", desc: "一緒に暮らす相手" };

test("演出の長さ：画面の既定値（1台版はこの値をそのまま使う）はサーバーの limits.js と同じ", () => {
  assert.equal(UI.CUTIN_MS.theme, THEME_CUTIN_SEC * 1000);
  assert.equal(UI.CUTIN_MS.round, ROUND_CUTIN_SEC * 1000);
  assert.equal(UI.CUTIN_MS.reveal, REVEAL_SEC * 1000);
  assert.ok(UI.CUTIN_MS.revealDrum > 0 && UI.CUTIN_MS.revealDrum < UI.CUTIN_MS.reveal, "裏のままの時間は全体より短い");
});

test("テーマの行は短所のカードの外：短所のカードにはテーマを入れず、テーマの行は独立した1行", () => {
  const row = UI.themeRow(POS);
  assert.match(row, /^<p class="theme-row">/);
  assert.match(row, /テーマ：<strong>ルームメイト<\/strong>/);
  for (const two of [false, true]) {
    const cards = UI.flawCards({ visible: "いびきがうるさい", two, open: false });
    assert.doesNotMatch(cards, /テーマ/, "短所のカードにテーマが入っていない（" + (two ? "N長2短" : "N長1短") + "）");
    assert.equal((cards.match(/class="flaw-mini/g) || []).length, two ? 2 : 1);
  }
});

test("N長2短の短所②：表にするまで文を HTML に入れない（読み上げ・選択から見えない）", () => {
  const back = UI.flawCards({ visible: "A", two: true, open: false, hidden: "秘密の短所" });
  assert.doesNotMatch(back, /秘密の短所/);
  assert.match(back, /◆ 短所 ②（裏向き） ◆/);
  const open = UI.flawCards({ visible: "A", two: true, open: true, hidden: "秘密の短所" });
  assert.match(open, /短所 ②（オープン）/);
  assert.match(open, /秘密の短所/);
  assert.doesNotMatch(UI.revealCutinHtml({ open: false }), /flaw-text/, "めくる演出も裏のあいだは文を入れない");
});

test("人が入れた文は文字のまま（esc）。カードの文・名前・テーマ", () => {
  const bad = "<img src=x onerror=alert(1)>";
  const html = [
    UI.flawCards({ visible: bad, visibleBy: bad, two: true, open: true, hidden: bad }),
    UI.themeRow({ icon: bad, name: bad }),
    UI.handCard({ text: bad, by: bad }, ""),
    UI.votePick({ name: bad, cards: [{ text: bad, by: bad }] }, { mode: "static" }),
    UI.scoreStrip([{ name: bad, score: 1 }]),
    UI.tallyRow({ name: bad, count: 1, votes: 1, pct: 100, cards: [{ text: bad }] }),
    UI.finalBanner(bad),
    UI.revealCutinHtml({ open: true, hidden: bad, hiddenBy: bad }),
    UI.themeCutinHtml({ icon: bad, name: bad, desc: bad }, bad)
  ].join("");
  assert.doesNotMatch(html, /<img/);
});

test("遊び方ガイド：STEP は中身の先頭、下の段は「戻る」「次へ」（最後は「はじめる」）。下の「1：テーマと短所 2：…」の行は無い", () => {
  const body = UI.guideBody({ title: "題", ill: "", text: ["文"] }, 3, 4);
  assert.match(body, /^<p class="guide-step">STEP 4 \/ 4<\/p>/);
  assert.match(body, /くわしいルール/);
  const foot = UI.guideFoot(3, 4);
  assert.match(foot, />はじめる</);
  assert.doesNotMatch(body + foot, /1：テーマと短所/);
  assert.match(UI.guideFoot(0, 4), /data-action="guide-prev" disabled/);
});
