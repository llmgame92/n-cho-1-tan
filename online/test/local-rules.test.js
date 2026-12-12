// 1台で遊ぶ版（local/public/js/rules.js・cpu.js）の対戦の決まり：
//   1回に出せる枚数の上限（残りの回戦に1枚ずつ残す）と、出せるカードが無い回のパス（投票の候補から外す）
import test from "node:test";
import assert from "node:assert/strict";
import { maxPlayable, maxPlayableText, isPass, voteCandidates, tieBreakByCardCount, strengthCard, jokerCard } from "../../local/public/js/rules.js";
import { cpuMove } from "../../local/public/js/cpu.js";
import { STRENGTHS, FLAWS } from "../../shared/cards.js";

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const P = (n, name = "x") => ({ name, selected: Array.from({ length: n }, (_, i) => strengthCard("長所" + i)) });

test("上限：手札の枚数 −（残りの回戦の数 − 1）。残りの回戦の数は今の回を含み、最低でも1枚", () => {
  assert.equal(maxPlayable(10, 3), 8);   // 第1回戦・手札10枚
  assert.equal(maxPlayable(9, 2), 8);    // 第2回戦・前の回に1枚出した
  assert.equal(maxPlayable(2, 2), 1);
  assert.equal(maxPlayable(7, 1), 7);    // 最終回戦は手札すべて
  assert.equal(maxPlayable(1, 3), 1);    // 足りなくても最低1枚
  assert.equal(maxPlayable(0, 1), 1);
  assert.equal(maxPlayable(10, 0), 10);  // 変な値は「最終回戦」として扱う
  assert.equal(maxPlayableText(10, 3), "あと2回戦あるので、今回は8枚まで");
  assert.equal(maxPlayableText(6, 1), "最終回戦なので、今回は手札すべて（6枚）まで");
});

test("CPU：どの回でも上限（maxPlayable）を超えて出さない", () => {
  const rnd = seeded(7);
  for (let trial = 0; trial < 400; trial++) {
    const roundsLeft = 1 + (trial % 3);
    const size = 1 + (trial % 10);
    const hand = STRENGTHS.slice(trial % 20, trial % 20 + size).map(strengthCard);
    if (trial % 4 === 0) hand.push(jokerCard());
    const move = cpuMove({ hand, flaw: FLAWS[trial % FLAWS.length], isBlackjack: trial % 2 === 0, roundsLeft, positionName: "友達" }, rnd);
    assert.ok(move.indices.length <= maxPlayable(hand.length, roundsLeft), JSON.stringify({ trial, n: move.indices.length, size: hand.length, roundsLeft }));
    assert.equal(new Set(move.indices).size, move.indices.length);
  }
  // 手札2枚・残り2回戦なら1枚だけ
  const two = [strengthCard(STRENGTHS[0]), strengthCard(STRENGTHS[1])];
  for (let s = 0; s < 50; s++) {
    const m = cpuMove({ hand: two, flaw: FLAWS[0], isBlackjack: true, roundsLeft: 2, positionName: "友達" }, seeded(s));
    assert.ok(m.indices.length <= 1);
  }
});

test("パス：出したカードが0枚の人はパス。投票の候補から外す（パスした人も投票はできる）", () => {
  const players = [P(2, "A"), P(0, "B"), P(1, "C"), P(0, "D")];
  assert.equal(isPass(players[1]), true);
  assert.equal(isPass(players[0]), false);
  assert.deepEqual(voteCandidates(players), [0, 2]);
  // 候補が1人・0人
  assert.deepEqual(voteCandidates([P(0), P(3), P(0)]), [1]);
  assert.deepEqual(voteCandidates([P(0), P(0)]), []);
});

test("同票の決着（枚数の少ない人）にパスが絡まない", () => {
  const players = [P(2, "A"), P(0, "B"), P(2, "C")];
  // 候補にパスの人が紛れても、0枚が「一番少ない」にはならない
  assert.deepEqual(tieBreakByCardCount([0, 1, 2], players), { minLen: 2, winners: [0, 2] });
  assert.deepEqual(tieBreakByCardCount([1], players), { minLen: 0, winners: [] });
  assert.deepEqual(tieBreakByCardCount([0, 2], [P(1), P(0), P(3)]), { minLen: 1, winners: [0] });
});
