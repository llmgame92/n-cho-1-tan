// 段階の進め方（core/src/phases.js・rules.js）の、不具合ごとの再現の試験。
// それぞれの試験名の先頭の記号（H1・M6 など）は、監査で見つかった不具合の番号。
import test from "node:test";
import assert from "node:assert/strict";
import {
  createRoom, addPlayer, renamePlayer, uniqueName, isReservedName, startCustom, submitCustom, setDraft,
  submitSelection, castVote, advanceIfReady, onDeadline, waitingFor, nobodyCame, hostAwaySince, hostTransferDue,
  pickHost, resetToLobby, banToken, isBanned, finishCustom, introMs
} from "../core/src/phases.js";
import { contradictionsOf, isContradicting, customFlawLimit, customFlawsLeft, flawsNeeded, maxPick, restRounds, candidates } from "../core/src/rules.js";
import { cpuMove, cpuVote } from "../core/src/cpu.js";
import { viewFor } from "../core/src/view.js";
import { NAME_MAX_LEN, TIMING, KICK_BAN_MAX, CUSTOM_SEC, THEME_CUTIN_SEC, ROUND_CUTIN_SEC, REVEAL_SEC } from "../core/src/limits.js";
import { STRENGTHS, CONTRADICTIONS } from "../core/src/data.js";

const T0 = 1_700_000_000_000;
const PROTO_NAMES = ["constructor", "__proto__", "toString", "valueOf", "hasOwnProperty", "__defineGetter__"];

function room(humans = 2, cpu = 0, mode = "room") {
  const st = createRoom({ code: "ABCDE", mode, now: T0 });
  const ps = [];
  for (let i = 0; i < humans; i++) {
    const p = addPlayer(st, { name: "人" + (i + 1), isAI: false });
    p.seen = true;
    ps.push(p);
  }
  for (let i = 0; i < cpu; i++) addPlayer(st, { isAI: true });
  return { st, ps };
}
const humans = st => new Set(st.players.filter(p => !p.isAI).map(p => p.id));
const firstOk = (st, p) => p.hand.findIndex(c => c.j || !isContradicting(c.t, [st.flaws.visible]));

// 全員が出す・全員が投票する・全員が次へ、を最後まで繰り返す
function playToFinal(st, now = T0) {
  for (let guard = 0; guard < 40 && st.status !== "final"; guard++) {
    const w = humans(st);
    if (st.status === "custom") for (const p of st.players) if (!p.isAI && !p.customDone) submitCustom(st, p.id, []);
    if (st.status === "select") for (const p of st.players) if (!p.submitted) assert.equal(submitSelection(st, p.id, [firstOk(st, p)], "J"), null);
    if (st.status === "vote") for (const p of st.players) if (!p.isAI && !p.vote) castVote(st, p.id, st.players[0].id);
    if (st.status === "tally") for (const p of st.players) p.ready = true;
    advanceIfReady(st, now, w);
  }
}

// --- H1：Object.prototype の名前 ---------------------------------------------------
test("H1：contradictionsOf は Object.prototype の名前でも空を返し、例外にならない", () => {
  for (const name of PROTO_NAMES) {
    assert.deepEqual(contradictionsOf(name), [], name);
    assert.equal(isContradicting("何か", [name]), false, name);
  }
  // 本物の短所はこれまでどおり
  const real = Object.keys(CONTRADICTIONS)[0];
  assert.deepEqual(contradictionsOf(real), CONTRADICTIONS[real]);
});

test("H1：自作の短所が constructor・__proto__ などでも、最後（final）まで進み、viewFor も例外にならない", () => {
  for (const name of PROTO_NAMES) {
    const { st, ps } = room(2, 1);
    startCustom(st, T0);
    assert.equal(submitCustom(st, ps[0].id, [{ kind: "flaw", text: name }]), null, name);
    submitCustom(st, ps[1].id, []);
    advanceIfReady(st, T0, humans(st));
    assert.equal(st.flaws.visible, name, "自作の短所が先に出る");
    for (const p of ps) viewFor(st, p.id, humans(st), T0);
    playToFinal(st);
    assert.equal(st.status, "final", name);
    for (const p of ps) viewFor(st, p.id, humans(st), T0);
  }
});

test("H1：共有デッキの短所が Object.prototype の名前でも、最後まで進む", () => {
  const { st } = room(2, 0);
  st.deck = { flaws: ["valueOf", "toString", "constructor"], strengths: STRENGTHS.slice() };
  startCustom(st, T0);
  playToFinal(st);
  assert.equal(st.status, "final");
  assert.deepEqual(st.history.map(h => h.flaw).sort(), ["constructor", "toString", "valueOf"]);
});

// --- M6：自作の短所の上限 ---------------------------------------------------------
test("M6：自作の短所は全員でお題に出る数まで。超えると出したときにエラーで、理由と残りの枚数を返す", () => {
  const { st, ps } = room(2, 0);
  startCustom(st, T0);
  assert.equal(customFlawLimit(st), flawsNeeded(st.settings));
  assert.equal(customFlawLimit(st), 3);
  const flaws = n => Array.from({ length: n }, (_, i) => ({ kind: "flaw", text: "短所" + i }));
  assert.equal(submitCustom(st, ps[0].id, flaws(2)), null);
  assert.equal(customFlawsLeft(st, ps[1].id), 1);
  const err = submitCustom(st, ps[1].id, flaws(2));
  assert.equal(err, "自作の短所はあと1枚まで入れられます（この対戦でお題に出る短所は3枚です）");
  assert.equal(st.players[1].customDone, false, "エラーのときは受け取らない");
  assert.equal(submitCustom(st, ps[1].id, flaws(1)), null);
  // 出し直しのときは自分の前の分を数えない
  assert.equal(submitCustom(st, ps[1].id, flaws(1)), null);
  // 埋まったあとに短所を足そうとすると、もう入れられない理由
  const { st: s2, ps: q2 } = room(2, 0);
  startCustom(s2, T0);
  submitCustom(s2, q2[0].id, flaws(3));
  assert.match(submitCustom(s2, q2[1].id, flaws(1)), /^自作の短所はもう入れられません（この対戦でお題に出る短所は3枚で、ほかの人の分で埋まっています）/);
  assert.equal(submitCustom(s2, q2[1].id, [{ kind: "strength", text: "長所なら入る" }]), null);
});

test("M6・伏せた短所：ブラックジャックでも自作の短所の上限は回数まで。自作の短所は必ず表のお題に出て、伏せる方には出ない", () => {
  const { st, ps } = room(2, 0);
  st.settings.rule = "blackjack";
  startCustom(st, T0);
  assert.equal(customFlawLimit(st), 3, "表に出す短所の数（= 回数）まで");
  const mine = ["A1", "A2"].map(t => ({ kind: "flaw", text: t }));
  const yours = ["B1", "B2"].map(t => ({ kind: "flaw", text: t }));
  assert.equal(submitCustom(st, ps[0].id, mine), null);
  assert.match(submitCustom(st, ps[1].id, yours), /あと1枚まで/);
  assert.equal(submitCustom(st, ps[1].id, yours.slice(0, 1)), null);
  advanceIfReady(st, T0, humans(st));
  const visible = [], hidden = [];
  for (let guard = 0; guard < 40 && st.status !== "final"; guard++) {
    if (st.status === "select" && !visible.includes(st.flaws.visible)) { visible.push(st.flaws.visible); hidden.push(st.flaws.hidden); }
    playStep(st);
  }
  assert.deepEqual(visible.slice().sort(), ["A1", "A2", "B1"], "自作の短所は全部、表のお題に出る");
  assert.ok(hidden.every(h => h && !["A1", "A2", "B1"].includes(h)), "伏せる方は自作でない短所");
  assert.equal(st.history.length, 3);
  assert.ok(st.history.every(h => h.hidden));
});

function playStep(st) {
  if (st.status === "select") for (const p of st.players) if (!p.submitted) submitSelection(st, p.id, [firstOk(st, p)], "");
  if (st.status === "vote") for (const p of st.players) if (!p.vote) castVote(st, p.id, st.players[0].id);
  if (st.status === "tally") for (const p of st.players) p.ready = true;
  advanceIfReady(st, T0, humans(st));
}

test("M6：viewFor は全員の上限（customFlawLimit）と自分の残り（you.customFlawsLeft）を返す", () => {
  const { st, ps } = room(2, 0);
  startCustom(st, T0);
  submitCustom(st, ps[0].id, [{ kind: "flaw", text: "x" }]);
  const v = viewFor(st, ps[1].id, humans(st), T0);
  assert.equal(v.customFlawLimit, 3);
  assert.equal(v.you.customFlawsLeft, 2);
  assert.equal(viewFor(st, ps[0].id, humans(st), T0).you.customFlawsLeft, 3, "自分の分は出し直せるので数えない");
});

// --- 下書き（draft） ---------------------------------------------------------------
test("下書き：自作カードの締め切りで、出していない人は下書きを使う（短所は上限まで）", () => {
  const { st, ps } = room(2, 0);
  startCustom(st, T0);
  submitCustom(st, ps[0].id, [{ kind: "flaw", text: "先の短所1" }, { kind: "flaw", text: "先の短所2" }]);
  setDraft(st, ps[1].id, { type: "draft", cards: [{ kind: "flaw", text: "下書き1" }, { kind: "flaw", text: "下書き2" }, { kind: "strength", text: "下書きの長所" }] });
  assert.equal(onDeadline(st, st.deadline, TIMING), true);
  assert.equal(st.status, "select");
  const b = st.players[1];
  assert.deepEqual(b.custom.map(c => c.t), ["下書き1", "下書きの長所"], "上限（3枚）を超える短所は捨てる");
  assert.ok(st.players.some(p => p.hand.some(c => c.t === "下書きの長所")));
});

test("下書き：選ぶ段階の締め切りで、出していない人は下書きを使う（矛盾するカード・文の無い JOKER は外す）", () => {
  const { st, ps } = room(2, 0);
  st.settings.joker = true;
  startCustom(st, T0);
  for (const p of ps) submitCustom(st, p.id, []);
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.status, "select");
  const a = st.players[0], b = st.players[1];
  // a：使えるカード1枚＋矛盾するカード＋文の無い JOKER
  const flaw = Object.keys(CONTRADICTIONS)[0];
  st.flaws.visible = flaw;
  // 手札の並びは配るたびに変わるので、試す3枚の位置を決めておく（JOKER はほかの位置から外す）
  a.hand = a.hand.filter(c => !c.j);
  a.hand.splice(0, 3, { t: CONTRADICTIONS[flaw][0], by: null, j: false }, { t: "使える長所", by: null, j: false }, { t: "", by: null, j: true });
  const j = 2;
  setDraft(st, a.id, { type: "draft", indices: [0, 1, j, 99, -1, "x"], jokerText: "  " });
  assert.deepEqual(a.draft.indices, [0, 1, j], "範囲外・文字列は捨てる");
  // b：下書きなし → CPU の考え
  assert.equal(onDeadline(st, st.deadline, TIMING), true);
  assert.equal(st.status, "vote");
  assert.deepEqual(a.selected.map(c => c.t), ["使える長所"]);
  assert.equal(a.timedOut, true);
  assert.equal(a.usedDraft, true);
  assert.equal(b.timedOut, true);
  assert.equal(b.usedDraft, false);
  assert.ok(b.selected.length >= 1);
  const v = viewFor(st, b.id, humans(st), T0);
  assert.equal(v.players.find(p => p.id === a.id).usedDraft, true);
});

test("下書き：使えるカードが1枚も無い下書きは使わず CPU の考えで出す。JOKER は文があれば使う", () => {
  const { st, ps } = room(1, 1);
  st.settings.joker = true;
  startCustom(st, T0);
  submitCustom(st, ps[0].id, []);
  advanceIfReady(st, T0, humans(st));
  const a = st.players[0];
  const j = a.hand.findIndex(c => c.j);
  setDraft(st, a.id, { type: "draft", indices: [j], jokerText: "下書きの JOKER" });
  onDeadline(st, st.deadline, TIMING);
  assert.deepEqual(a.selected.map(c => [c.t, c.j]), [["下書きの JOKER", true]]);
  assert.equal(a.usedDraft, true);
});

test("下書き：段階が違う・もう出した人の下書きは無視し、ほかの人には見えない", () => {
  const { st, ps } = room(2, 0);
  setDraft(st, ps[0].id, { type: "draft", cards: [{ kind: "flaw", text: "x" }] });
  assert.equal(st.players[0].draft, null, "ロビーでは無視");
  startCustom(st, T0);
  submitCustom(st, ps[0].id, []);
  setDraft(st, ps[0].id, { type: "draft", cards: [{ kind: "flaw", text: "x" }] });
  assert.equal(st.players[0].draft, null, "出したあとは無視");
  setDraft(st, ps[1].id, { type: "draft", cards: [{ kind: "flaw", text: "ひみつの下書き" }] });
  const other = JSON.stringify(viewFor(st, ps[0].id, humans(st), T0));
  assert.ok(!other.includes("ひみつの下書き"));
  const mine = viewFor(st, ps[1].id, humans(st), T0);
  assert.deepEqual(mine.you.draft, { cards: [{ kind: "flaw", text: "ひみつの下書き" }] });
});

// --- M3：短所の山が尽きたら終える ----------------------------------------------------
test("M3：短所の山が尽きたら、その回で対戦を終える（例外にならない）", () => {
  const { st, ps } = room(2, 0);
  startCustom(st, T0);
  for (const p of ps) submitCustom(st, p.id, []);
  // 配ったあとで山を1枚だけにする（デッキの差し替えが開始と重なった場合など）
  st.deck = { flaws: ["たった1枚"], strengths: STRENGTHS.slice() };
  finishCustom(st, T0, TIMING);
  assert.equal(st.status, "select");
  assert.equal(st.flaws.visible, "たった1枚");
  playToFinal(st);
  assert.equal(st.status, "final");
  assert.equal(st.history.length, 1);
});

// --- M1：切断の猶予 ----------------------------------------------------------------
test("M1：切断した人は graceMs のあいだ待つ。過ぎたら待たない", () => {
  const { st, ps } = room(2, 0);
  startCustom(st, T0);
  const sockets = new Set([ps[0].id]);
  st.players[1].leftAt = T0;
  assert.ok(waitingFor(st, sockets, T0 + TIMING.graceMs - 1).has(ps[1].id));
  assert.ok(!waitingFor(st, sockets, T0 + TIMING.graceMs).has(ps[1].id));
  // 待っている間は、ほかの人が出しても進まない
  submitCustom(st, ps[0].id, []);
  assert.equal(advanceIfReady(st, T0 + 1000, waitingFor(st, sockets, T0 + 1000)), false);
  assert.equal(st.status, "custom");
  assert.equal(advanceIfReady(st, T0 + TIMING.graceMs, waitingFor(st, sockets, T0 + TIMING.graceMs)), true);
  assert.equal(st.status, "select");
});

test("M1：ランダムマッチで一度もつないでいない人は、対戦中の段階では締め切りまで待つ", () => {
  const st = createRoom({ code: "ABCDE", mode: "match", now: T0 });
  const a = addPlayer(st, { name: "a" }), b = addPlayer(st, { name: "b" });
  startCustom(st, T0);
  assert.equal(nobodyCame(st), true);
  a.seen = true;
  assert.equal(nobodyCame(st), false);
  const sockets = new Set([a.id]);
  assert.ok(waitingFor(st, sockets, T0 + 10 * 60 * 1000).has(b.id), "まだ来ていない人を待つ");
  submitCustom(st, a.id, []);
  assert.equal(advanceIfReady(st, T0 + 1000, waitingFor(st, sockets, T0 + 1000)), false, "先に出した人だけで進めない");
  assert.equal(onDeadline(st, st.deadline, TIMING), true, "締め切りで進む");
  assert.equal(st.status, "select");
  // ロビー・最後の段階では、一度も来ていない人は待たない（もう一度のときに外す）
  st.status = "final";
  assert.ok(!waitingFor(st, sockets, T0).has(b.id));
});

test("M1：待つ人が0人なら段階を早送りしない（締め切りで進む）", () => {
  const { st, ps } = room(1, 1);
  startCustom(st, T0);
  submitCustom(st, ps[0].id, []);
  assert.equal(advanceIfReady(st, T0, new Set()), false);
  assert.equal(st.status, "custom");
  assert.equal(onDeadline(st, st.deadline, TIMING), true);
  assert.equal(st.status, "select");
  assert.equal(advanceIfReady(st, T0, new Set()), false, "CPU だけ出していても早送りしない");
  assert.equal(st.status, "select");
});

// --- 自作カードの時間（はじめての人が迷わないための改善 H）------------------------------
test("自作カード：締め切りは60秒。全員が出していなければ60秒の直前までは進まず、60秒で進む", () => {
  assert.equal(CUSTOM_SEC, 60);
  assert.equal(TIMING.customMs, 60 * 1000);
  const { st, ps } = room(2, 0);
  startCustom(st, T0);
  assert.equal(st.deadline, T0 + 60 * 1000);
  submitCustom(st, ps[0].id, []);
  assert.equal(onDeadline(st, T0 + 60 * 1000 - 1, TIMING), false, "60秒より前は締め切りで進めない");
  assert.equal(advanceIfReady(st, T0 + 30 * 1000, humans(st)), false, "まだ出していない人がいる");
  assert.equal(st.status, "custom");
  assert.equal(onDeadline(st, T0 + 60 * 1000, TIMING), true);
  assert.equal(st.status, "select");
});

test("自作カード：全員が出し終えたら、60秒を待たずにすぐ次（長所を選ぶ）へ進む", () => {
  const { st, ps } = room(2, 1);
  startCustom(st, T0);
  submitCustom(st, ps[0].id, [{ kind: "strength", text: "早出し" }]);
  submitCustom(st, ps[1].id, []);
  assert.equal(advanceIfReady(st, T0 + 2000, humans(st)), true);
  assert.equal(st.status, "select");
  assert.equal(st.round, 1);
});

// --- M2：ホストの引き継ぎ -----------------------------------------------------------
test("M2：ホストが切断してから hostGraceMs たつと、つながっている人へ引き継ぐ", () => {
  const { st, ps } = room(3, 0);
  st.players[0].leftAt = T0;
  const sockets = new Set([ps[1].id, ps[2].id]);
  assert.equal(hostAwaySince(st, sockets), T0);
  assert.equal(hostTransferDue(st, sockets, T0 + TIMING.hostGraceMs - 1), false);
  assert.equal(hostTransferDue(st, sockets, T0 + TIMING.hostGraceMs), true);
  assert.equal(pickHost(st, sockets, null), true);
  assert.equal(st.hostId, ps[1].id, "入った順で最初のつながっている人");
  // 誰もつながっていなければ引き継がない
  const { st: s2, ps: q2 } = room(2, 0);
  s2.players[0].leftAt = T0;
  assert.equal(hostTransferDue(s2, new Set(), T0 + 10 * TIMING.hostGraceMs), false);
  assert.equal(pickHost(s2, new Set([q2[1].id]), q2[1].id), true);
  assert.equal(s2.hostId, q2[1].id);
});

test("M2：ホストがつながっていれば引き継がない", () => {
  const { st, ps } = room(2, 0);
  const sockets = new Set(ps.map(p => p.id));
  assert.equal(hostAwaySince(st, sockets), null);
  assert.equal(hostTransferDue(st, sockets, T0 + 10 * TIMING.hostGraceMs), false);
});

test("M2：ランダムマッチでホストが一度も来ないときは、部屋を作った時刻から数える", () => {
  const st = createRoom({ code: "ABCDE", mode: "match", now: T0 });
  addPlayer(st, { name: "a" });
  const b = addPlayer(st, { name: "b" });
  b.seen = true;
  assert.equal(hostAwaySince(st, new Set([b.id])), T0);
});

// --- L4：名前 ----------------------------------------------------------------------
test("L4：上限の長さの同じ名前でも、切り詰めてから番号を付けて重ならない", () => {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  const long = "あいうえおかきくけこさし";
  assert.equal(Array.from(long).length, NAME_MAX_LEN);
  const names = [0, 1, 2, 3].map(() => addPlayer(st, { name: long }).name);
  assert.equal(new Set(names).size, 4, names.join(" | "));
  for (const n of names) assert.ok(Array.from(n).length <= NAME_MAX_LEN, n);
  assert.deepEqual(names, [long, "あいうえおかきくけこさ2", "あいうえおかきくけこさ3", "あいうえおかきくけこさ4"]);
});

test("L4：番号を付けた名前がもう使われていれば、次の番号にする", () => {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  const names = ["A", "A2", "A", "A"].map(n => addPlayer(st, { name: n }).name);
  assert.deepEqual(names, ["A", "A2", "A3", "A4"]);
  assert.equal(uniqueName(st, "B"), "B");
});

test("L4：人は CPU の名前を名乗れない（入るときは既定の名前・名前を変えるときはエラー）", () => {
  for (const n of ["CPU A", "cpu a", "CPU", "ＣＰＵ Ｂ", "cpu-c", "CPU_D", "cpu2", "CPU・A"]) assert.equal(isReservedName(n.normalize("NFKC")), true, n);
  for (const n of ["CPUさん", "AさんCPU", "C P U X", "cpux"]) assert.equal(isReservedName(n), false, n);
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  const a = addPlayer(st, { name: "CPU A" });
  assert.equal(a.name, "プレイヤー1");
  addPlayer(st, { isAI: true });
  assert.equal(renamePlayer(st, a.id, "CPU B"), "その名前は使えません");
  assert.equal(renamePlayer(st, a.id, "ＣＰＵ　Ａ"), "その名前は使えません");
});

test("L4：名前を変えるときも重ならない・空にできない・ロビーだけ", () => {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  const a = addPlayer(st, { name: "あ" }), b = addPlayer(st, { name: "い" });
  assert.equal(renamePlayer(st, b.id, "あ"), "同じ名前の人がいます");
  assert.equal(st.players[1].name, "い");
  assert.equal(renamePlayer(st, b.id, "   "), "名前を入れてください");
  assert.equal(renamePlayer(st, b.id, "う"), null);
  assert.equal(st.players[1].name, "う");
  assert.equal(renamePlayer(st, a.id, "あ"), null, "自分の今の名前にはできる");
  startCustom(st, T0);
  assert.equal(renamePlayer(st, a.id, "え"), "名前を変えられるのはロビーにいる間だけです");
});

// --- L16：もう一度 -------------------------------------------------------------------
test("L16：もう一度で、回・履歴・得点・手札・ポジション・お題・下書きを消し、つながっていない人を外す", () => {
  const { st, ps } = room(3, 1);
  startCustom(st, T0);
  playToFinal(st);
  assert.equal(st.status, "final");
  assert.ok(st.history.length > 0);
  resetToLobby(st, new Set([ps[0].id, ps[1].id]));
  assert.equal(st.status, "lobby");
  assert.equal(st.round, 0);
  assert.deepEqual(st.history, []);
  assert.equal(st.position, null);
  assert.equal(st.flaws.visible, "");
  assert.equal(st.voting, null);
  assert.equal(st.deadline, 0);
  assert.deepEqual(st.flawDeck, []);
  assert.equal(st.players.length, 3, "つながっていない人だけ外し、CPU は残す");
  for (const p of st.players) {
    assert.equal(p.score, 0);
    assert.deepEqual(p.hand, []);
    assert.deepEqual(p.selected, []);
    assert.equal(p.draft, null);
    assert.equal(p.customDone, false);
  }
  const v = viewFor(st, ps[0].id, new Set([ps[0].id]), T0);
  assert.equal(v.round, 0);
  assert.equal(v.history.length, 0);
  assert.equal(v.you.hand.length, 0);
});

// --- 外した人の合言葉 -----------------------------------------------------------------
test("L12：外した人の合言葉（の SHA-256）は KICK_BAN_MAX 件まで、古いものから忘れる", () => {
  const { st } = room(1, 0);
  for (let i = 0; i < KICK_BAN_MAX + 5; i++) banToken(st, "h" + i);
  banToken(st, "h" + (KICK_BAN_MAX + 4));
  assert.equal(st.banned.length, KICK_BAN_MAX);
  assert.equal(isBanned(st, "h0"), false);
  assert.equal(isBanned(st, "h" + (KICK_BAN_MAX + 4)), true);
});

test("見えない文字：「ホスト」とソフトハイフン付きの「ホスト」は同じ名前として重なりを判定する", () => {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  const a = addPlayer(st, { name: "ホスト" });
  const b = addPlayer(st, { name: "ホスト­" });
  assert.equal(a.name, "ホスト");
  assert.equal(b.name, "ホスト2", "見えない文字を消してから重なりを判定する");
  assert.equal(renamePlayer(st, b.id, "ㅤホスト\u{e0041}", T0), "同じ名前の人がいます");
});

// --- 残りの回戦の分を残させる上限・出せるカードが無い回のパス -------------------------------
// 選ぶ段階まで進めた部屋（自作カードなし）
function toSelect(h = 2, c = 0) {
  const r = room(h, c);
  startCustom(r.st, T0);
  for (const p of r.ps) submitCustom(r.st, p.id, []);
  advanceIfReady(r.st, T0, humans(r.st));
  assert.equal(r.st.status, "select");
  return r;
}
// 矛盾しない長所だけの手札にする（n 枚）
const plainHand = n => Array.from({ length: n }, (_, i) => ({ t: "試験の長所" + i, by: null, j: false }));

test("上限：1回に出せるのは「手札 −（残りの回戦 − 1）」枚まで。第1回戦・手札10枚で8枚、最終回戦は手札すべて、最低1枚", () => {
  const { st } = toSelect();
  const p = st.players[0];
  p.hand = plainHand(10);
  assert.equal(st.round, 1);
  assert.equal(restRounds(st), 2);
  assert.equal(maxPick(st, p), 8);
  st.round = 2; assert.equal(maxPick(st, p), 9);
  st.round = 3; assert.equal(maxPick(st, p), 10, "最終回戦は手札すべて");
  st.round = 1; p.hand = plainHand(2); assert.equal(maxPick(st, p), 1, "0以下にはならず、最低1枚");
});

test("上限：超える提出は「今回は○枚まで（あと○回戦あるため）」で拒否し、上限ちょうどは受け付ける", () => {
  const { st } = toSelect();
  const p = st.players[0];
  p.hand = plainHand(10);
  assert.equal(submitSelection(st, p.id, [0, 1, 2, 3, 4, 5, 6, 7, 8], ""), "今回は8枚まで（あと2回戦あるため）");
  assert.equal(p.submitted, false);
  assert.equal(submitSelection(st, p.id, [0, 1, 2, 3, 4, 5, 6, 7], ""), null);
  assert.equal(p.selected.length, 8);
  assert.equal(p.hand.length, 2);
});

test("上限：時間切れの下書きは上限まで切り詰め、CPU の考え（代わりの提出・CPU の参加者）も上限を守る", () => {
  const { st } = toSelect(2, 1);
  const a = st.players[0], b = st.players[1], cpu = st.players[2];
  a.hand = plainHand(10);
  setDraft(st, a.id, { type: "draft", indices: [9, 8, 7, 6, 5, 4, 3, 2, 1, 0], jokerText: "" });
  // CPU の考え：最終回戦で手札3枚・上限まで出させても、手札より多くはならない。第1回戦・手札3枚なら1枚まで
  b.hand = plainHand(3);
  for (let i = 0; i < 30; i++) assert.ok(cpuMove(st, b).indices.length <= maxPick(st, b));
  assert.equal(maxPick(st, b), 1);
  onDeadline(st, st.deadline, TIMING);
  assert.equal(a.selected.length, 8, "下書きは選んだ順に8枚まで");
  assert.deepEqual(a.selected.map(c => c.t), [9, 8, 7, 6, 5, 4, 3, 2].map(i => "試験の長所" + i));
  assert.equal(a.usedDraft, true);
  assert.equal(b.selected.length, 1, "CPU が代わりに出すときも上限まで");
  assert.ok(cpu.selected.length >= 1 && cpu.selected.length <= 8);
});

test("パス：出せるカードが無い人は0枚で提出でき（パス）、投票の候補から外れる。パスした人も投票はできる", () => {
  const { st } = toSelect(3, 0);
  const [a, b, c] = st.players;
  const flaw = Object.keys(CONTRADICTIONS)[0];
  st.flaws.visible = flaw;
  a.hand = CONTRADICTIONS[flaw].slice(0, 1).map(t => ({ t, by: null, j: false }));   // 全部矛盾
  assert.equal(submitSelection(st, a.id, [], ""), null, "出せるカードが無いので0枚で出せる");
  assert.equal(submitSelection(st, b.id, [firstOk(st, b)], ""), null);
  assert.equal(submitSelection(st, c.id, [firstOk(st, c), firstOk(st, c) + 1].filter(i => !isContradicting(c.hand[i].t, [flaw])), ""), null);
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.status, "vote");
  assert.deepEqual(candidates(st).map(p => p.id), [b.id, c.id]);
  const v = viewFor(st, b.id, humans(st), T0);
  assert.equal(v.players.find(p => p.id === a.id).passed, true);
  assert.equal(v.players.find(p => p.id === b.id).passed, false);
  assert.equal(castVote(st, b.id, a.id), "パスした人（出せるカードなし）には投票できません");
  assert.equal(castVote(st, a.id, b.id), null, "パスした人も投票できる");
  assert.equal(castVote(st, b.id, c.id), null);
  assert.equal(castVote(st, c.id, b.id), null);
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.status, "tally");
  assert.equal(st.voting.winnerId, b.id, "2票の b の勝ち");
});

test("パス：同票の「少ない枚数」の決まりにパス（0枚）は絡まない", () => {
  const { st } = toSelect(3, 0);
  const [a, b, c] = st.players;
  b.hand = plainHand(10); c.hand = plainHand(10);
  a.hand = [];   // 手札が無い＝出せるカードなし
  assert.equal(submitSelection(st, a.id, [], ""), null);
  assert.equal(submitSelection(st, b.id, [0], ""), null);
  assert.equal(submitSelection(st, c.id, [0, 1], ""), null);
  advanceIfReady(st, T0, humans(st));
  castVote(st, a.id, b.id); castVote(st, b.id, c.id); castVote(st, c.id, b.id);
  // a に入った票は無い。b 2票・c 1票。さらに a へ票を入れようとしても数えない（拒否される）
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.voting.winnerId, b.id);
  assert.equal(st.voting.counts[a.id], 0);
});

test("パス：候補が0人（全員パス）なら投票を飛ばしてその回は引き分け", () => {
  const { st } = toSelect(2, 0);
  for (const p of st.players) { p.hand = []; assert.equal(submitSelection(st, p.id, [], ""), null); }
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.status, "tally", "投票は飛ばす");
  assert.equal(st.voting.winnerId, null);
  assert.match(st.voting.summary, /全員がパス/);
  assert.ok(st.players.every(p => p.score === 0));
});

test("パス：候補が1人ならその人の勝ち（投票はできるが、結果はその人）。CPU はパスした人に投票しない", () => {
  const { st } = toSelect(2, 1);
  const [a, b, cpu] = st.players;
  a.hand = plainHand(10); b.hand = [];
  // CPU は選ぶ段階の始めにもう出しているので、パスにさせる
  cpu.selected = []; cpu.hand = [];
  assert.equal(submitSelection(st, a.id, [0], ""), null);
  assert.equal(submitSelection(st, b.id, [], ""), null);
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.status, "vote");
  assert.equal(cpu.vote, a.id, "CPU の票は候補（a）へ");
  for (let i = 0; i < 20; i++) assert.equal(cpuVote(st), a.id);
  castVote(st, a.id, a.id); castVote(st, b.id, a.id);
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.voting.winnerId, a.id);
  assert.equal(a.score, 1);
});

// --- 演出の時間を締め切りに足す（カットイン・N長2短のめくる演出）------------------------------
test("演出：カットインと短所②をめくる演出の長さは limits.js の定数（テーマ5秒・回戦5秒・めくる5秒）", () => {
  assert.equal(THEME_CUTIN_SEC, 5);
  assert.equal(ROUND_CUTIN_SEC, 5);
  assert.equal(REVEAL_SEC, 5);
  assert.equal(TIMING.themeCutinMs, 5000);
  assert.equal(TIMING.roundCutinMs, 5000);
  assert.equal(TIMING.revealMs, 5000);
  assert.equal(introMs(1), 10000, "第1回戦はテーマ＋回戦");
  assert.equal(introMs(2), 5000, "2回戦からは回戦だけ");
});

test("演出：第1回戦の長所を選ぶ締め切りは、テーマ5秒＋回戦5秒の後から設定の秒数（演出のあいだは時計を進めない）", () => {
  const { st, ps } = room(2, 0);
  startCustom(st, T0);
  for (const p of ps) submitCustom(st, p.id, []);
  advanceIfReady(st, T0 + 1000, humans(st));
  assert.equal(st.status, "select");
  assert.equal(st.round, 1);
  assert.equal(st.introUntil, T0 + 1000 + 10000);
  assert.equal(st.deadline, T0 + 1000 + 10000 + st.settings.selectSec * 1000);
  // 画面へも渡す（時計を止める時刻と、演出の長さ）
  const v = viewFor(st, ps[0].id, humans(st), T0 + 1000);
  assert.equal(v.introUntil, st.introUntil);
  assert.deepEqual(v.cutinMs, { theme: 5000, round: 5000, reveal: 5000 });
  assert.equal(onDeadline(st, st.deadline - 1, TIMING), false, "演出の分を足した締め切りの直前は進めない");
  assert.equal(onDeadline(st, st.deadline, TIMING), true);
  assert.equal(st.status, "vote");
});

test("演出：2回戦からの長所を選ぶ締め切りは、回戦5秒だけを足す", () => {
  const { st } = room(2, 0);
  startCustom(st, T0);
  for (const p of st.players) submitCustom(st, p.id, []);
  advanceIfReady(st, T0, humans(st));
  for (const p of st.players) submitSelection(st, p.id, [firstOk(st, p)], "J");
  advanceIfReady(st, T0, humans(st));
  for (const p of st.players) castVote(st, p.id, st.players[0].id);
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.status, "tally");
  assert.equal(st.introUntil, 0, "開票には演出が無い");
  for (const p of st.players) p.ready = true;
  advanceIfReady(st, T0 + 2000, humans(st));
  assert.equal(st.round, 2);
  assert.equal(st.introUntil, T0 + 2000 + 5000);
  assert.equal(st.deadline, T0 + 2000 + 5000 + st.settings.selectSec * 1000);
});

test("演出：投票の締め切りは、N長2短だけ短所②をめくる演出の5秒を足す（N長1短は足さない）", () => {
  for (const rule of ["normal", "blackjack"]) {
    const { st } = room(2, 0);
    st.settings.rule = rule;
    startCustom(st, T0);
    for (const p of st.players) submitCustom(st, p.id, []);
    advanceIfReady(st, T0, humans(st));
    const at = T0 + 3000;
    for (const p of st.players) submitSelection(st, p.id, [firstOk(st, p)], "J");
    advanceIfReady(st, at, humans(st));
    assert.equal(st.status, "vote", rule);
    const extra = rule === "blackjack" ? 5000 : 0;
    assert.equal(st.introUntil, at + extra, rule);
    assert.equal(st.deadline, at + extra + st.settings.voteSec * 1000, rule);
  }
});

test("演出：締め切りで自動で出す（下書き・CPU）流れは、演出の分を足しても同じように進む", () => {
  const { st, ps } = room(1, 2);
  st.settings.rule = "blackjack";
  startCustom(st, T0);
  submitCustom(st, ps[0].id, []);
  advanceIfReady(st, T0, humans(st));
  assert.equal(st.status, "select");
  assert.equal(onDeadline(st, st.deadline, TIMING), true);
  assert.equal(st.status, "vote");
  assert.equal(ps[0].timedOut, true, "時間切れで代わりに出した");
  assert.equal(st.flaws.revealed, true);
  assert.equal(onDeadline(st, st.deadline, TIMING), true);
  assert.equal(st.status, "tally");
});
