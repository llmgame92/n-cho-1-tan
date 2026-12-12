// N長1短 online のゲーム進行。部屋（Durable Object）から呼ばれる純粋な関数の集まり。
// 状態はすべてサーバーが持ち、各プレイヤーには viewFor() で「その人が見てよいものだけ」を返す。
// （他人の手札・提出前のカード・token は渡さない。投票先は開票のあとだけ）
// 人が入れた文（名前・自作カード・JOKER の文）は cleanText() を通す：NFKC・制御文字と URL の削除・一部の言葉の伏せ字・文字数の上限。
import {
  POSITIONS, FLAWS, STRENGTHS, CONTRADICTIONS, JOKER_IDEAS, HEAVY_FLAWS, STRONG_KEYWORDS
} from "./data.js";

import { MAX_PLAYERS, CUSTOM_MAX, CARD_MAX_LEN, NAME_MAX_LEN } from "./limits.js";

export const VERSION = "v0.0.1";
export const CUSTOM_SEC = 30;   // 自作カードを入れる時間
export const TALLY_SEC = 12;    // 開票を見せてから自動で次へ進むまで
export const DEFAULT_SETTINGS = { rule: "normal", joker: false, selectSec: 90, voteSec: 45, rounds: 3 };

// ---------------------------------------------------------------------------
// 入力の掃除（名前・自作カード・JOKER の文）
// ---------------------------------------------------------------------------
const NG_WORDS = [
  "死ね", "しね", "殺す", "ころす", "ちんこ", "ちんちん", "まんこ", "セックス", "レイプ", "強姦",
  "きちがい", "キチガイ", "ガイジ", "かたわ", "チョン", "支那", "sex", "fuck", "shit", "nigger", "ニガー"
];
const URL_RE = /(https?:\/\/|www\.)\S*|\b[\w-]+\.(com|net|org|jp|io|me|ly|gg|xyz)\b\S*/gi;

export function cleanText(raw, maxLen) {
  let s = String(raw == null ? "" : raw).normalize("NFKC");
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "");
  s = s.replace(URL_RE, "");
  s = s.replace(/\s+/g, " ").trim();
  const lower = s.toLowerCase();
  for (const w of NG_WORDS) {
    let idx = lower.indexOf(w.toLowerCase());
    while (idx >= 0) {
      s = s.slice(0, idx) + "＊".repeat(w.length) + s.slice(idx + w.length);
      idx = s.toLowerCase().indexOf(w.toLowerCase(), idx + w.length);
    }
  }
  return Array.from(s).slice(0, maxLen).join("");
}

// ---------------------------------------------------------------------------
// 共通
// ---------------------------------------------------------------------------
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isContradicting(text, flawList) {
  return flawList.some(f => (CONTRADICTIONS[f] || []).includes(text));
}

function activeFlaws(st) {
  return [st.flaws.visible, st.flaws.revealed ? st.flaws.hidden : null].filter(Boolean);
}

function cpuName(st) {
  const used = new Set(st.players.map(p => p.name));
  for (const c of "ABCD") { if (!used.has("CPU " + c)) return "CPU " + c; }
  return "CPU";
}

function randomId(prefix) {
  return prefix + Math.random().toString(36).slice(2, 10);
}

// ---------------------------------------------------------------------------
// 部屋と参加者
// ---------------------------------------------------------------------------
export function createRoom({ code, mode, settings, now }) {
  return {
    code, mode, // mode: "room"（部屋を立てる） | "match"（ランダムマッチ）
    status: "lobby", // lobby | custom | select | vote | tally | final
    settings: { ...DEFAULT_SETTINGS, ...(settings || {}) },
    hostId: null,
    players: [],
    round: 0,
    position: null,
    flawDeck: [],
    flaws: { visible: "", hidden: null, revealed: false },
    deadline: 0,
    voting: null,
    history: [],
    deck: null, // null = 標準デッキ。共有デッキを読み込むと { flaws, strengths }
    createdAt: now,
    lastActive: now
  };
}

export function addPlayer(st, { name, isAI, token }) {
  if (st.players.length >= MAX_PLAYERS) return null;
  const p = {
    id: randomId(isAI ? "c" : "p"),
    token: isAI ? null : (token || crypto.randomUUID()),
    name: isAI ? cpuName(st) : (cleanText(name, NAME_MAX_LEN) || "プレイヤー" + (st.players.length + 1)),
    isAI: !!isAI,
    score: 0,
    hand: [],
    selected: [],
    submitted: false,
    timedOut: false,
    custom: [],
    customDone: false,
    vote: null,
    ready: false
  };
  // 同じ名前が並ばないように番号を付ける
  if (!isAI && st.players.some(q => q.name === p.name)) {
    let n = 2;
    while (st.players.some(q => q.name === p.name + n)) n++;
    p.name = Array.from(p.name).slice(0, NAME_MAX_LEN - String(n).length).join("") + n;
  }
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

// ---------------------------------------------------------------------------
// 進行
// ---------------------------------------------------------------------------
export function startCustom(st, now) {
  st.status = "custom";
  st.round = 0;
  st.history = [];
  st.players.forEach(p => {
    p.score = 0; p.hand = []; p.selected = []; p.submitted = false; p.timedOut = false;
    p.custom = []; p.customDone = p.isAI; p.vote = null; p.ready = false;
  });
  st.deadline = now + CUSTOM_SEC * 1000;
}

export function submitCustom(st, pid, cards) {
  const p = st.players.find(q => q.id === pid);
  if (!p || st.status !== "custom" || p.isAI) return false;
  const list = Array.isArray(cards) ? cards.slice(0, CUSTOM_MAX) : [];
  p.custom = list
    .map(c => ({ kind: c && c.kind === "flaw" ? "flaw" : "strength", t: cleanText(c && c.text, CARD_MAX_LEN) }))
    .filter(c => c.t.replace(/＊/g, "").length > 0);
  p.customDone = true;
  return true;
}

function deal(st) {
  const { joker } = st.settings;
  const handSize = joker ? 9 : 10;
  const deck = shuffle(st.deck ? st.deck.strengths : STRENGTHS).map(t => ({ t, by: null, j: false }));
  st.players.forEach(p => {
    p.hand = deck.splice(0, handSize);
    if (joker) p.hand.push({ t: "", by: null, j: true });
  });
  // 自作の長所は、なるべく作った本人以外の手札へ1枚ずつ入れる（必ず誰かの手に渡る）
  const customStrengths = shuffle(st.players.flatMap(p => p.custom.filter(c => c.kind === "strength").map(c => ({ t: c.t, by: p.name, owner: p.id }))));
  customStrengths.forEach((c, i) => {
    const others = st.players.filter(p => p.id !== c.owner);
    const pool = others.length ? others : st.players;
    const target = pool.slice().sort((a, b) => a.hand.filter(x => x.by).length - b.hand.filter(x => x.by).length || Math.random() - 0.5)[0];
    const replaceable = target.hand.map((x, k) => (!x.by && !x.j ? k : -1)).filter(k => k >= 0);
    const k = replaceable[Math.floor(Math.random() * replaceable.length)];
    if (k !== undefined) target.hand[k] = { t: c.t, by: c.by, j: false };
  });
  st.players.forEach(p => { p.hand = shuffle(p.hand); });
  // 自作の短所は先に使う（3回戦のどこかで必ず出る）
  const customFlaws = shuffle(st.players.flatMap(p => p.custom.filter(c => c.kind === "flaw").map(c => ({ t: c.t, by: p.name }))));
  st.flawDeck = customFlaws.concat(shuffle(st.deck ? st.deck.flaws : FLAWS).map(t => ({ t, by: null })));
  st.position = shuffle(POSITIONS)[0];
}

// 今の人数・ルールで足りないカード。足りていれば ""。
export function deckShortage(st) {
  const flaws = st.deck ? st.deck.flaws.length : FLAWS.length;
  const strengths = st.deck ? st.deck.strengths.length : STRENGTHS.length;
  const needF = st.settings.rounds * (st.settings.rule === "blackjack" ? 2 : 1);
  const needS = (st.settings.joker ? 9 : 10) * st.players.length;
  const msgs = [];
  if (flaws < needF) msgs.push("短所があと" + (needF - flaws) + "枚");
  if (strengths < needS) msgs.push("長所があと" + (needS - strengths) + "枚");
  return msgs.length ? "デッキが足りません（" + msgs.join("・") + "必要です）" : "";
}

export function finishCustom(st, now) {
  deal(st);
  st.round = 1;
  setupRound(st, now);
}

function setupRound(st, now) {
  const bj = st.settings.rule === "blackjack";
  const v = st.flawDeck.shift();
  const h = bj ? st.flawDeck.shift() : null;
  st.flaws = { visible: v.t, visibleBy: v.by, hidden: h ? h.t : null, hiddenBy: h ? h.by : null, revealed: false };
  st.players.forEach(p => { p.selected = []; p.submitted = false; p.timedOut = false; p.vote = null; p.ready = false; });
  st.voting = null;
  st.status = "select";
  st.deadline = now + st.settings.selectSec * 1000;
  st.players.filter(p => p.isAI).forEach(p => applyMove(st, p, cpuMove(st, p)));
}

function applyMove(st, p, move) {
  const idx = Array.from(new Set(move.indices)).filter(i => Number.isInteger(i) && i >= 0 && i < p.hand.length);
  p.selected = idx.map(i => {
    const c = p.hand[i];
    return { t: c.j ? (move.jokerText || "") : c.t, by: c.by, j: c.j };
  });
  p.hand = p.hand.filter((_, i) => !idx.includes(i));
  p.submitted = true;
}

// 人の提出。戻り値は null（成功）か、画面に出すエラー文。
export function submitSelection(st, pid, indices, jokerText) {
  const p = st.players.find(q => q.id === pid);
  if (!p || st.status !== "select" || p.submitted) return "いまは提出できません";
  const idx = Array.from(new Set(Array.isArray(indices) ? indices : [])).filter(i => Number.isInteger(i) && i >= 0 && i < p.hand.length);
  const usable = p.hand.filter(c => c.j || !isContradicting(c.t, [st.flaws.visible])).length;
  if (usable > 0 && idx.length === 0) return "長所カードを1枚以上選んでください";
  if (idx.some(i => !p.hand[i].j && isContradicting(p.hand[i].t, [st.flaws.visible]))) return "短所と矛盾するカードは選べません";
  const jt = cleanText(jokerText, CARD_MAX_LEN);
  const usesJoker = idx.some(i => p.hand[i].j);
  if (usesJoker && !jt.replace(/＊/g, "")) return "JOKER の長所を入力してください";
  applyMove(st, p, { indices: idx, jokerText: jt });
  return null;
}

function cpuJokerText(st) {
  const shortFlaw = Array.from(st.flaws.visible).slice(0, 8).join("");
  const map = {
    "採用面接": "「" + shortFlaw + "」を補って余りある圧倒的な実績と即戦力",
    "友達": "「" + shortFlaw + "」すら笑い話にできる最高のノリと優しさ",
    "恋人": "「" + shortFlaw + "」が気にならないほど一途に愛してくれる",
    "ルームメイト": "家賃と光熱費を全額負担してくれる神のような寛大さ",
    "仕事相手": "どんなトラブルも即座に解決してくれる頼もしさ"
  };
  return map[st.position.name] || JOKER_IDEAS[Math.floor(Math.random() * JOKER_IDEAS.length)];
}

// 元の1台版の CPU の考え方をそのまま移したもの
export function cpuMove(st, p) {
  const visible = st.flaws.visible;
  const remRounds = st.settings.rounds - st.round + 1;
  const isHeavy = HEAVY_FLAWS.has(visible) || st.settings.rule === "blackjack";
  const cands = p.hand.map((c, index) => {
    if (!c.j && isContradicting(c.t, [visible])) return null;
    let score = 20 + Math.random() * 20;
    if (c.j) score = (remRounds === 1 || isHeavy) ? 90 : 30;
    else if (STRONG_KEYWORDS.some(k => c.t.includes(k))) score += 28;
    return { index, c, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  if (!cands.length) return { indices: [], jokerText: "" };
  let count = isHeavy ? 2 : 1;
  if (remRounds === 1) count = Math.min(cands.length, Math.max(2, Math.min(4, p.hand.length)));
  else if (isHeavy && Math.random() < 0.35) count = 3;
  else if (!isHeavy && Math.random() < 0.45) count = 2;
  count = Math.max(1, Math.min(count, cands.length));
  const chosen = cands.slice(0, count);
  return { indices: chosen.map(c => c.index), jokerText: chosen.some(c => c.c.j) ? cpuJokerText(st) : "" };
}

function cpuVote(st, voter) {
  const flaws = activeFlaws(st);
  let best = null, bestScore = -999;
  st.players.forEach(p => {
    let score = 45;
    const n = p.selected.length;
    if (n === 0) score -= 50;
    else if (n === 1) score += 26;
    else if (n === 2) score += 18;
    else if (n === 3) score += 6;
    else score -= (n - 3) * 8;
    p.selected.forEach(c => {
      if (c.j) score += 22;
      else {
        if (STRONG_KEYWORDS.some(k => c.t.includes(k))) score += 14;
        if (isContradicting(c.t, flaws)) score -= 50;
      }
    });
    score += Math.random() * 14 - 7;
    if (score > bestScore) { bestScore = score; best = p.id; }
  });
  return best;
}

export function startVote(st, now) {
  st.status = "vote";
  if (st.flaws.hidden) st.flaws.revealed = true;
  st.deadline = now + st.settings.voteSec * 1000;
  st.players.forEach(p => { p.vote = null; });
  st.players.filter(p => p.isAI).forEach(p => { p.vote = cpuVote(st, p); });
}

export function castVote(st, pid, targetId) {
  const p = st.players.find(q => q.id === pid);
  if (!p || st.status !== "vote" || p.vote) return "いまは投票できません";
  if (!st.players.some(q => q.id === targetId)) return "投票先が見つかりません";
  p.vote = targetId;
  return null;
}

export function tally(st, now) {
  const counts = {};
  st.players.forEach(p => { counts[p.id] = 0; });
  st.players.forEach(p => { if (p.vote && counts[p.vote] !== undefined) counts[p.vote] += 1; });
  const max = Math.max(...Object.values(counts));
  let tops = st.players.filter(p => counts[p.id] === max).map(p => p.id);
  let winnerId = null, summary = "";
  const byId = id => st.players.find(p => p.id === id);
  if (max === 0) {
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
  st.deadline = now + TALLY_SEC * 1000;
}

export function nextRound(st, now) {
  if (st.round >= st.settings.rounds) {
    st.status = "final";
    st.deadline = 0;
    return;
  }
  st.round += 1;
  setupRound(st, now);
}

// 人の操作が揃ったか。接続の切れた人は待たない（時間切れまで待つのは、つながっている人だけ）。
export function advanceIfReady(st, now, connected) {
  const waiting = p => !p.isAI && connected.has(p.id);
  let changed = false;
  for (let guard = 0; guard < 4; guard++) {
    if (st.status === "custom" && st.players.filter(waiting).every(p => p.customDone)) {
      finishCustom(st, now); changed = true; continue;
    }
    if (st.status === "select" && st.players.filter(waiting).every(p => p.submitted)) {
      autoSubmitRest(st); startVote(st, now); changed = true; continue;
    }
    if (st.status === "vote" && st.players.filter(waiting).every(p => p.vote)) {
      tally(st, now); changed = true; continue;
    }
    if (st.status === "tally" && st.players.filter(waiting).length > 0 && st.players.filter(waiting).every(p => p.ready)) {
      nextRound(st, now); changed = true; continue;
    }
    break;
  }
  return changed;
}

function autoSubmitRest(st) {
  st.players.filter(p => !p.submitted).forEach(p => { applyMove(st, p, cpuMove(st, p)); p.timedOut = true; });
}

// 時間切れ
export function onDeadline(st, now) {
  if (!st.deadline || now < st.deadline) return false;
  if (st.status === "custom") { st.players.forEach(p => { p.customDone = true; }); finishCustom(st, now); return true; }
  if (st.status === "select") { autoSubmitRest(st); startVote(st, now); return true; }
  if (st.status === "vote") { tally(st, now); return true; }
  if (st.status === "tally") { nextRound(st, now); return true; }
  return false;
}

// ---------------------------------------------------------------------------
// 画面に渡すもの（他人の手札・投票先・token は渡さない）
// ---------------------------------------------------------------------------
export function viewFor(st, pid, connected, now) {
  const me = st.players.find(p => p.id === pid);
  const flaws = activeFlaws(st);
  const showSelections = ["vote", "tally", "final"].includes(st.status);
  const cardView = c => ({ t: c.t, by: c.by, j: c.j, contra: !c.j && isContradicting(c.t, flaws) });
  const ranking = st.status === "final"
    ? st.players.slice().sort((a, b) => b.score - a.score).map(p => ({ id: p.id, name: p.name, score: p.score }))
    : null;
  return {
    type: "state",
    version: VERSION,
    now,
    code: st.code,
    mode: st.mode,
    status: st.status,
    hostId: st.hostId,
    youId: pid,
    settings: st.settings,
    round: st.round,
    maxRounds: st.settings.rounds,
    deadline: st.deadline,
    position: st.position,
    flaws: {
      visible: st.flaws.visible,
      visibleBy: st.flaws.visibleBy || null,
      hasHidden: !!st.flaws.hidden,
      hidden: st.flaws.revealed ? st.flaws.hidden : null,
      hiddenBy: st.flaws.revealed ? (st.flaws.hiddenBy || null) : null
    },
    players: st.players.map(p => ({
      id: p.id,
      name: p.name,
      isAI: p.isAI,
      connected: p.isAI || connected.has(p.id),
      score: p.score,
      handCount: p.hand.length,
      customDone: p.customDone,
      submitted: p.submitted,
      timedOut: p.timedOut,
      voted: !!p.vote,
      ready: p.ready,
      selected: (showSelections || p.id === pid) ? p.selected.map(cardView) : null,
      leftover: st.status === "final" ? p.hand.map(c => ({ t: c.j ? "" : c.t, by: c.by, j: c.j })) : null
    })),
    you: me ? {
      hand: me.hand.map(c => ({ ...cardView(c), contra: !c.j && isContradicting(c.t, [st.flaws.visible]) })),
      custom: me.custom,
      vote: me.vote
    } : null,
    voting: st.status === "tally" || st.status === "final" ? st.voting : null,
    history: st.history,
    deck: {
      shared: !!st.deck,
      flaws: st.deck ? st.deck.flaws.length : FLAWS.length,
      strengths: st.deck ? st.deck.strengths.length : STRENGTHS.length,
      shortage: st.status === "lobby" ? deckShortage(st) : ""
    },
    ranking
  };
}
