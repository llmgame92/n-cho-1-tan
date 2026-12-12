// 部屋の状態（1部屋分のただの JSON）を作り、段階を進める関数の集まり。Durable Object（room.js）から呼ばれる。
// 時刻（now）と時間の設定（timing。limits.js の TIMING）は引数で受け取り、ここでは時計を見ない。
//
// 段階：lobby →（開始）custom（自作カード）→ select（長所を選ぶ）→ vote（投票）→ tally（開票）→ select … → final →（もう一度）lobby
// 段階が進むのは次の2つだけ：
//   ・advanceIfReady()：待つ人（waitingFor()）が全員そろったとき。待つ人が0人なら進めない（締め切りを待つ）
//   ・onDeadline()：締め切り（st.deadline）が来たとき。出していない人は下書き（draft）か CPU の考えで代わりに出す
// 待つ人（docs/PROTOCOL.md「切断の猶予」）：
//   ・つながっている人
//   ・切断してから graceMs たっていない人
//   ・ランダムマッチの部屋に、まだ一度もつないでいない人（対戦中の段階だけ。その段階の締め切りまで）
// 人が入れた文はすべて text.js の cleanText() を通す。
import {
  MAX_PLAYERS, NAME_MAX_LEN, CARD_MAX_LEN, CUSTOM_MAX, KICK_BAN_MAX, RENAME_PER_MIN,
  DEFAULT_SETTINGS, RULE_CHOICES, SELECT_SEC_CHOICES, TIMING
} from "./limits.js";
import { cleanText } from "./text.js";
import { randomId } from "./codes.js";
import { isContradicting, deal, flawsPerRound, customFlawLimit, customFlawsLeft, maxPick, maxPickError, candidates } from "./rules.js";
import { cpuName, cpuMove, cpuVote } from "./cpu.js";

const IN_GAME = ["custom", "select", "vote", "tally"];

function emptyFlaws() {
  return { visible: "", visibleBy: null, hidden: null, hiddenBy: null, revealed: false };
}

// ---------------------------------------------------------------------------
// 部屋と参加者
// ---------------------------------------------------------------------------
export function createRoom({ code, mode, settings, now }) {
  const st = {
    code,
    mode,              // "room"（部屋を立てる）| "match"（ランダムマッチ）
    status: "lobby",   // lobby | custom | select | vote | tally | final
    settings: { ...DEFAULT_SETTINGS },
    hostId: null,
    players: [],
    round: 0,
    position: null,
    flawDeck: [],      // これから出す短所（画面には渡さない）
    flaws: emptyFlaws(),
    deadline: 0,       // いまの段階の締め切り（0 = なし）
    introUntil: 0,     // いまの段階の始めの演出（カットイン・めくる演出）が終わる時刻。ここまでは画面の時計を止める（0 = なし）
    voting: null,
    history: [],
    deck: null,        // null = 標準デッキ。共有デッキを読み込むと { flaws, strengths }
    banned: [],        // ホストが外した人の合言葉の SHA-256（新しい参加者として入り直すのを断る）
    locked: false,     // ホストが鍵をかけた（合言葉で戻る人のほかは入れない。room.js の hello が 4005 で閉じる）
    createdAt: now,
    lastActive: now    // 最後の人が切断した時刻（誰もつながっていない部屋を消す目安）
  };
  if (settings) applySettings(st, settings);
  return st;
}

// 人は CPU の名前（"CPU A" など）を名乗れない
export function isReservedName(name) {
  return /^cpu[a-d]?\d*$/i.test(String(name).replace(/[\s._\-・]/g, ""));
}

// ほかの人と重ならない名前。重なるときは、切り詰めてから番号を付ける（12文字の同じ名前でも区別できる）
export function uniqueName(st, base, selfId) {
  const taken = new Set(st.players.filter(p => p.id !== selfId).map(p => p.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = String(n);
    const cand = Array.from(base).slice(0, NAME_MAX_LEN - suffix.length).join("") + suffix;
    if (!taken.has(cand) && !isReservedName(cand)) return cand;
  }
}

function newId(st, prefix) {
  let id;
  do { id = randomId(prefix); } while (st.players.some(p => p.id === id));
  return id;
}

// 参加者を足す。満員なら null。
export function addPlayer(st, { name, isAI, token }) {
  if (st.players.length >= MAX_PLAYERS) return null;
  let nm;
  if (isAI) nm = cpuName(st);
  else {
    const cleaned = cleanText(name, NAME_MAX_LEN);
    nm = uniqueName(st, cleaned && !isReservedName(cleaned) ? cleaned : "プレイヤー" + (st.players.length + 1));
  }
  const p = {
    id: newId(st, isAI ? "c" : "p"),
    token: isAI ? null : (typeof token === "string" && token ? token : crypto.randomUUID()),
    name: nm,
    isAI: !!isAI,
    score: 0,
    hand: [],
    selected: [],
    submitted: false,
    timedOut: false,   // 締め切りまでに出さなかった（代わりに出した）
    usedDraft: false,  // 代わりに出したのが、本人の下書き
    custom: [],
    customDone: false,
    draft: null,       // 下書き：custom の段階は { cards }、select の段階は { indices, jokerText }
    vote: null,
    ready: false,
    seen: false,       // 一度でもつないだか（ランダムマッチの部屋は、作った時点ではまだ誰もつないでいない）
    leftAt: null       // 切断した時刻（つながっている間・まだ一度もつないでいない間は null）
  };
  st.players.push(p);
  if (!st.hostId && !isAI) st.hostId = p.id;
  return p;
}

export function removePlayer(st, pid) {
  st.players = st.players.filter(p => p.id !== pid);
  if (st.hostId === pid) {
    const next = st.players.find(p => !p.isAI);
    st.hostId = next ? next.id : null;
  }
}

// 名前を変える（ロビーだけ・1人あたり1分に RENAME_PER_MIN 回まで）。戻り値は null（成功）か、画面に出すエラー文。
// 回数は、実際に名前が変わった時刻（p.renames。直近の RENAME_PER_MIN 件）で数える。断ったとき・同じ名前のときは何も変えない（保存しない）。
export function renamePlayer(st, pid, raw, now = 0) {
  const p = st.players.find(q => q.id === pid && !q.isAI);
  if (!p || st.status !== "lobby") return "名前を変えられるのはロビーにいる間だけです";
  const nm = cleanText(raw, NAME_MAX_LEN);
  if (!nm) return "名前を入れてください";
  if (isReservedName(nm)) return "その名前は使えません";
  if (st.players.some(q => q.id !== pid && q.name === nm)) return "同じ名前の人がいます";
  if (nm === p.name) return null;
  const recent = (Array.isArray(p.renames) ? p.renames : []).filter(t => now - t < 60000);
  if (recent.length >= RENAME_PER_MIN) return "名前を変えられるのは1分に" + RENAME_PER_MIN + "回までです。少し待ってからお試しください";
  p.name = nm;
  p.renames = recent.concat(now).slice(-RENAME_PER_MIN);
  return null;
}

// 部屋の鍵（ホストだけ。handlers.js）。on が true の間は、合言葉で戻る人のほかは入れない。戻り値は null か、エラー文
export function setLocked(st, on) {
  if (typeof on !== "boolean") return "鍵の指定が読めません";
  st.locked = on;
  return null;
}

// 設定：決まった値だけを受け付ける（それ以外は黙って無視する）
export function applySettings(st, msg) {
  if (typeof msg.rule === "string" && RULE_CHOICES.includes(msg.rule)) st.settings.rule = msg.rule;
  if (typeof msg.joker === "boolean") st.settings.joker = msg.joker;
  if (SELECT_SEC_CHOICES.includes(msg.selectSec)) st.settings.selectSec = msg.selectSec;
}

// ホストに外された人の合言葉（の SHA-256）を覚えておく
export function banToken(st, tokenHash) {
  if (st.banned.includes(tokenHash)) return;
  st.banned.push(tokenHash);
  if (st.banned.length > KICK_BAN_MAX) st.banned.splice(0, st.banned.length - KICK_BAN_MAX);
}

export function isBanned(st, tokenHash) {
  return st.banned.includes(tokenHash);
}

// ---------------------------------------------------------------------------
// 誰を待つか・ホスト
// ---------------------------------------------------------------------------
// 段階を進める前に待つ人（参加者 ID の集合）。socketIds = いまつながっている人。
export function waitingFor(st, socketIds, now, timing = TIMING) {
  const set = new Set();
  for (const p of st.players) {
    if (p.isAI) continue;
    if (socketIds.has(p.id)) set.add(p.id);
    else if (!p.seen) { if (IN_GAME.includes(st.status)) set.add(p.id); }
    else if (p.leftAt == null || now < p.leftAt + timing.graceMs) set.add(p.id);
  }
  return set;
}

// ランダムマッチで作ったまま、まだ誰も来ていない部屋か
export function nobodyCame(st) {
  return !st.players.some(p => !p.isAI && p.seen);
}

// ホストがつながっていなければ、いなくなった時刻（ホストがいなければ -Infinity）。つながっていれば null。
export function hostAwaySince(st, socketIds) {
  const host = st.players.find(p => p.id === st.hostId && !p.isAI);
  if (!host) return -Infinity;
  if (socketIds.has(host.id)) return null;
  if (host.leftAt != null) return host.leftAt;
  return host.seen ? null : st.createdAt; // seen なのに leftAt が無いのは、切断をまだ記録していないだけ（room.js が直す）
}

// ホストが hostGraceMs より長くいなくて、ほかにつながっている人がいるか
export function hostTransferDue(st, socketIds, now, timing = TIMING) {
  const since = hostAwaySince(st, socketIds);
  if (since === null || now < since + timing.hostGraceMs) return false;
  return st.players.some(p => !p.isAI && socketIds.has(p.id));
}

// つながっている人へホストを移す（preferId がつながっていればその人、いなければ入った順で最初の人）。移したら true。
export function pickHost(st, socketIds, preferId) {
  const online = st.players.filter(p => !p.isAI && socketIds.has(p.id));
  const next = online.find(p => p.id === preferId) || online[0];
  if (!next || next.id === st.hostId) return false;
  st.hostId = next.id;
  return true;
}

// ---------------------------------------------------------------------------
// 進行
// ---------------------------------------------------------------------------
function selectMs(st, timing) { return timing.selectMs || st.settings.selectSec * 1000; }
function voteMs(st, timing) { return timing.voteMs || st.settings.voteSec * 1000; }
// 長所を選ぶ段階の始めの演出の長さ：第1回戦はテーマ＋回戦のカットイン、2回戦からは回戦のカットインだけ
export function introMs(round, timing = TIMING) {
  return (round === 1 ? timing.themeCutinMs : 0) + timing.roundCutinMs;
}
// 投票の段階の始めの演出の長さ：N長2短（伏せた短所②がある）ときだけ、めくる演出
export function revealMs(st, timing = TIMING) {
  return st.flaws && st.flaws.hidden ? timing.revealMs : 0;
}

// いまの段階の長さ（締め切りを付け直すとき用）
export function phaseMs(st, timing = TIMING) {
  switch (st.status) {
    case "custom": return timing.customMs;
    case "select": return selectMs(st, timing);
    case "vote": return voteMs(st, timing);
    case "tally": return timing.tallyMs;
    default: return 0;
  }
}

function resetForGame(p) {
  p.score = 0; p.hand = []; p.selected = []; p.submitted = false; p.timedOut = false; p.usedDraft = false;
  p.custom = []; p.customDone = false; p.draft = null; p.vote = null; p.ready = false;
}

export function startCustom(st, now, timing = TIMING) {
  st.status = "custom";
  st.round = 0;
  st.history = [];
  st.voting = null;
  st.position = null;
  st.flawDeck = [];
  st.flaws = emptyFlaws();
  st.players.forEach(p => { resetForGame(p); p.customDone = p.isAI; });
  st.deadline = now + timing.customMs;
  st.introUntil = 0;
}

function cleanCustom(cards) {
  const list = Array.isArray(cards) ? cards.slice(0, CUSTOM_MAX) : [];
  return list
    .map(c => (c && typeof c === "object" ? c : {}))
    .map(c => ({ kind: c.kind === "flaw" ? "flaw" : "strength", t: cleanText(c.text, CARD_MAX_LEN) }))
    .filter(c => c.t.replace(/＊/g, "").length > 0);
}

function cleanIndices(indices, handLen) {
  if (!Array.isArray(indices)) return [];
  return Array.from(new Set(indices.slice(0, handLen * 4))).filter(i => Number.isInteger(i) && i >= 0 && i < handLen);
}

// 自作の短所の数が、全員で受け付ける上限（rules.js の customFlawLimit()）を超えるならエラー文
function customFlawError(st, pid, list) {
  const n = list.filter(c => c.kind === "flaw").length;
  const left = customFlawsLeft(st, pid);
  if (n <= left) return null;
  const limit = customFlawLimit(st);
  return left === 0
    ? "自作の短所はもう入れられません（この対戦でお題に出る短所は" + limit + "枚で、ほかの人の分で埋まっています）。長所にするか、短所を外してください"
    : "自作の短所はあと" + left + "枚まで入れられます（この対戦でお題に出る短所は" + limit + "枚です）";
}

// 自作カードを出す（出し直しもできる）。戻り値は null（成功）か、画面に出すエラー文。
export function submitCustom(st, pid, cards) {
  const p = st.players.find(q => q.id === pid && !q.isAI);
  if (!p || st.status !== "custom") return "いまは自作カードを出せません";
  const list = cleanCustom(cards);
  const err = customFlawError(st, pid, list);
  if (err) return err;
  p.custom = list;
  p.customDone = true;
  p.draft = null;
  return null;
}

// 下書き：入力中・選択中の内容。締め切りで出していない人は、下書きがあればそれを使う。
// 段階が違う・もう出した人の下書きは黙って無視する（締め切りの直後に届くことがあるため）。
export function setDraft(st, pid, msg) {
  const p = st.players.find(q => q.id === pid && !q.isAI);
  if (!p) return null;
  if (st.status === "custom" && !p.customDone) {
    p.draft = { cards: cleanCustom(msg.cards) };
  } else if (st.status === "select" && !p.submitted) {
    p.draft = { indices: cleanIndices(msg.indices, p.hand.length), jokerText: cleanText(msg.jokerText, CARD_MAX_LEN) };
  }
  return null;
}

// 自作カードの段階を閉じる：出していない人は下書きを使う（自作の短所は上限まで。超える分は捨てる）
function closeCustom(st) {
  for (const p of st.players) {
    if (p.isAI || p.customDone) continue;
    if (p.draft && Array.isArray(p.draft.cards)) {
      let left = customFlawsLeft(st, p.id);
      p.custom = p.draft.cards.filter(c => c.kind !== "flaw" || left-- > 0);
    }
    p.customDone = true;
    p.draft = null;
  }
}

export function finishCustom(st, now, timing = TIMING) {
  closeCustom(st);
  deal(st);
  st.round = 1;
  setupRound(st, now, timing);
}

function finishGame(st) {
  st.status = "final";
  st.deadline = 0;
  st.introUntil = 0;
  st.players.forEach(p => { p.draft = null; });
}

function setupRound(st, now, timing) {
  const need = flawsPerRound(st.settings);
  if (st.flawDeck.length < need) { finishGame(st); return; } // 短所が尽きたら、そこで終える
  const v = st.flawDeck.shift();
  // 伏せる2枚目は自作でない短所から（rules.js の customFlawLimit()。自作の短所は表にだけ出す）
  let h = null;
  if (need === 2) {
    const k = st.flawDeck.findIndex(f => !f.by);
    if (k < 0) { finishGame(st); return; }
    h = st.flawDeck.splice(k, 1)[0];
  }
  st.flaws = { visible: v.t, visibleBy: v.by, hidden: h ? h.t : null, hiddenBy: h ? h.by : null, revealed: false };
  st.players.forEach(p => {
    p.selected = []; p.submitted = false; p.timedOut = false; p.usedDraft = false;
    p.draft = null; p.vote = null; p.ready = false;
  });
  st.voting = null;
  st.status = "select";
  // 演出（カットイン）のあいだは時計を進めない：演出の終わり（introUntil）から設定の秒数を数える
  st.introUntil = now + introMs(st.round, timing);
  st.deadline = st.introUntil + selectMs(st, timing);
  st.players.filter(p => p.isAI).forEach(p => applyMove(st, p, cpuMove(st, p)));
}

// 出すカードを手札から移す。上限（rules.js の maxPick()）を超える分は、念のためここでも切り詰める
function applyMove(st, p, move) {
  const idx = cleanIndices(move.indices, p.hand.length).slice(0, maxPick(st, p));
  p.selected = idx.map(i => {
    const c = p.hand[i];
    return { t: c.j ? (move.jokerText || "") : c.t, by: c.by, j: c.j };
  });
  p.hand = p.hand.filter((_, i) => !idx.includes(i));
  p.submitted = true;
  p.draft = null;
}

// 人の提出。戻り値は null（成功）か、画面に出すエラー文。
export function submitSelection(st, pid, indices, jokerText) {
  const p = st.players.find(q => q.id === pid);
  if (!p || st.status !== "select" || p.submitted) return "いまは提出できません";
  const idx = cleanIndices(indices, p.hand.length);
  const visible = [st.flaws.visible];
  const usable = p.hand.filter(c => c.j || !isContradicting(c.t, visible)).length;
  if (usable > 0 && idx.length === 0) return "長所カードを1枚以上選んでください";
  if (idx.length > maxPick(st, p)) return maxPickError(st, p);   // 残りの回戦の分を残させる上限（rules.js）
  if (idx.some(i => !p.hand[i].j && isContradicting(p.hand[i].t, visible))) return "短所と矛盾するカードは選べません";
  const jt = cleanText(jokerText, CARD_MAX_LEN);
  if (idx.some(i => p.hand[i].j) && !jt.replace(/＊/g, "")) return "JOKER の長所を入力してください";
  applyMove(st, p, { indices: idx, jokerText: jt });
  return null;
}

// 下書きから出せるものを作る（矛盾するカード・文の無い JOKER は外す）。出せるものが無ければ null。
function moveFromDraft(st, p) {
  const d = p.draft;
  if (!d || !Array.isArray(d.indices)) return null;
  const jt = typeof d.jokerText === "string" ? d.jokerText : "";
  const hasText = !!jt.replace(/＊/g, "");
  const idx = cleanIndices(d.indices, p.hand.length)
    .filter(i => (p.hand[i].j ? hasText : !isContradicting(p.hand[i].t, [st.flaws.visible])));
  // 残りの回戦の分を残させる上限まで切り詰める（選んだ順に残す）
  const kept = idx.slice(0, maxPick(st, p));
  return kept.length ? { indices: kept, jokerText: hasText && kept.some(i => p.hand[i].j) ? jt : "" } : null;
}

// 出していない人の分を出す：下書きがあれば下書き、無ければ CPU の考え
function autoSubmitRest(st) {
  st.players.filter(p => !p.submitted).forEach(p => {
    const fromDraft = p.isAI ? null : moveFromDraft(st, p);
    applyMove(st, p, fromDraft || cpuMove(st, p));
    p.timedOut = true;
    p.usedDraft = !!fromDraft;
  });
}

export function startVote(st, now, timing = TIMING) {
  st.status = "vote";
  if (st.flaws.hidden) st.flaws.revealed = true;
  // N長2短は、伏せた短所②をめくる演出の分を足す（演出のあいだは時計を進めない）
  st.introUntil = now + revealMs(st, timing);
  st.deadline = st.introUntil + voteMs(st, timing);
  st.players.forEach(p => { p.vote = null; });
  st.players.filter(p => p.isAI).forEach(p => { p.vote = cpuVote(st, p); });
  // 全員がパス（出せるカードなし）なら、投票は飛ばしてその回は引き分け
  if (candidates(st).length === 0) tally(st, now, timing);
}

export function castVote(st, pid, targetId) {
  const p = st.players.find(q => q.id === pid);
  if (!p || st.status !== "vote" || p.vote) return "いまは投票できません";
  if (typeof targetId !== "string" || !st.players.some(q => q.id === targetId)) return "投票先が見つかりません";
  if (!candidates(st).some(q => q.id === targetId)) return "パスした人（出せるカードなし）には投票できません";
  p.vote = targetId;
  return null;
}

export function tally(st, now, timing = TIMING) {
  // 票を数えるのは候補（長所を1枚以上出した人）だけ。パスした人は候補から外すので、同票の「少ない枚数」の決まりにも入らない
  const cands = candidates(st);
  const counts = Object.fromEntries(st.players.map(p => [p.id, 0]));
  st.players.forEach(p => { if (p.vote && Object.hasOwn(counts, p.vote) && cands.includes(st.players.find(q => q.id === p.vote))) counts[p.vote] += 1; });
  const max = cands.length ? Math.max(...cands.map(p => counts[p.id])) : 0;
  const tops = cands.filter(p => counts[p.id] === max).map(p => p.id);
  let winnerId = null, summary = "";
  const byId = id => st.players.find(p => p.id === id);
  if (cands.length === 0) {
    summary = "全員がパス（出せるカードなし）のため引き分け（0pt）";
  } else if (cands.length === 1) {
    winnerId = cands[0].id;
    summary = "👑 " + cands[0].name + " の勝利！（長所を出せたのは1人だけ・+1pt）";
  } else if (max === 0) {
    summary = "誰も投票しなかったため引き分け（0pt）";
  } else if (tops.length === 1) {
    winnerId = tops[0];
    summary = "👑 " + byId(winnerId).name + " の勝利！（" + max + "票・+1pt）";
  } else {
    const minLen = Math.min(...tops.map(id => byId(id).selected.length));
    const fewest = tops.filter(id => byId(id).selected.length === minLen);
    if (fewest.length === 1) {
      winnerId = fewest[0];
      summary = "同票（" + max + "票）→ 原作ルール（少ない枚数：" + minLen + "枚）で " + byId(winnerId).name + " の勝利！（+1pt）";
    } else {
      summary = "得票数・枚数（" + minLen + "枚）ともに同じため引き分け（0pt）";
    }
  }
  if (winnerId) byId(winnerId).score += 1;
  st.voting = {
    counts,
    votes: st.players.map(p => ({ from: p.id, to: p.vote })),
    winnerId,
    summary
  };
  st.history.push({ round: st.round, flaw: st.flaws.visible, hidden: st.flaws.hidden, winner: winnerId ? byId(winnerId).name : null });
  st.status = "tally";
  st.players.forEach(p => { p.ready = p.isAI; });
  st.deadline = now + timing.tallyMs;
  st.introUntil = 0;
}

export function nextRound(st, now, timing = TIMING) {
  if (st.round >= st.settings.rounds) { finishGame(st); return; }
  st.round += 1;
  setupRound(st, now, timing);
}

// 待つ人（waiting）が全員そろっていれば段階を進める。進めたら true。
// 待つ人が0人のときは進めない（つながっている人が0人でも早送りしない。締め切りで進む）。
export function advanceIfReady(st, now, waiting, timing = TIMING) {
  let changed = false;
  for (let guard = 0; guard < 8; guard++) {
    const humans = st.players.filter(p => !p.isAI && waiting.has(p.id));
    if (humans.length === 0) break;
    if (st.status === "custom" && humans.every(p => p.customDone)) {
      finishCustom(st, now, timing); changed = true; continue;
    }
    if (st.status === "select" && humans.every(p => p.submitted)) {
      autoSubmitRest(st); startVote(st, now, timing); changed = true; continue;
    }
    if (st.status === "vote" && humans.every(p => p.vote)) {
      tally(st, now, timing); changed = true; continue;
    }
    if (st.status === "tally" && humans.every(p => p.ready)) {
      nextRound(st, now, timing); changed = true; continue;
    }
    break;
  }
  return changed;
}

// 締め切りが来ていれば段階を進める。進めたら true。
export function onDeadline(st, now, timing = TIMING) {
  if (!st.deadline || now < st.deadline || !IN_GAME.includes(st.status)) return false;
  if (st.status === "custom") finishCustom(st, now, timing);
  else if (st.status === "select") { autoSubmitRest(st); startVote(st, now, timing); }
  else if (st.status === "vote") tally(st, now, timing);
  else if (st.status === "tally") nextRound(st, now, timing);
  return true;
}

// もう一度：前の対戦のもの（回・履歴・得点・手札・お題・投票）を消してロビーへ戻す。keep に無い人は外す。
export function resetToLobby(st, keep) {
  st.players.filter(p => !p.isAI && !keep.has(p.id)).forEach(p => removePlayer(st, p.id));
  st.status = "lobby";
  st.round = 0;
  st.position = null;
  st.flawDeck = [];
  st.flaws = emptyFlaws();
  st.deadline = 0;
  st.introUntil = 0;
  st.voting = null;
  st.history = [];
  st.players.forEach(resetForGame);
}
