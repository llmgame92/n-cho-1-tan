// 1台で遊ぶ版（local/public/js/）のうち、DOM を使わない部分（ゲームの決まり・CPU・結果画像の並べ方・保存の読み書き）。
import test from "node:test";
import assert from "node:assert/strict";
import { FLAWS, STRENGTHS, CONTRADICTIONS, POSITIONS } from "../../shared/cards.js";
import {
  hashtagPart, soloThemeTag, soloShareText, rankPlayers, defaultPlayerName, isDefaultName, deckShortage, deckRequirement,
  countVotes, tieBreakByCardCount, cardBlocked, strengthCard, jokerCard, shuffle
} from "../../local/public/js/rules.js";
import { cpuMove, cpuVote, cpuJokerText } from "../../local/public/js/cpu.js";
import { wrapLines, cardLayout } from "../../local/public/js/share-image.js";
import {
  loadDeck, saveDeck, loadSoundOn, saveSoundOn, DECK_STORAGE_KEY,
  loadGuideSeen, saveGuideSeen, loadHintsSeen, saveHintSeen, GUIDE_STORAGE_KEY, HINTS_STORAGE_KEY
} from "../../local/public/js/storage.js";
import { newSolo } from "../../local/public/js/state.js";

function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("ハッシュタグ：「、」「。」・記号・空白・絵文字でタグが切れないように、文字・数字・_ 以外を除く", () => {
  assert.equal(hashtagPart("LINEの返信が3日後"), "LINEの返信が3日後");
  assert.equal(hashtagPart("遅刻する、謝らない。"), "遅刻する謝らない");
  assert.equal(hashtagPart("企業のTwitterをフォロー＆リツイートしている（リア垢）"), "企業のTwitterをフォローリツイ");   // 18文字まで
  assert.equal(hashtagPart("a b　c!?😀#x_y"), "abcx_y");
  assert.equal(hashtagPart("ガ゙"), "ガ゙");   // 結合文字（濁点）は残す
  assert.equal(Array.from(hashtagPart("あ".repeat(30))).length, 18);
  const solo = Object.assign(newSolo(), { position: POSITIONS[0], visibleFlaw: "遅刻する、謝らない。" });
  assert.equal(soloThemeTag(solo), "#N長1短_" + POSITIONS[0].name + "_遅刻する謝らない");
});

test("ソロの投稿文：改行のあるコメントもそのまま入り、見えない文字は除かれる", () => {
  const solo = Object.assign(newSolo(), {
    position: POSITIONS[1], visibleFlaw: FLAWS[0], hiddenFlaw: FLAWS[1], hiddenRevealed: true,
    selectedCards: [{ text: STRENGTHS[0], isJoker: false }, { text: "自作の切り札", isJoker: true }],
    comment: "1行目\n\u202e2行目\u200b"
  });
  const text = soloShareText(solo);
  assert.match(text, /短所②：/);
  assert.match(text, /・\[JOKER\] 自作の切り札/);
  assert.match(text, /「1行目\n2行目」/);
  assert.ok(!/[\u200b\u202e]/.test(text));
});

test("最終結果の順位：同点は同じ順位（1位・1位・3位）", () => {
  const players = [{ name: "A", score: 1 }, { name: "B", score: 2 }, { name: "C", score: 2 }, { name: "D", score: 0 }];
  const r = rankPlayers(players).map(x => [x.player.name, x.rank, x.isTop]);
  assert.deepEqual(r, [["B", 1, true], ["C", 1, true], ["A", 3, false], ["D", 4, false]]);
  assert.deepEqual(rankPlayers([{ name: "A", score: 0 }, { name: "B", score: 0 }]).map(x => x.rank), [1, 1]);
});

test("名前の既定値：P1 を CPU にすると「あなた」のままにせず、空いている CPU の名前にする", () => {
  const players = [{ name: "あなた", isAI: false }, { name: "CPU A", isAI: true }, { name: "CPU B", isAI: true }, { name: "CPU C", isAI: true }];
  assert.equal(defaultPlayerName(0, true, players), "CPU D");
  assert.equal(defaultPlayerName(0, false, players), "あなた");
  assert.equal(defaultPlayerName(2, false, players), "プレイヤー3");
  assert.equal(defaultPlayerName(3, true, [{ name: "CPU C" }, { name: "CPU A" }, { name: "CPU B" }, { name: "x" }]), "CPU D");
  assert.ok(isDefaultName("あなた", 0, players));
  assert.ok(isDefaultName("CPU B", 2, players));
  assert.ok(isDefaultName("  ", 1, players));
  assert.ok(!isDefaultName("たろう", 0, players));
});

test("デッキの枚数が足りるか：ルール・JOKER・人数で必要な枚数が変わる", () => {
  const setup = { rule: "blackjack", soloJoker: true, multiJoker: false, playerCount: 4 };
  assert.deepEqual(deckRequirement(setup, "solo"), { flaws: 2, strengths: 9 });
  assert.deepEqual(deckRequirement(setup, "multi"), { flaws: 6, strengths: 40 });
  assert.equal(deckShortage(setup, "solo", { flaws: 2, strengths: 9 }), "");
  assert.equal(deckShortage(setup, "multi", { flaws: 5, strengths: 39 }), "デッキが足りません（短所があと1枚・長所があと1枚必要です）");
});

test("投票の集計と、同票を枚数で決める", () => {
  const votes = [{ targetIdx: 0 }, { targetIdx: 1 }, { targetIdx: 1 }, { targetIdx: 0 }, { targetIdx: 9 }];
  assert.deepEqual(countVotes([0, 1, 2], votes), { counts: { 0: 2, 1: 2, 2: 0 }, max: 2, tops: [0, 1] });
  const players = [{ selected: [1, 2] }, { selected: [1] }, { selected: [1] }];
  assert.deepEqual(tieBreakByCardCount([0, 1], players), { minLen: 1, winners: [1] });
  assert.deepEqual(tieBreakByCardCount([1, 2], players), { minLen: 1, winners: [1, 2] });
});

test("手札のカードは { text, isJoker }：自作カードの文が \"__JOKER__\" でも JOKER にならない", () => {
  const fake = strengthCard("__JOKER__");
  assert.equal(fake.isJoker, false);
  assert.equal(jokerCard().isJoker, true);
  const move = cpuMove({ hand: [fake], flaw: FLAWS[0], isBlackjack: false, roundsLeft: 1, positionName: POSITIONS[0].name }, seeded(1));
  assert.deepEqual(move, { indices: [0], jokerText: "" });
});

test("Object.prototype の名前の短所・長所でも、矛盾の判定・CPU が例外にならない", () => {
  for (const name of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
    assert.equal(cardBlocked(strengthCard(name), [name]), false);
    const hand = [strengthCard(name), strengthCard(STRENGTHS[0]), jokerCard()];
    const move = cpuMove({ hand, flaw: name, isBlackjack: true, roundsLeft: 2, positionName: name }, seeded(2));
    assert.ok(move.indices.length >= 1);
    const vote = cpuVote({ players: [{ selected: hand }, { selected: [] }], candidates: [0, 1], activeFlaws: [name] }, seeded(3));
    assert.ok(vote === 0 || vote === 1);
  }
  assert.equal(typeof cpuJokerText("constructor", "x", seeded(4)), "string");
});

test("CPU は矛盾するカードを出さず、最終回戦は2枚以上出す", () => {
  const flaw = Object.keys(CONTRADICTIONS)[0];
  const blocked = CONTRADICTIONS[flaw];
  for (let seed = 1; seed <= 200; seed++) {
    const rnd = seeded(seed);
    const hand = shuffle(STRENGTHS, rnd).slice(0, 9).concat(blocked).map(strengthCard).concat([jokerCard()]);
    for (const roundsLeft of [3, 2, 1]) {
      const m = cpuMove({ hand, flaw, isBlackjack: seed % 2 === 0, roundsLeft, positionName: POSITIONS[seed % 5].name }, rnd);
      assert.ok(m.indices.length >= 1);
      assert.ok(m.indices.every(i => !blocked.includes(hand[i].text)));
      if (roundsLeft === 1) assert.ok(m.indices.length >= 2);
      if (m.indices.some(i => hand[i].isJoker)) assert.ok(m.jokerText);
    }
  }
});

test("結果画像の折り返し：収まらなければ最後の行を「…」にする（改行で3行以上のコメントも）", () => {
  const measure = s => Array.from(s).length * 10;   // 1文字10px
  assert.deepEqual(wrapLines(measure, "", 100, 2), []);
  assert.deepEqual(wrapLines(measure, "あいうえお", 100, 2), ["あいうえお"]);
  assert.deepEqual(wrapLines(measure, "あいうえおかきくけこさしす", 100, 2), ["あいうえおかきくけこ", "さしす"]);
  assert.deepEqual(wrapLines(measure, "あ".repeat(25), 100, 2), ["あ".repeat(10), "あ".repeat(9) + "…"]);
  assert.deepEqual(wrapLines(measure, "1行目\n2行目\n3行目", 100, 2), ["1行目", "2行目…"]);
  assert.deepEqual(wrapLines(measure, "1行目\n2行目", 100, 2), ["1行目", "2行目"]);
  assert.deepEqual(wrapLines(measure, "a\n\nb", 100, 3), ["a", "", "b"]);
  assert.deepEqual(wrapLines(measure, "😀".repeat(12), 100, 1), ["😀".repeat(9) + "…"]);
});

test("結果画像の長所カードの並べ方：10枚まで、どの枚数でも全部を3行以内に描く", () => {
  for (let count = 1; count <= 10; count++) {
    const { cols, rows } = cardLayout(count);
    assert.ok(cols * rows >= count, String(count));
    assert.ok(rows <= 3, String(count));
  }
  assert.deepEqual(cardLayout(10), { cols: 4, rows: 3 });
});

test("保存の読み書き：壊れた JSON は「読めなかった」として扱い、重複などは直して読む", () => {
  const mem = new Map();
  globalThis.window = { localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } };
  try {
    assert.equal(loadDeck().status, "empty");
    mem.set(DECK_STORAGE_KEY, "{壊れた");
    assert.equal(loadDeck().status, "corrupt");
    mem.set(DECK_STORAGE_KEY, JSON.stringify({ flaws: { added: ["x", "x", FLAWS[0]], removed: [FLAWS[0], FLAWS[0]] }, strengths: {} }));
    const r = loadDeck();
    assert.equal(r.status, "ok");
    assert.deepEqual(r.edit.flaws, { added: ["x"], removed: [] });
    assert.equal(saveDeck(r.edit), true);
    assert.equal(loadSoundOn(), true);
    saveSoundOn(false);
    assert.equal(loadSoundOn(), false);
    globalThis.window = { get localStorage() { throw new Error("SecurityError"); } };
    assert.equal(loadDeck().status, "unavailable");
    assert.equal(saveDeck(r.edit), false);
    assert.equal(loadSoundOn(), true);
  } finally {
    delete globalThis.window;
  }
});

test("保存の読み書き：遊び方ガイドと初回だけのヒントは、見たかどうかだけを残す（壊れた値・知らない名前は読まない）", () => {
  const mem = new Map();
  globalThis.window = { localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } };
  try {
    assert.equal(loadGuideSeen(), false);
    saveGuideSeen();
    assert.equal(mem.get(GUIDE_STORAGE_KEY), "seen");
    assert.equal(loadGuideSeen(), true);

    assert.deepEqual([...loadHintsSeen()], []);
    saveHintSeen("pick");
    saveHintSeen("知らない名前");
    assert.deepEqual(JSON.parse(mem.get(HINTS_STORAGE_KEY)), { pick: true });
    saveHintSeen("vote");
    assert.deepEqual([...loadHintsSeen()].sort(), ["pick", "vote"]);
    mem.set(HINTS_STORAGE_KEY, "{壊れた");
    assert.deepEqual([...loadHintsSeen()], []);
    mem.set(HINTS_STORAGE_KEY, JSON.stringify({ pick: "yes", vote: true, other: true }));
    assert.deepEqual([...loadHintsSeen()], ["vote"]);

    // localStorage が使えない環境では、毎回自動で出し続けないように「見た」として扱う
    globalThis.window = { get localStorage() { throw new Error("SecurityError"); } };
    assert.equal(loadGuideSeen(), true);
    assert.deepEqual([...loadHintsSeen()].sort(), ["pick", "vote"]);
    saveGuideSeen();
    saveHintSeen("pick");
  } finally {
    delete globalThis.window;
  }
});
