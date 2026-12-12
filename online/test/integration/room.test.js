// 結合試験：部屋（GameRoom）を、手元の wrangler dev と本物の WebSocket で確かめる。
// 番号（①〜⑬）は依頼の試験の番号。時間は core/wrangler.test.jsonc の TEST_TIMING（短くしてある）。
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { startServer, newRoom, join, connect, api, sleep, uncaught, TIMING, ADMIN_TOKEN } from "./server.js";
import { playToFinal, okIndex } from "./play.js";
import { FLAWS } from "../../core/src/data.js";
import { NAME_MAX_LEN } from "../../core/src/limits.js";

let srv;
before(async () => { srv = await startServer(); });
after(async () => { if (srv) await srv.cleanup(); });

const deckCode = obj => "z" + zlib.deflateRawSync(Buffer.from(JSON.stringify(obj))).toString("base64url");
const closeAll = cs => cs.forEach(c => c.close());

async function lobby(names = ["A", "B"]) {
  const code = await newRoom();
  const cs = [];
  for (const n of names) cs.push(await join(code, { name: n }));
  await Promise.all(cs.map(c => c.waitFor(s => s.players.length === names.length)));
  return { code, cs };
}

test("① 自作の短所が constructor・__proto__ でも最後まで進む", async () => {
  const mark = srv.log().length;
  const { cs: [a, b] } = await lobby();
  a.send({ type: "addCpu" });
  await a.waitFor(s => s.players.length === 3);
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  a.send({ type: "custom", cards: [{ kind: "flaw", text: "constructor" }, { kind: "flaw", text: "toString" }] });
  b.send({ type: "custom", cards: [{ kind: "flaw", text: "__proto__" }] });
  const s = await a.waitFor(x => x.status === "select");
  assert.ok(["constructor", "toString", "__proto__"].includes(s.flaws.visible), s.flaws.visible);
  const fin = await playToFinal([a, b]);
  assert.deepEqual(fin.history.map(h => h.flaw).sort(), ["__proto__", "constructor", "toString"]);
  assert.deepEqual(uncaught(srv, mark), []);
  closeAll([a, b]);
});

test("① 共有デッキの短所が valueOf・hasOwnProperty でも最後まで進む", async () => {
  const mark = srv.log().length;
  const { cs: [a, b] } = await lobby();
  const deck = { v: 1, f: { a: ["valueOf", "hasOwnProperty", "constructor"], r: FLAWS.map((_, i) => i) }, s: { a: [], r: [] } };
  a.send({ type: "deck", code: deckCode(deck) });
  await a.waitFor(s => s.deck.shared && s.deck.flaws === 3);
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  const fin = await playToFinal([a, b]);
  assert.deepEqual(fin.history.map(h => h.flaw).sort(), ["constructor", "hasOwnProperty", "valueOf"]);
  assert.deepEqual(uncaught(srv, mark), []);
  closeAll([a, b]);
});

test("④ 1人＋CPU：0.3秒切れてつなぎ直しても、同じ段階・同じ回のまま（早送りしない）", async () => {
  const { code, cs: [a] } = await lobby(["A"]);
  a.send({ type: "addCpu" });
  await a.waitFor(s => s.players.length === 2);
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  a.send({ type: "custom", cards: [] });
  const s1 = await a.waitFor(s => s.status === "select");
  const tSel = Date.now();
  const hand = JSON.stringify(s1.you.hand);
  a.close();
  await sleep(300);
  const a2 = await join(code, { name: "A", token: a.token });
  assert.equal(a2.pid, a.pid);
  const s2 = a2.last();
  assert.equal(s2.status, "select");
  assert.equal(s2.round, s1.round);
  assert.equal(JSON.stringify(s2.you.hand), hand);
  // 猶予（graceMs）を過ぎても、人が0人なら早送りしない（CPU は出し終えているが、締め切りまで待つ）
  a2.close();
  const checkAfter = TIMING.graceMs + 400;
  if (Date.now() - tSel + checkAfter < s1.deadline - s1.now - 300) {
    await sleep(checkAfter);
    assert.equal((await api("/api/rooms/" + code)).body.status, "select", "猶予を過ぎて人が0人でも早送りしない");
  }
  const a3 = await join(code, { name: "A", token: a.token });
  assert.ok(a3.last().round === 1 && ["select", "vote"].includes(a3.last().status), a3.last().status);
  a3.close();
});

test("⑤ ホストが抜けたら、ほかの人がホストになって「もう一度」を押せる", async () => {
  const { cs: [a, b] } = await lobby();
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  await playToFinal([a, b]);
  a.close(); // ホストが抜ける
  await b.waitFor(s => !s.players.find(p => p.id === a.pid).connected);
  // 切断してすぐの「もう一度」では横取りできない（ホストの切断から hostGraceMs までは移さない）
  b.send({ type: "start" });
  await b.waitMsg(m => m.type === "error", 5000, "takeover refused");
  assert.equal(b.errors.at(-1).message, "開始できるのはホストだけです");
  assert.equal(b.last().status, "final");
  await sleep(TIMING.hostGraceMs + 300);
  b.send({ type: "start" }); // もう一度：hostGraceMs たったので、押した人がホスト（引き継ぎ済みか、その場で移る）
  const s = await b.waitFor(x => x.status === "lobby");
  assert.equal(s.hostId, b.pid);
  assert.equal(s.round, 0);
  assert.equal(s.history.length, 0);
  assert.ok(s.players.every(p => p.score === 0));
  b.send({ type: "addCpu" });
  b.send({ type: "start" });
  await b.waitFor(x => x.status === "custom");
  b.close();
});

test("⑤ ロビーでホストが切断したら hostGraceMs 後に引き継ぐ。新しい人が入っても、その場では引き継がない", async () => {
  const { code, cs: [a, b] } = await lobby();
  a.close();
  const t0 = Date.now();
  const s = await b.waitFor(x => x.hostId === b.pid, TIMING.hostGraceMs + 5000, "host transfer");
  assert.ok(Date.now() - t0 >= TIMING.hostGraceMs - 300, "早すぎる引き継ぎ: " + (Date.now() - t0));
  assert.equal(s.hostId, b.pid);
  // 新しい人が入ったとき
  const { code: code2, cs: [c, d] } = await lobby(["C", "D"]);
  c.close();
  await d.waitFor(x => !x.players.find(p => p.id === c.pid).connected);
  const t1 = Date.now();
  const e = await join(code2, { name: "E" });
  assert.equal(e.last().hostId, c.pid, "入室ではホストを移さない（入り直しで横取りできない）");
  await e.waitFor(x => x.hostId === d.pid, TIMING.hostGraceMs + 5000, "host transfer after grace");
  assert.ok(Date.now() - t1 >= TIMING.hostGraceMs - 1500, "hostGraceMs を待ってから、入った順で最初のつながっている人へ移る");
  closeAll([b, d, e]);
  void code;
});

test("鍵：ホストが鍵をかけると新しい人は 4005 で閉じ、合言葉で戻る人は入れる。鍵を外せば入れる", async () => {
  const { code, cs: [a, b] } = await lobby();
  b.send({ type: "lock", on: true });
  await b.waitMsg(m => m.type === "error" && m.message === "鍵をかけられるのはホストだけです", 5000, "guest lock refused");
  a.send({ type: "lock", on: true });
  await b.waitFor(x => x.locked === true, 5000, "locked");
  const n = await join(code, { name: "新しい人" });
  assert.equal(n.pid, null);
  assert.deepEqual(n.errors[0], { type: "error", fatal: true, message: "この部屋には、いま新しい人は入れません（ホストが鍵をかけています）" });
  assert.equal((await n.waitClose()).code, 4005);
  b.close();
  await a.waitFor(x => !x.players.find(p => p.id === b.pid).connected);
  const b2 = await join(code, { name: "B", token: b.token });
  assert.equal(b2.pid, b.pid, "合言葉で戻る人は鍵の間も入れる");
  assert.equal(b2.last().locked, true);
  a.send({ type: "lock", on: false });
  await b2.waitFor(x => x.locked === false, 5000, "unlocked");
  const n2 = await join(code, { name: "あとの人" });
  assert.ok(n2.pid, "鍵を外せば入れる");
  closeAll([a, b2, n2]);
});

test("⑥ デッキの差し替えと開始を続けて送っても例外にならない", async () => {
  const mark = srv.log().length;
  for (let i = 0; i < 3; i++) {
    const { cs: [a, b] } = await lobby();
    const deck = { v: 1, f: { a: ["差し替えの短所" + i], r: [] }, s: { a: [], r: [] } };
    a.send({ type: "deck", code: deckCode(deck) });
    a.send({ type: "start" });
    a.send({ type: "deck", code: null });
    const s = await a.waitFor(x => x.status === "custom");
    assert.equal(s.deck.shared, true, "開始の後のデッキの変更は断る");
    assert.ok(a.errors.some(m => m.message === "デッキを変えられるのはホストだけです"));
    closeAll([a, b]);
  }
  assert.deepEqual(uncaught(srv, mark), []);
});

test("③ ランダムマッチ相当：先に来た人が自作カードをすぐ出しても、後から来た人も自作カードを入れられる", async () => {
  // matchmaker を通すと待ち時間がかかるので、部屋の待ち方だけを確かめる（ランダムマッチの組み方は match.test.js）
  const m1 = connect("/api/match", "M1"); await m1.open; m1.send({ type: "hello", name: "M1" });
  const m2 = connect("/api/match", "M2"); await m2.open; m2.send({ type: "hello", name: "M2" });
  const [g1, g2] = await Promise.all([m1, m2].map(m => m.waitMsg(x => x.type === "matched", TIMING.pairWaitMs + 8000)));
  assert.equal(g1.code, g2.code);
  const a = await join(g1.code, { name: "M1", token: g1.token });
  assert.equal(a.last().status, "custom");
  a.send({ type: "custom", cards: [] });
  await a.waitFor(s => s.players.find(p => p.id === a.pid).customDone);
  await sleep(800);
  assert.equal(a.last().status, "custom", "まだ来ていない人を待つ");
  const b = await join(g1.code, { name: "M2", token: g2.token });
  assert.equal(b.last().status, "custom", "後から来た人も自作カードの段階");
  b.send({ type: "custom", cards: [{ kind: "strength", text: "あとから入れた長所" }] });
  await Promise.all([a, b].map(c => c.waitFor(s => s.status === "select")));
  closeAll([a, b]);
});

test("⑦ 最後の人が切れてから idleCloseMs は部屋が残り、過ぎたら片付く（つながっている間は消えない）", async () => {
  const { code, cs: [a] } = await lobby(["A"]);
  await sleep(TIMING.idleCloseMs + 1000); // つながっている間は、作ってから idleCloseMs を過ぎても消えない
  assert.equal((await api("/api/rooms/" + code)).status, 200);
  a.close();
  await sleep(TIMING.idleCloseMs - 1500);
  assert.equal((await api("/api/rooms/" + code)).status, 200, "最後の人が切れてから idleCloseMs までは残る");
  await sleep(4000);
  assert.equal((await api("/api/rooms/" + code)).status, 404);
});

test("⑨ null の JSON・形の違うメッセージ・constructor という種類は無視する（例外にも 503 にもならない）", async () => {
  const mark = srv.log().length;
  const { cs: [a, b] } = await lobby();
  const n = a.states.length;
  // 1秒に10通を超えると 4008 で閉じるので、間をあけて送る
  for (const raw of ["null", "[]", "1", "\"x\"", "true", "{}", "{\"type\":null}", "{\"type\":\"constructor\"}",
    "{\"type\":\"__proto__\"}", "{\"type\":\"toString\"}", "{\"type\":\"hello\",\"token\":null}", "not json"]) {
    a.send(raw);
    await sleep(120);
  }
  await sleep(300);
  assert.equal(a.closed, null);
  assert.equal(a.states.length, n, "何も配らない");
  assert.deepEqual(a.errors, []);
  a.send({ type: "addCpu" });
  await a.waitFor(s => s.players.length === 3, 3000, "まだ使える");
  assert.deepEqual(uncaught(srv, mark), []);
  closeAll([a, b]);
});

test("⑨ お問い合わせ：null・kind が constructor・大きすぎる本文・見えない文字", async () => {
  const post = (body, headers = {}) => api("/api/contact", { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
  // 1つの IP から1時間に5回まで（INBOX_PER_IP_PER_HOUR。形の違うものも数える）なので、ここでは5回だけ送る
  assert.equal((await post("null")).status, 400);
  assert.equal((await post(JSON.stringify({ kind: "constructor", message: "a" }))).status, 200);
  assert.equal((await post(JSON.stringify({ kind: "__proto__", message: "b", reply: "x@example.com" }))).status, 200);
  assert.equal((await post(JSON.stringify({ kind: "bug", message: "c\u202eｄ\u200b\nｅ", reply: "a\u2066b@example.com" }))).status, 200);
  assert.equal((await post(JSON.stringify({ kind: "bug", message: "x".repeat(20000) }))).status, 413);
  const inbox = await api("/api/admin/inbox", { headers: { Authorization: "Bearer " + ADMIN_TOKEN } });
  assert.equal(inbox.status, 200);
  const byMsg = Object.fromEntries(inbox.body.items.map(i => [i.message, i]));
  assert.deepEqual(Object.keys(byMsg).sort(), ["a", "b", "cd\ne"]);
  assert.equal(byMsg.a.topic, "その他", "kind が constructor でも「その他」");
  assert.equal(byMsg.b.topic, "その他");
  assert.equal(byMsg.b.reply, "x@example.com", "メールアドレスのドメインを消さない");
  assert.equal(byMsg["cd\ne"].topic, "不具合");
  assert.equal(byMsg["cd\ne"].reply, "ab@example.com", "見えない文字・方向制御文字を消す");
});

test("⑩ 上限の長さの同じ名前でも重ならない・名前の変更でも重ならない・CPU の名前は名乗れない", async () => {
  const code = await newRoom();
  const long = "あいうえおかきくけこさし";
  const cs = [];
  for (let i = 0; i < 4; i++) cs.push(await join(code, { name: long }));
  const s = await cs[0].waitFor(x => x.players.length === 4);
  const names = s.players.map(p => p.name);
  assert.equal(new Set(names).size, 4, names.join(" | "));
  for (const n of names) assert.ok(Array.from(n).length <= NAME_MAX_LEN, n);
  const [a, b] = cs;
  b.send({ type: "rename", name: long });
  await b.waitMsg(m => m.type === "error");
  assert.equal(b.errors.at(-1).message, "同じ名前の人がいます");
  b.send({ type: "rename", name: "CPU A" });
  await b.waitMsg(m => m.type === "error" && m.message === "その名前は使えません");
  b.send({ type: "rename", name: "べつの名前" });
  await a.waitFor(x => x.players.some(p => p.name === "べつの名前"));
  closeAll(cs);
  // 入るときに CPU の名前を名乗ると既定の名前になる
  const c2 = await newRoom();
  const x = await join(c2, { name: "CPU B" });
  assert.equal(x.last().players[0].name, "プレイヤー1");
  x.close();
});

test("⑫ どの段階でも、ほかの人の手札・合言葉・伏せた短所・投票先を受け取らない", async () => {
  const { cs: [a, b] } = await lobby();
  a.send({ type: "settings", rule: "blackjack", joker: true });
  a.send({ type: "addCpu" });
  await a.waitFor(s => s.settings.rule === "blackjack" && s.players.length === 3);
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  a.send({ type: "draft", cards: [{ kind: "flaw", text: "Aのひみつの下書き" }] });
  await sleep(200);
  a.send({ type: "custom", cards: [{ kind: "strength", text: "Aのひみつの長所" }] });
  b.send({ type: "custom", cards: [] });
  const sa = await a.waitFor(s => s.status === "select");
  const aHand = sa.you.hand.filter(c => !c.j).map(c => c.t);
  // B が「選ぶ」段階までに受け取ったものに、A の手札・合言葉・下書き・伏せた短所が無い
  await b.waitFor(s => s.status === "select");
  a.send({ type: "draft", indices: [0], jokerText: "Aの JOKER のひみつ" });
  a.send({ type: "select", indices: [okIndex(sa)], jokerText: "" });
  await b.waitFor(s => s.players.find(p => p.id === a.pid).submitted);
  const raw = JSON.stringify(b.msgs);
  assert.ok(!raw.includes(a.token), "A の合言葉");
  for (const t of aHand) if (!b.last().you.hand.some(c => c.t === t)) assert.ok(!raw.includes(JSON.stringify(t)), "A の手札: " + t);
  for (const t of ["Aのひみつの下書き", "Aの JOKER のひみつ"]) assert.ok(!raw.includes(t), t);
  const hidden = await (async () => {
    // 伏せた2枚目の中身：投票の段階で初めて届く
    const bs = b.last();
    assert.equal(bs.flaws.hasHidden, true);
    assert.equal(bs.flaws.hidden, null);
    b.send({ type: "select", indices: [okIndex(bs)], jokerText: "" });
    const v = await b.waitFor(s => s.status === "vote");
    return v.flaws.hidden;
  })();
  assert.ok(hidden && !JSON.stringify(b.msgs.filter(m => m.type === "state" && m.status !== "vote")).includes(JSON.stringify(hidden)));
  // 投票の段階：誰が誰に入れたかは届かない
  a.send({ type: "vote", target: b.pid });
  await b.waitFor(s => s.players.find(p => p.id === a.pid).voted);
  const vs = b.last();
  assert.equal(vs.voting, null);
  assert.ok(!("vote" in vs.players.find(p => p.id === a.pid)));
  closeAll([a, b]);
});

test("⑬ hello の前のメッセージは読まない・URL の合言葉は使わない・同じ合言葉でつなぎ直せる", async () => {
  const code = await newRoom();
  const a = connect(`/api/rooms/${code}/ws`, "A");
  await a.open;
  a.send({ type: "addCpu" });
  a.send({ type: "start" });
  a.send({ type: "settings", rule: "blackjack" });
  await sleep(300);
  assert.equal(a.msgs.length, 0, "hello の前には何も返さない");
  a.send({ type: "hello", name: "A" });
  const s = await a.waitFor(() => true);
  assert.equal(s.players.length, 1, "hello の前の addCpu は無視");
  assert.equal(s.settings.rule, "normal");
  // 2通目の hello は読まない
  a.send({ type: "hello", name: "別人" });
  await sleep(300);
  assert.equal(a.last().players.length, 1);
  // URL に合言葉を付けても使わない（新しい参加者になる）
  const b = connect(`/api/rooms/${code}/ws?token=${a.token}&name=X`, "B");
  await b.open;
  b.send({ type: "hello", name: "B" });
  await b.waitMsg(m => m.type === "joined");
  assert.notEqual(b.pid, a.pid);
  // hello の合言葉ならつなぎ直せる（古い接続は 4001）
  const a2 = connect(`/api/rooms/${code}/ws`, "A2");
  await a2.open;
  a2.send({ type: "hello", token: a.token, name: "A" });
  await a2.waitMsg(m => m.type === "joined");
  assert.equal(a2.pid, a.pid);
  assert.equal(a2.token, a.token);
  assert.equal((await a.waitClose()).code, 4001);
  closeAll([a2, b]);
});

test("⑬ hello が来なければ 4408・部屋が無ければつなげない（404）・コードの形が違えば 400", async () => {
  const code = await newRoom();
  const silent = connect(`/api/rooms/${code}/ws`, "silent");
  const silentMatch = connect("/api/match", "silentMatch");
  await Promise.all([silent.open, silentMatch.open]);
  const t0 = Date.now();
  const [c1, c2] = await Promise.all([silent.waitClose(TIMING.helloTimeoutMs + 20000), silentMatch.waitClose(TIMING.helloTimeoutMs + 20000)]);
  assert.equal(c1.code, 4408);
  assert.equal(c2.code, 4408);
  assert.ok(Date.now() - t0 >= TIMING.helloTimeoutMs - 200);
  const gone = connect("/api/rooms/ZZZZZ/ws", "gone");
  await gone.open;
  assert.equal(gone.opened, false);
  assert.equal((await api("/api/rooms/ZZZZZ")).status, 404);
  assert.equal((await api("/api/rooms/ABCDL")).status, 400, "作らない文字（L）は形の違うコード");
  assert.equal((await api("/api/rooms/abc")).status, 400);
});

test("L12：外された人は同じ合言葉で入り直せない（4003）", async () => {
  const { code, cs: [a, b] } = await lobby();
  a.send({ type: "kick", pid: b.pid });
  assert.equal((await b.waitClose()).code, 4003);
  assert.ok(b.msgs.some(m => m.type === "error" && m.fatal && m.message === "ホストが部屋から外しました"));
  const b2 = connect(`/api/rooms/${code}/ws`, "B2");
  await b2.open;
  b2.send({ type: "hello", token: b.token, name: "B" });
  assert.equal((await b2.waitClose()).code, 4003);
  assert.ok(b2.msgs.some(m => m.type === "error" && m.message === "ホストにこの部屋から外されています"));
  assert.equal(a.last().players.length, 1);
  a.close();
});

test("L14・H2：大きすぎるメッセージは 4009、送りすぎは 4008、入れない部屋は 4000", async () => {
  const { code, cs: [a, b] } = await lobby();
  a.send("x".repeat(25000));
  b.send(JSON.stringify({ type: "rename", name: "x".repeat(19000) }));
  for (let i = 0; i < 15; i++) b.send({ type: "ready" });
  const [ca, cb] = await Promise.all([a.waitClose(), b.waitClose()]);
  assert.equal(ca.code, 4009);
  assert.equal(cb.code, 4008);
  // 満員
  const code2 = await newRoom();
  const full = [];
  for (let i = 0; i < 4; i++) full.push(await join(code2, { name: "F" + i }));
  const fifth = connect(`/api/rooms/${code2}/ws`, "5th");
  await fifth.open;
  fifth.send({ type: "hello", name: "5th" });
  assert.equal((await fifth.waitClose()).code, 4000);
  assert.ok(fifth.msgs.some(m => m.type === "error" && /満員/.test(m.message)));
  closeAll(full);
  void code;
});

test("M6：自作の短所が上限を超えると、出したときにエラーを返す", async () => {
  const { cs: [a, b] } = await lobby();
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom" && s.customFlawLimit === 3);
  a.send({ type: "custom", cards: [1, 2, 3].map(i => ({ kind: "flaw", text: "Aの短所" + i })) });
  await b.waitFor(s => s.you.customFlawsLeft === 0);
  b.send({ type: "custom", cards: [{ kind: "flaw", text: "Bの短所" }] });
  const e = await b.waitMsg(m => m.type === "error");
  assert.match(e.message, /^自作の短所はもう入れられません/);
  assert.equal(b.last().players.find(p => p.id === b.pid).customDone, false);
  closeAll([a, b]);
});

test("下書き：締め切りまでに出さなかった人は、下書きのカードで出る", async () => {
  const { cs: [a, b] } = await lobby();
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  a.send({ type: "custom", cards: [] });
  b.send({ type: "custom", cards: [] });
  const s = await b.waitFor(x => x.status === "select");
  const i = okIndex(s);
  b.send({ type: "draft", indices: [i], jokerText: "" });
  a.send({ type: "select", indices: [okIndex(a.last())], jokerText: "" });
  const v = await b.waitFor(x => x.status === "vote", TIMING.selectMs + 5000);
  const me = v.players.find(p => p.id === b.pid);
  assert.equal(me.timedOut, true);
  assert.equal(me.usedDraft, true);
  assert.deepEqual(me.selected.map(c => c.t), [s.you.hand[i].t]);
  closeAll([a, b]);
});

test("上限：残りの回戦の分を残させる上限を超える提出はエラー。締め切りの下書きは上限まで切り詰めて出る", async () => {
  const { cs: [a, b] } = await lobby();
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  a.send({ type: "custom", cards: [] });
  b.send({ type: "custom", cards: [] });
  const s = await a.waitFor(x => x.status === "select");
  assert.equal(s.you.maxPick, s.you.hand.length - 2, "第1回戦（全3回戦）は手札 − 2 枚まで");
  assert.equal(s.you.restRounds, 2);
  const all = s.you.hand.map((_, i) => i);
  a.send({ type: "select", indices: all, jokerText: "" });
  const e = await a.waitMsg(m => m.type === "error");
  assert.equal(e.message, "今回は" + s.you.maxPick + "枚まで（あと2回戦あるため）");
  assert.equal(a.last().players.find(p => p.id === a.pid).submitted, false);
  // b は全部を下書きにしたまま締め切り → 上限までに切り詰めて出る
  b.send({ type: "draft", indices: all, jokerText: "" });
  a.send({ type: "select", indices: [okIndex(a.last())], jokerText: "" });
  const v = await b.waitFor(x => x.status === "vote", TIMING.selectMs + 5000);
  const me = v.players.find(p => p.id === b.pid);
  assert.equal(me.usedDraft, true);
  assert.ok(me.selected.length >= 1 && me.selected.length <= s.you.maxPick, String(me.selected.length));
  closeAll([a, b]);
});

test("L7・L5：決めたメソッド以外は 405、ほかの場所からの要求は 403（手元の設定では localhost は通す）", async () => {
  const r1 = await api("/api/rooms", { method: "GET" });
  assert.equal(r1.status, 405);
  assert.equal(r1.headers.get("allow"), "POST");
  assert.equal((await api("/api/health", { method: "POST" })).status, 405);
  assert.equal((await api("/api/contact", { method: "GET" })).status, 405);
  assert.equal((await api("/api/admin/inbox", { method: "DELETE" })).status, 405);
  assert.equal((await api("/api/rooms/ABCDE", { method: "DELETE" })).status, 405);
  assert.equal((await api("/api/nope")).status, 404);
  assert.equal((await api("/api/rooms", { method: "POST", headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await api("/api/rooms", { method: "POST", headers: { Origin: "http://localhost:8787" } })).status, 200);
  assert.equal((await api("/api/health", { headers: { Origin: "https://evil.example" } })).status, 200, "稼働確認はどこからでも");
});

test("L6：運営者用の入口は合言葉が違えば 403、回数の制限を超えたら 429（試験の設定は1分に3回）", async () => {
  // 回数は IP（CF-Connecting-IP）ごと。ほかの試験と分けるため、この試験だけの IP で送る
  const ip = { "CF-Connecting-IP": "203.0.113.7" };
  assert.equal((await api("/api/admin/inbox", { headers: { ...ip, Authorization: "Bearer wrong" } })).status, 403);
  assert.equal((await api("/api/admin/delete", { method: "POST", headers: { ...ip, Authorization: "Bearer " + ADMIN_TOKEN }, body: "{\"key\":\"nope\"}" })).status, 400);
  // バインディングは60秒ごとの区切りで数えるので、区切りをまたいだ場合に備えて、続けて送って 429 が出るのを確かめる
  const statuses = [];
  for (let i = 0; i < 8 && !statuses.includes(429); i++) {
    statuses.push((await api("/api/admin/inbox", { headers: { ...ip, Authorization: "Bearer " + ADMIN_TOKEN } })).status);
  }
  assert.ok(statuses.includes(429), statuses.join(","));
  assert.ok(statuses.indexOf(429) <= 4, "上限（3回）を少し超えたところで止まる: " + statuses.join(","));
  const r = await api("/api/admin/inbox", { headers: { ...ip, Authorization: "Bearer " + ADMIN_TOKEN } });
  assert.equal(r.status, 429);
  assert.deepEqual(r.body, { ok: false, error: "rate" });
  // ほかの IP は数えが別
  assert.equal((await api("/api/admin/inbox", { headers: { "CF-Connecting-IP": "203.0.113.8", Authorization: "Bearer " + ADMIN_TOKEN } })).status, 200);
});

test("演出の時間：長所を選ぶ締め切りはカットイン（第1回戦はテーマ＋回戦、2回戦からは回戦）、投票の締め切りは N長2短だけ短所②をめくる演出の分を足す。画面へも同じ値を渡す", async () => {
  const mark = srv.log().length;
  const { cs: [a] } = await lobby(["A"]);
  a.send({ type: "settings", rule: "blackjack" });
  await a.waitFor(s => s.settings.rule === "blackjack");
  a.send({ type: "addCpu" });
  await a.waitFor(s => s.players.length === 2);
  a.send({ type: "start" });
  await a.waitFor(s => s.status === "custom");
  a.send({ type: "custom", cards: [] });
  const s1 = await a.waitFor(s => s.status === "select");
  // 長さはサーバーの TIMING と同じ値で届く（画面はこの長さで演出を出し、introUntil まで時計を止める）
  assert.deepEqual(s1.cutinMs, { theme: TIMING.themeCutinMs, round: TIMING.roundCutinMs, reveal: TIMING.revealMs });
  const intro1 = TIMING.themeCutinMs + TIMING.roundCutinMs;
  assert.ok(Math.abs(s1.introUntil - s1.now - intro1) <= 50, "第1回戦の演出の終わり：" + (s1.introUntil - s1.now));
  assert.equal(s1.deadline - s1.introUntil, TIMING.selectMs, "設定の秒数は演出の後から数える");

  // 出すと投票へ：N長2短はめくる演出の分を足す
  a.send({ type: "select", indices: [okIndex(s1)] });
  const v1 = await a.waitFor(s => s.status === "vote");
  assert.ok(Math.abs(v1.introUntil - v1.now - TIMING.revealMs) <= 50, "めくる演出の終わり：" + (v1.introUntil - v1.now));
  assert.equal(v1.deadline - v1.introUntil, TIMING.voteMs);
  assert.ok(v1.flaws.hidden, "投票の段では短所②が表になって届く");

  // 締め切りまで待つと、自動で開票 → 次の回へ（演出を足しても時間切れの流れは同じ）
  const t2 = await a.waitFor(s => s.status === "tally", TIMING.revealMs + TIMING.voteMs + 3000);
  assert.equal(t2.introUntil, 0, "開票には演出が無い");
  a.send({ type: "ready" });
  const s2 = await a.waitFor(s => s.status === "select" && s.round === 2);
  assert.ok(Math.abs(s2.introUntil - s2.now - TIMING.roundCutinMs) <= 50, "2回戦は回戦のカットインだけ：" + (s2.introUntil - s2.now));
  assert.equal(s2.deadline - s2.introUntil, TIMING.selectMs);
  assert.deepEqual(uncaught(srv, mark), []);
  closeAll([a]);
});
