// 部屋の WebSocket で hello の後に受け取るメッセージの、種類ごとの検証と処理の表。
// room.js が、JSON として読めた・オブジェクトである・送り主が部屋の参加者である、を確かめてから handleMessage() を呼ぶ。
// ここにない種類は読まない（保存も配信もしない）。
//
// 各メッセージの定義
//   host    ：ホストだけの操作なら、ホストでない（または phases 以外の段階の）ときに返すエラー文
//   phases  ：受け付ける段階（省略 = どの段階でも run を呼ぶ）
//   takeover：ホストが切断して hostGraceMs（30秒）たっているなら、その場で送った人へホストを移してから処理する
//             （「開始」「もう一度」。docs/PROTOCOL.md）。処理がエラー文を返したら、ホストも元へ戻す
//             （例外のときは room.js が状態ごと元へ戻す）。切断して間もないホストから横取りはできない
//   run(ctx, msg)：処理。戻り値は null（成功・何もしない）か、送った人だけに返すエラー文
//
// ctx：{ st, me, pid, now, timing, sockets（つながっている人の ID）, waiting()（待つ人の ID）,
//        effects（成功したときだけ room.js が実行する副作用。接続を閉じるなど）, quiet（true = 配信しない・保存はまとめて後で）}
// 値の範囲（ルール名・秒数・カード番号・投票先・文の長さなど）は phases.js の各関数で確かめる。
import {
  addPlayer, removePlayer, renamePlayer, applySettings, banToken, startCustom, submitCustom, setDraft,
  submitSelection, castVote, resetToLobby, hostTransferDue, pickHost, setLocked
} from "./phases.js";
import { deckShortage } from "./rules.js";
import { decodeDeck } from "./deckcode.js";
import { sha256Hex } from "./auth.js";
import { MAX_PLAYERS } from "./limits.js";

const HANDLERS = new Map([
  ["rename", {
    run: (ctx, msg) => renamePlayer(ctx.st, ctx.pid, msg.name, ctx.now)
  }],

  // 部屋の鍵：ロビーでも対戦中でも。{ type:"lock", on:true|false }
  ["lock", {
    host: "鍵をかけられるのはホストだけです",
    run: (ctx, msg) => setLocked(ctx.st, msg.on)
  }],

  ["settings", {
    host: "設定を変えられるのはホストだけです",
    phases: ["lobby"],
    run: (ctx, msg) => { applySettings(ctx.st, msg); return null; }
  }],

  ["deck", {
    host: "デッキを変えられるのはホストだけです",
    phases: ["lobby"],
    run: async (ctx, msg) => {
      if (msg.code === null || msg.code === "") { ctx.st.deck = null; return null; }
      if (typeof msg.code !== "string") return "デッキのコードが読めません";
      const deck = await decodeDeck(msg.code);
      // 展開を待つ間に段階・ホストが変わっていないか確かめ直す（room.js は1通ずつ順に処理するが、念のため）
      if (ctx.st.status !== "lobby" || ctx.st.hostId !== ctx.pid) return "デッキを変えられるのはロビーにいるホストだけです";
      if (!deck) return "デッキの URL かコードが読めません（コピーし直してください）";
      ctx.st.deck = deck;
      return null;
    }
  }],

  ["addCpu", {
    host: "CPU を足せるのはホストだけです",
    phases: ["lobby"],
    run: ctx => {
      if (ctx.st.players.length >= MAX_PLAYERS) return MAX_PLAYERS + "人までです";
      addPlayer(ctx.st, { isAI: true });
      return null;
    }
  }],

  ["kick", {
    host: "外せるのはホストだけです",
    phases: ["lobby"],
    run: async (ctx, msg) => {
      const target = typeof msg.pid === "string" ? ctx.st.players.find(p => p.id === msg.pid) : null;
      if (!target || target.id === ctx.pid) return null;
      // 同じ合言葉で新しい参加者として入り直すのを断れるように、合言葉の SHA-256 を覚えておく
      if (!target.isAI && target.token) banToken(ctx.st, await sha256Hex(target.token));
      removePlayer(ctx.st, target.id);
      ctx.effects.push({ kind: "close", pid: target.id, code: 4003, reason: "kicked", message: "ホストが部屋から外しました" });
      return null;
    }
  }],

  ["start", {
    host: "開始できるのはホストだけです",
    phases: ["lobby", "final"],
    takeover: true,
    run: ctx => {
      const st = ctx.st;
      if (st.status === "final") { resetToLobby(st, ctx.waiting()); return null; } // もう一度
      if (st.players.length < 2) return "2人以上で始められます（CPU を足せます）";
      const short = deckShortage(st);
      if (short) return short;
      startCustom(st, ctx.now, ctx.timing);
      return null;
    }
  }],

  ["custom", {
    run: (ctx, msg) => submitCustom(ctx.st, ctx.pid, msg.cards)
  }],

  ["draft", {
    run: (ctx, msg) => { ctx.quiet = true; return setDraft(ctx.st, ctx.pid, msg); }
  }],

  ["select", {
    run: (ctx, msg) => submitSelection(ctx.st, ctx.pid, msg.indices, msg.jokerText)
  }],

  ["vote", {
    run: (ctx, msg) => castVote(ctx.st, ctx.pid, msg.target)
  }],

  ["ready", {
    phases: ["tally"],
    run: ctx => { ctx.me.ready = true; return null; }
  }],

  ["leave", {
    phases: ["lobby"],
    run: ctx => {
      removePlayer(ctx.st, ctx.pid);
      ctx.st.lastActive = ctx.now; // 最後の1人が抜けても、そこから idleCloseMs は部屋を残す
      ctx.effects.push({ kind: "close", pid: ctx.pid, code: 4002, reason: "left" });
      return null;
    }
  }]
]);

export function isKnownMessage(type) {
  return typeof type === "string" && HANDLERS.has(type);
}

// 戻り値：null（成功・何もしない）か、送った人に返すエラー文
export async function handleMessage(ctx, msg) {
  const h = HANDLERS.get(msg.type);
  if (!h) return null;
  const st = ctx.st;
  const phaseOk = !h.phases || h.phases.includes(st.status);
  const hostBefore = st.hostId;
  if (h.host) {
    if (phaseOk && h.takeover && st.hostId !== ctx.pid && hostTransferDue(st, ctx.sockets, ctx.now, ctx.timing)) {
      pickHost(st, ctx.sockets, ctx.pid);
    }
    if (!phaseOk || st.hostId !== ctx.pid) { st.hostId = hostBefore; return h.host; }
  } else if (!phaseOk) {
    return null;
  }
  const err = (await h.run(ctx, msg)) || null;
  if (err && h.takeover) st.hostId = hostBefore; // 失敗した「開始」で、ホストだけ移ったままにしない
  return err;
}
