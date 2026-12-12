// 結合試験の道具：つないだ画面（connect() の戻り値）を使って、対戦を先へ進める。
import { sleep } from "./server.js";

const PACE_MS = 120;

// 手札から、いまの短所と矛盾しない長所（JOKER 以外）の番号
export function okIndex(state) {
  return state.you.hand.findIndex(c => !c.j && !c.contra);
}

// 全員が同じ段階（と回）になるまで待つ
export async function allAt(clients, status, ms = 12000) {
  const round = clients[0].last() && clients[0].last().round;
  return Promise.all(clients.map(c => c.waitFor(s => s.status === status || (status !== "final" && s.status === "final"), ms, status + " r" + round)));
}

// 選ぶ → 投票 → 次へ、を最後（final）まで全員でする（人は全員つながっている前提）
// 人の操作より速く進むので、1秒に10通（MSG_PER_SEC）を超えないよう、段階ごとに少し間をあける
export async function playToFinal(clients, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = clients[0].last();
    if (s.status === "final") return s;
    await sleep(PACE_MS);
    if (s.status === "custom") {
      for (const c of clients) if (!c.last().players.find(p => p.id === c.pid).customDone) c.send({ type: "custom", cards: [] });
      await Promise.all(clients.map(c => c.waitFor(x => x.status !== "custom", 12000, "custom→")));
      continue;
    }
    if (s.status === "select") {
      const round = s.round;
      for (const c of clients) {
        const me = c.last();
        if (!me.players.find(p => p.id === c.pid).submitted) c.send({ type: "select", indices: [okIndex(me)], jokerText: "" });
      }
      await Promise.all(clients.map(c => c.waitFor(x => x.status !== "select" || x.round !== round, 12000, "select→")));
      continue;
    }
    if (s.status === "vote") {
      for (const c of clients) {
        const me = c.last();
        if (!me.you.vote) c.send({ type: "vote", target: me.players.find(p => p.id !== c.pid).id });
      }
      await Promise.all(clients.map(c => c.waitFor(x => x.status !== "vote", 12000, "vote→")));
      continue;
    }
    if (s.status === "tally") {
      const round = s.round;
      for (const c of clients) c.send({ type: "ready" });
      await Promise.all(clients.map(c => c.waitFor(x => x.status !== "tally" || x.round !== round, 12000, "tally→")));
      continue;
    }
    await sleep(20);
  }
  throw new Error("final まで進みません: " + clients[0].last().status);
}
