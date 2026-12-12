// 各参加者へ送る state（core/src/view.js）が、どの段階でも秘密を漏らさないこと。
import test from "node:test";
import assert from "node:assert/strict";
import {
  createRoom, addPlayer, startCustom, submitCustom, setDraft, submitSelection, castVote, advanceIfReady, banToken
} from "../core/src/phases.js";
import { isContradicting } from "../core/src/rules.js";
import { viewFor } from "../core/src/view.js";
import { VERSION } from "../core/src/appid.js";

const T0 = 1_700_000_000_000;

// 漏れてはいけないものを全部仕込んだ部屋を、段階ごとに取り出す
function* phasesOfAGame() {
  const st = createRoom({ code: "ABCDE", mode: "room", now: T0 });
  st.settings.rule = "blackjack";
  st.settings.joker = true;
  const a = addPlayer(st, { name: "あ" }), b = addPlayer(st, { name: "い" });
  addPlayer(st, { isAI: true });
  a.seen = b.seen = true;
  banToken(st, "ban-hash-secret");
  const ids = new Set([a.id, b.id]);
  yield ["lobby", st, a, b];
  startCustom(st, T0);
  submitCustom(st, a.id, [{ kind: "strength", text: "あの自作の長所ひみつ" }, { kind: "flaw", text: "あの自作の短所ひみつ" }]);
  setDraft(st, b.id, { type: "draft", cards: [{ kind: "flaw", text: "いの下書きひみつ" }] });
  yield ["custom", st, a, b];
  submitCustom(st, b.id, []);
  advanceIfReady(st, T0, ids);
  const pick = p => p.hand.findIndex(c => !c.j && !isContradicting(c.t, [st.flaws.visible]));
  submitSelection(st, a.id, [pick(a)], "");
  setDraft(st, b.id, { type: "draft", indices: [0], jokerText: "いの JOKER 下書きひみつ" });
  yield ["select", st, a, b];
  submitSelection(st, b.id, [pick(b)], "");
  advanceIfReady(st, T0, ids);
  castVote(st, a.id, b.id);
  yield ["vote", st, a, b];
  castVote(st, b.id, a.id);
  advanceIfReady(st, T0, ids);
  yield ["tally", st, a, b];
  for (const p of st.players) p.ready = true;
  advanceIfReady(st, T0, ids);
  for (let r = 0; r < 4 && st.status !== "final"; r++) {
    for (const p of st.players) if (!p.submitted) submitSelection(st, p.id, [pick(p)], "");
    advanceIfReady(st, T0, ids);
    for (const p of st.players) if (!p.vote) castVote(st, p.id, a.id);
    advanceIfReady(st, T0, ids);
    for (const p of st.players) p.ready = true;
    advanceIfReady(st, T0, ids);
  }
  yield ["final", st, a, b];
}

test("⑫ どの段階でも：合言葉・外した人の一覧・短所の山・他人の手札・他人の下書き・他人の自作カードを渡さない", () => {
  const seen = [];
  for (const [phase, st, a, b] of phasesOfAGame()) {
    seen.push(phase);
    assert.equal(st.status, phase);
    const ids = new Set([a.id, b.id]);
    const v = viewFor(st, b.id, ids, T0);
    const json = JSON.stringify(v);
    assert.equal(v.version, VERSION);
    for (const p of st.players) if (p.token) assert.ok(!json.includes(p.token), phase + "：合言葉");
    assert.ok(!json.includes("ban-hash-secret"), phase + "：外した人の一覧");
    assert.ok(!("banned" in v) && !("flawDeck" in v), phase);
    // 他人の自作カードは、配られる前（ロビー・自作カードの段階）には見えない（配られた後は、手札・出したカードとして見える）
    if (phase === "lobby" || phase === "custom") {
      assert.ok(!json.includes("あの自作の長所ひみつ") && !json.includes("あの自作の短所ひみつ"), phase + "：他人の自作カード");
    }
    // 他人の手札は枚数だけ
    for (const p of v.players) {
      assert.ok(!("hand" in p) && !("token" in p) && !("draft" in p) && !("vote" in p) && !("custom" in p), phase);
    }
    // 他人の下書きは、どの段階でも見えない
    const va = JSON.stringify(viewFor(st, a.id, ids, T0));
    assert.ok(!va.includes("いの下書きひみつ") && !va.includes("いの JOKER 下書きひみつ"), phase + "：他人の下書き");
    // まだお題に出ていない短所（山の中）は出さない
    for (const f of st.flawDeck) {
      if (st.history.some(h => h.flaw === f.t || h.hidden === f.t) || st.flaws.visible === f.t || st.flaws.hidden === f.t) continue;
      assert.ok(!json.includes(JSON.stringify(f.t)), phase + "：山の短所 " + f.t);
    }
  }
  assert.deepEqual(seen, ["lobby", "custom", "select", "vote", "tally", "final"]);
});

test("⑫ 選ぶ段階：他人の出したカードは見えず、伏せた2枚目の短所も見えない", () => {
  for (const [phase, st, a, b] of phasesOfAGame()) {
    if (phase !== "select") continue;
    const v = viewFor(st, b.id, new Set([a.id, b.id]), T0);
    const other = v.players.find(p => p.id === a.id);
    assert.equal(other.submitted, true);
    assert.equal(other.selected, null);
    assert.equal(v.flaws.hasHidden, true);
    assert.equal(v.flaws.hidden, null);
    assert.equal(v.flaws.hiddenBy, null);
    assert.ok(!JSON.stringify(v).includes(JSON.stringify(st.flaws.hidden)));
    const chosen = st.players.find(p => p.id === a.id).selected.map(c => c.t);
    for (const t of chosen) assert.ok(!JSON.stringify(v.players).includes(JSON.stringify(t)) || v.you.hand.some(c => c.t === t), t);
  }
});

test("⑫ 投票の段階：誰が誰に入れたか・票数は見えない（入れたかどうかだけ）。開票から見える", () => {
  for (const [phase, st, a, b] of phasesOfAGame()) {
    const v = viewFor(st, b.id, new Set([a.id, b.id]), T0);
    if (phase === "vote") {
      assert.equal(v.voting, null);
      assert.equal(v.players.find(p => p.id === a.id).voted, true);
      assert.ok(!("vote" in v.players.find(p => p.id === a.id)));
      assert.equal(v.you.vote, null, "自分の票だけは見える（まだ入れていない）");
      assert.equal(v.flaws.hidden, st.flaws.hidden, "投票の段階で伏せた短所をめくる");
      // 出したカードは見える
      assert.ok(v.players.every(p => Array.isArray(p.selected)));
    }
    if (phase === "tally") {
      assert.ok(v.voting && v.voting.votes.length === st.players.length);
      assert.ok(v.voting.counts[b.id] >= 1, "A は B に入れた（CPU の票は毎回変わる）");
      assert.equal(Object.values(v.voting.counts).reduce((x, y) => x + y, 0), st.players.length);
    }
    if (phase === "final") {
      assert.ok(Array.isArray(v.ranking));
      assert.ok(v.players.every(p => Array.isArray(p.leftover)));
      for (const p of v.players) for (const c of p.leftover) if (c.j) assert.equal(c.t, "");
    }
  }
});

test("viewFor は state を書き換えない（同じものを何度作っても同じ）", () => {
  for (const [phase, st, a, b] of phasesOfAGame()) {
    const before = JSON.stringify(st);
    const ids = new Set([a.id, b.id]);
    const v1 = JSON.stringify(viewFor(st, b.id, ids, T0));
    const v2 = JSON.stringify(viewFor(st, b.id, ids, T0));
    assert.equal(v1, v2, phase);
    assert.equal(JSON.stringify(st), before, phase);
  }
});

test("参加者でない人（外された直後など）にも例外にならず、you は null", () => {
  for (const [, st, a] of phasesOfAGame()) {
    const v = viewFor(st, "p-unknown", new Set([a.id]), T0);
    assert.equal(v.you, null);
    assert.equal(v.youId, "p-unknown");
  }
});
