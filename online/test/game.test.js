// ゲームの進行（core/src/game.js から re-export している rules / phases / view）。部屋（Durable Object）から呼ばれる純粋な関数を、通信なしで確かめる。
// 不具合ごとの再現の試験は phases.test.js・view.test.js などにある。
import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanText, createRoom, addPlayer, removePlayer, startCustom, submitCustom, submitSelection,
  castVote, advanceIfReady, onDeadline, viewFor, deckShortage, tally, VERSION
} from "../core/src/game.js";
import { MAX_PLAYERS, NAME_MAX_LEN, CARD_MAX_LEN, CUSTOM_MAX } from "../core/src/limits.js";
import { CONTRADICTIONS, FLAWS } from "../core/src/data.js";

const T0 = 1_700_000_000_000;

function room(humans = 2, cpu = 1) {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  const ps = [];
  for (let i = 0; i < humans; i++) ps.push(addPlayer(st, { name: "人" + (i + 1), isAI: false }));
  for (let i = 0; i < cpu; i++) addPlayer(st, { isAI: true });
  return { st, ps };
}
const all = st => new Set(st.players.filter(p => !p.isAI).map(p => p.id));
// 自作カードなしで「長所を選ぶ」段階まで進める
function toSelect(st) {
  startCustom(st, T0);
  for (const p of st.players) if (!p.isAI) submitCustom(st, p.id, []);
  advanceIfReady(st, T0, all(st));
}

// --- cleanText ---------------------------------------------------------------
test("cleanText: 文字数の上限・前後の空白・null", () => {
  assert.equal(cleanText("  あいうえおかきくけこさしすせそ  ", 12), "あいうえおかきくけこさし");
  assert.equal(cleanText(null, 10), "");
  assert.equal(cleanText(undefined, 10), "");
  assert.equal(cleanText("a   b　 c", 10), "a b c");
  // 改行・タブは制御文字として先に消える
  assert.equal(cleanText("a\nb\tc", 10), "abc");
});

test("cleanText: 絵文字などは1文字として数える（途中で切れない）", () => {
  assert.equal(cleanText("😀😀😀", 2), "😀😀");
});

test("cleanText: 全角英数を半角にそろえ（NFKC）、制御文字・見えない文字を消す", () => {
  assert.equal(cleanText("ＡＢＣ１２３", 10), "ABC123");
  assert.equal(cleanText("a\u0000b​c‮d﻿e", 10), "abcde");
});

test("cleanText: URL を消す", () => {
  assert.equal(cleanText("見て https://example.com/x?y=1 ね", 30), "見て ね");
  assert.equal(cleanText("www.example.org です", 30), "です");
  assert.equal(cleanText("evil.xyz/abc へ", 30), "へ");
});

test("cleanText: 一部の言葉は同じ長さの＊にする（大文字小文字を問わない）", () => {
  assert.equal(cleanText("しね", 10), "＊＊");
  assert.equal(cleanText("FUCK you", 10), "＊＊＊＊ you");
});

test("cleanText: HTML の記号はここでは消さない（画面の esc() で無害にする）", () => {
  assert.equal(cleanText("<b>", 10), "<b>");
});

// --- 参加者 --------------------------------------------------------------------
test("最初の人がホストになり、CPU はホストにならない", () => {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  addPlayer(st, { isAI: true });
  assert.equal(st.hostId, null);
  const a = addPlayer(st, { name: "あ", isAI: false });
  assert.equal(st.hostId, a.id);
  assert.equal(st.players[0].name, "CPU A");
  assert.equal(st.players[0].token, null);
  assert.match(a.token, /^[0-9a-f-]{36}$/);
});

test(`${MAX_PLAYERS}人を超えては入れない`, () => {
  const { st } = room(MAX_PLAYERS, 0);
  assert.equal(addPlayer(st, { name: "x", isAI: false }), null);
  assert.equal(st.players.length, MAX_PLAYERS);
});

test("名前は掃除され、空なら既定の名前、同じ名前には番号が付く", () => {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  const a = addPlayer(st, { name: "たろう", isAI: false });
  const b = addPlayer(st, { name: "たろう", isAI: false });
  const c = addPlayer(st, { name: "   ", isAI: false });
  const d = addPlayer(st, { name: "あ".repeat(50), isAI: false });
  assert.equal(a.name, "たろう");
  assert.equal(b.name, "たろう2");
  assert.equal(c.name, "プレイヤー3");
  assert.equal(Array.from(d.name).length, NAME_MAX_LEN);
});

test("ホストが抜けると、残っている人へホストが移る", () => {
  const { st, ps } = room(2, 1);
  removePlayer(st, ps[0].id);
  assert.equal(st.hostId, ps[1].id);
  removePlayer(st, ps[1].id);
  assert.equal(st.hostId, null);
});

// --- 自作カード ------------------------------------------------------------------
test("自作カードは3枚まで・掃除して受け取り、空のものは捨てる", () => {
  const { st, ps } = room(2, 0);
  assert.equal(submitCustom(st, ps[0].id, []), "いまは自作カードを出せません", "custom の段階でないと出せない");
  startCustom(st, T0);
  const cards = [
    { kind: "flaw", text: "靴下を裏返しで脱ぐ" },
    { kind: "strength", text: "い".repeat(100) },
    { kind: "weird", text: "https://example.com" },
    { kind: "strength", text: "4枚目" }
  ];
  assert.equal(submitCustom(st, ps[0].id, cards), null);
  const p = st.players[0];
  assert.equal(p.customDone, true);
  assert.equal(p.custom.length, 2);
  assert.ok(p.custom.length <= CUSTOM_MAX);
  assert.deepEqual(p.custom[0], { kind: "flaw", t: "靴下を裏返しで脱ぐ" });
  assert.equal(p.custom[1].kind, "strength");
  assert.equal(Array.from(p.custom[1].t).length, CARD_MAX_LEN);
});

// --- 3回戦を最後まで ----------------------------------------------------------------
test("2人＋CPU で3回戦を最後まで進められ、自作の短所は必ずお題に出る", () => {
  const { st, ps } = room(2, 1);
  startCustom(st, T0);
  assert.equal(st.status, "custom");
  submitCustom(st, ps[0].id, [{ kind: "flaw", text: "自作の短所" }, { kind: "strength", text: "自作の長所" }]);
  submitCustom(st, ps[1].id, []);
  advanceIfReady(st, T0, all(st));
  assert.equal(st.status, "select");
  assert.equal(st.round, 1);
  assert.equal(st.flaws.visible, "自作の短所");
  // 自作の長所は作った本人以外の手札へ（CPU は配られた直後に出すので、出したカードも見る）
  const holder = st.players.find(p => p.hand.concat(p.selected).some(c => c.t === "自作の長所"));
  assert.ok(holder && holder.id !== ps[0].id);
  for (const p of st.players) assert.equal(p.hand.length, p.isAI ? 10 - p.selected.length : 10);

  for (let round = 1; round <= 3; round++) {
    assert.equal(st.status, "select");
    for (const p of ps) {
      const me = st.players.find(q => q.id === p.id);
      const i = me.hand.findIndex(c => !(CONTRADICTIONS[st.flaws.visible] || []).includes(c.t));
      assert.equal(submitSelection(st, p.id, [i], ""), null);
      assert.equal(submitSelection(st, p.id, [i], ""), "いまは提出できません", "2回は出せない");
    }
    advanceIfReady(st, T0, all(st));
    assert.equal(st.status, "vote");
    for (const p of ps) assert.equal(castVote(st, p.id, ps[0].id), null);
    advanceIfReady(st, T0, all(st));
    assert.equal(st.status, "tally");
    assert.ok(st.voting.summary);
    for (const p of st.players) p.ready = true;
    advanceIfReady(st, T0, all(st));
  }
  assert.equal(st.status, "final");
  assert.equal(st.history.length, 3);
  const total = st.players.reduce((s, p) => s + p.score, 0);
  assert.ok(total <= 3);
  assert.ok(st.players.find(p => p.id === ps[0].id).score >= 1);
});

test("長所の提出：空・矛盾・JOKER の文なし・範囲外の番号", () => {
  const { st, ps } = room(1, 1);
  st.settings.joker = true;
  toSelect(st);
  assert.equal(st.status, "select");
  const me = st.players.find(p => p.id === ps[0].id);
  assert.equal(submitSelection(st, ps[0].id, [], ""), "長所カードを1枚以上選んでください");
  // 矛盾するカードを手札に入れて試す
  const flaw = Object.keys(CONTRADICTIONS)[0];
  st.flaws.visible = flaw;
  // 0番に矛盾するカードを置く（JOKER が0番に配られていたら1番へ移す。配るたびに並びが変わるので）
  if (me.hand[0].j) me.hand[1] = me.hand[0];
  me.hand[0] = { t: CONTRADICTIONS[flaw][0], by: null, j: false };
  assert.equal(submitSelection(st, ps[0].id, [0], ""), "短所と矛盾するカードは選べません");
  const j = me.hand.findIndex(c => c.j);
  assert.ok(j >= 0);
  assert.equal(submitSelection(st, ps[0].id, [j], "   "), "JOKER の長所を入力してください");
  // 範囲外・小数・文字列は無視され、残った正しい番号だけで出る
  const ok = me.hand.findIndex((c, k) => k !== 0 && !c.j && !CONTRADICTIONS[flaw].includes(c.t));
  assert.equal(submitSelection(st, ps[0].id, [ok, 99, -1, 1.5, "2"], ""), null);
  assert.equal(me.selected.length, 1);
});

test("投票：段階違い・知らない相手・2回目は受け付けない", () => {
  const { st, ps } = room(2, 0);
  assert.equal(castVote(st, ps[0].id, ps[1].id), "いまは投票できません");
  toSelect(st);
  for (const p of ps) submitSelection(st, p.id, [st.players.find(q => q.id === p.id).hand.findIndex(c => !(CONTRADICTIONS[st.flaws.visible] || []).includes(c.t))], "");
  advanceIfReady(st, T0, all(st));
  assert.equal(st.status, "vote");
  assert.equal(castVote(st, ps[0].id, "p-unknown"), "投票先が見つかりません");
  assert.equal(castVote(st, ps[0].id, ps[0].id), null, "自分にも入れられる");
  assert.equal(castVote(st, ps[0].id, ps[1].id), "いまは投票できません");
});

test("同票なら少ない枚数の人が勝ち、それも同じなら引き分け", () => {
  const { st, ps } = room(2, 0);
  st.status = "vote";
  st.round = 1;
  st.flaws = { visible: FLAWS[0], hidden: null, revealed: false };
  const [a, b] = st.players;
  a.selected = [{ t: "x" }]; b.selected = [{ t: "y" }, { t: "z" }];
  a.vote = b.id; b.vote = a.id;
  tally(st, T0);
  assert.equal(st.voting.winnerId, a.id);
  assert.equal(a.score, 1);

  const s2 = room(2, 0).st;
  s2.status = "vote"; s2.round = 1; s2.flaws = { visible: FLAWS[0], hidden: null, revealed: false };
  const [c, d] = s2.players;
  c.selected = [{ t: "x" }]; d.selected = [{ t: "y" }];
  c.vote = d.id; d.vote = c.id;
  tally(s2, T0);
  assert.equal(s2.voting.winnerId, null);
  assert.equal(c.score + d.score, 0);
  void ps;
});

test("時間切れ：出していない人は CPU が代わりに出し、印が付く", () => {
  const { st, ps } = room(2, 0);
  startCustom(st, T0);
  assert.equal(onDeadline(st, T0 + 1000), false, "締め切り前は何もしない");
  assert.equal(onDeadline(st, st.deadline), true);
  assert.equal(st.status, "select");
  assert.equal(onDeadline(st, st.deadline), true);
  assert.equal(st.status, "vote");
  for (const p of st.players) {
    assert.equal(p.submitted, true);
    assert.equal(p.timedOut, true);
    assert.ok(p.selected.length >= 1);
  }
  void ps;
});

// --- 画面に渡すもの --------------------------------------------------------------
test("viewFor：他人の手札・提出前のカード・token・投票先は渡さない", () => {
  const { st, ps } = room(2, 1);
  toSelect(st);
  submitSelection(st, ps[0].id, [st.players[0].hand.findIndex(c => !(CONTRADICTIONS[st.flaws.visible] || []).includes(c.t))], "");
  const v = viewFor(st, ps[1].id, all(st), T0);
  const json = JSON.stringify(v);
  for (const p of st.players) if (p.token) assert.ok(!json.includes(p.token), "token が入っている");
  assert.equal(v.version, VERSION);
  assert.equal(v.youId, ps[1].id);
  assert.equal(v.you.hand.length, 10);
  const other = v.players.find(p => p.id === ps[0].id);
  assert.equal(other.submitted, true);
  assert.equal(other.selected, null, "提出前の段階では他人の出したカードは見えない");
  assert.equal(other.leftover, null);
  assert.ok(!("handCount" in other), "他人の手札の枚数は渡さない（出した枚数が分かる）");
  assert.ok(!("hand" in other));
  assert.equal(v.voting, null);
  // 自分の分は見える
  const mine = viewFor(st, ps[0].id, all(st), T0).players.find(p => p.id === ps[0].id);
  assert.equal(mine.selected.length, 1);
});

test("viewFor：伏せた2枚目の短所は投票までは中身を渡さない", () => {
  const { st, ps } = room(2, 0);
  st.settings.rule = "blackjack";
  toSelect(st);
  const v = viewFor(st, ps[0].id, all(st), T0);
  assert.equal(v.flaws.hasHidden, true);
  assert.equal(v.flaws.hidden, null);
  assert.ok(!JSON.stringify(v).includes(st.flaws.hidden));
});

test("deckShortage：標準デッキは4人でも足りる・足りないデッキは理由を返す", () => {
  const { st } = room(4, 0);
  assert.equal(deckShortage(st), "");
  st.deck = { flaws: ["a"], strengths: ["b", "c"] };
  assert.match(deckShortage(st), /^デッキが足りません（短所があと2枚・長所があと38枚必要です）$/);
});
