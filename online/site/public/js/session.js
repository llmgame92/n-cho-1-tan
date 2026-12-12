// N長1短 online の画面: 画面の流れ（タイトル・マッチング・部屋・つながらない画面）の切り替えと、
// サーバーから届いたメッセージの受け取り。通信そのものは net.js / api.js、描画は render.js。
//
// つなぎ直しの決まり（docs/PROTOCOL.md の「閉じるときの番号」）
//   ・部屋のコードがあるあいだは「つながらない画面」に移らず、部屋の画面の上に「再接続中」の帯を出して、
//     上限つきの指数バックオフ（0.5秒から倍々・最大10秒・±20%）で無期限につなぎ直す
//   ・サーバーの稼働確認（/api/health）は、帯の文言を選ぶためだけに使う
//   ・画面が戻ってきたとき（visibilitychange）・回線が戻ったとき（online）は待たずにすぐつなぎ直す
//   ・4000（入れない）・4002（抜けた）・4003（外された）・4004（部屋が無い）・4005（ホストが鍵をかけている）はタイトルへ
//     （自動ではつなぎ直さない）。4001（別のタブ）は
//     「このタブで続ける」を押すまで待つ。4009（大きすぎる）は自動ではつなぎ直さない
//   ・一度もつながらないまま切れたら GET /api/rooms/<コード> で確かめ、404・400 なら「部屋が見つかりません」
//   ・停止モード（/api/* が 503 maintenance・4010 で閉じられた）は「一時停止しています」の画面へ移り、自動ではつなぎ直さない。
//     「もう一度確かめる」で再開を確かめ、部屋の中だったならその部屋へ戻る

import { S, blankCustom, serverNow, winnersOf } from "./state.js";
import { cleanName, getToken, saveName, setToken } from "./storage.js";
import { badCodeChars, isRoomCode, normalizeCode } from "./config.js";
import { announce, showToast } from "./util.js";
import { SFX } from "./sfx.js";
import { FX, reducedMotion } from "./fx.js";
import * as net from "./net.js";
import { checkOnline, postRoom, roomExists } from "./api.js";
import { render } from "./render.js";
import { dropDraft, flushDraftNow, restoreDraft } from "./draft.js";
import { openConfirm } from "./modal.js";
import { closeCutins, playReveal, playRoundCutins } from "./cutin.js";
import { openGuideIfFirstTime } from "./guide.js";

const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 10000;
const RATE_RETRY_MS = 3000;       // 4008（送りすぎ）のあとは少し待つ
const LOCKED_TEXT = "この部屋には、いま新しい人は入れません（ホストが鍵をかけています）";

let retryTimer = null;
let stopped = true;               // true のあいだは届いた close を無視する（自分で閉じた・タイトルへ戻った）
const joinedCodes = new Set();    // このページで一度でも入れた部屋

function scrollTop() {
  window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  const app = document.getElementById("app");   // 部屋の画面は真ん中の段（#app）だけがスクロールする（render.js）
  if (app) app.scrollTop = 0;
}

function resetReconn() { S.reconn = { tries: 0, nextAt: 0, reason: null }; }

function stopAll() {
  stopped = true;
  clearTimeout(retryTimer);
  net.disconnect();
}

function requireName() {
  S.name = cleanName(S.name);   // 前後の空白（全角も）を除いて12文字まで
  if (!S.name) { SFX.buzzer(); showToast("名前を入れてください"); render(); return false; }
  saveName(S.name);
  return true;
}

// ---------------------------------------------------------------------------
// つながらない画面（部屋のコードが無いとき＝部屋を作る・ランダムマッチを始めるときだけ）
// ---------------------------------------------------------------------------
async function goDownIfUnavailable() {
  const r = await checkOnline();
  if (r.ok) return false;
  if (r.rate) {   // IP ごとの回数制限（429 rate）：つながらない画面にはせず、少し待つよう伝える
    if (S.screen === "queue") backToTitle();
    SFX.buzzer();
    showToast(RATE_TEXT);
    return true;
  }
  if (r.maintenance) showPaused(null); else showDown(r.limited, null, r.internal);
  return true;
}

// つながらない画面のあいだは、DOWN_RETRY_MS ごと（と回線が戻ったとき）に稼働を確かめ、戻ったら元へ戻る。
// 停止モードのあいだは確かめない（「もう一度確かめる」だけ）
const RATE_TEXT = "接続の回数が多すぎます。1分ほど待ってからお試しください";
const DOWN_RETRY_MS = 20000;
let downTimer = null;
function armDownRetry() {
  clearTimeout(downTimer);
  downTimer = setTimeout(async () => {
    if (S.screen !== "down" || S.down.maintenance) return;
    const r = await checkOnline();
    if (S.screen !== "down" || S.down.maintenance) return;
    if (r.ok) { resumeFromDown("サーバーにつながるようになりました"); return; }
    if (r.maintenance) { showPaused(S.down.code); return; }
    if (S.down.limited !== !!r.limited || S.down.internal !== !!r.internal) { S.down = { ...S.down, limited: !!r.limited, internal: !!r.internal }; render(); }
    armDownRetry();
  }, DOWN_RETRY_MS);
}

// code：部屋の中で止まったときのその部屋（つながるようになったら戻る）。部屋を作る・マッチを始めるときは null
function enterDown(down) {
  stopAll();
  clearTimeout(retryTimer);
  releaseBack();
  S.screen = "down";
  S.down = down;
  S.view = null;
  S.code = null;
  S.pending = {};
  S.connState = "ok";
  resetReconn();
  SFX.buzzer();
  render();
  scrollTop();
}
function showDown(limited, code, internal) {
  enterDown({ limited: !!limited, internal: !!internal, maintenance: false, code: code || null });
  armDownRetry();
}
function showPaused(code) {
  clearTimeout(downTimer);
  enterDown({ limited: false, maintenance: true, code: code || null });
  announce("オンライン版はいま一時停止しています");
}

// 使えるようになった：部屋の中で止まったならその部屋へ（部屋が片付いていれば「見つかりません」でタイトルへ）、そうでなければタイトルへ
function resumeFromDown(msg) {
  const code = S.down && S.down.code;
  showToast(msg);
  if (code) { S.down = null; S.connState = "connecting"; connectRoom(code); }
  else backToTitle();
}

export async function retryOnline() {
  SFX.select();
  const r = await checkOnline();
  if (S.screen !== "down") return;
  if (r.ok) { resumeFromDown(S.down.maintenance ? "再開しました" : "つながりました！"); return; }
  S.down = { ...S.down, limited: !!r.limited, internal: !!r.internal, maintenance: !!r.maintenance };
  render();
  if (r.maintenance) { showToast("まだ一時停止しています"); return; }
  showToast("まだつながりません");
  armDownRetry();
}

// ---------------------------------------------------------------------------
// ランダムマッチ
// ---------------------------------------------------------------------------
export function startMatch() {
  if (!requireName()) return;
  SFX.submit();
  stopAll();
  stopped = false;
  S.screen = "queue";
  S.code = null;
  S.view = null;
  S.queue = { waiting: 1, startAt: Date.now() + 20000 };
  render();
  scrollTop();
  connectMatch(0);
}

// 待っている間に接続が切れたとき（電波が一瞬途切れたなど）は、タイトルへ戻す前に MATCH_RETRIES 回までつなぎ直す。
// サーバーは閉じた接続を組に入れないので、つなぎ直しても二重には数えられない（core/src/matchmaker.js）。
const MATCH_RETRIES = 2;
const MATCH_RETRY_MS = 1000;
function connectMatch(attempt) {
  net.connect("/api/match", "match", {
    onOpen() { net.send({ type: "hello", name: S.name }); },
    onMessage(m) {
      if (m.type === "queue") {
        S.offset = Number(m.now) - Date.now() || 0;
        S.queue = { waiting: Number(m.waiting) || 1, startAt: Number(m.startAt) || Date.now() };
        render();
      } else if (m.type === "matched") {
        const code = normalizeCode(m.code);
        if (!isRoomCode(code)) return;
        if (typeof m.token === "string") setToken(code, m.token);
        SFX.roundWin();
        connectRoom(code);
      } else if (m.type === "error") {
        showToast(String(m.message || "マッチングできませんでした"));
        if (m.fatal) { holdFatal(() => backToTitle()); return; }   // 直後に閉じられる。4010 なら停止中の画面へ
        backToTitle();
      }
    },
    async onClose(ev) {
      if (stopped || S.screen !== "queue") return;
      clearTimeout(fatalTimer);
      if (ev.code === 4010) { showPaused(null); return; }
      if (!ev.opened && await goDownIfUnavailable()) return;
      if (S.screen !== "queue") return;
      // サーバーが理由をつけて閉じたとき（4000・4008 など）はつなぎ直さない。理由なく切れたとき（1001・1005・1006）だけ
      if (ev.opened && attempt < MATCH_RETRIES && [1001, 1005, 1006].includes(ev.code)) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => { if (!stopped && S.screen === "queue") connectMatch(attempt + 1); }, MATCH_RETRY_MS);
        return;
      }
      showToast("マッチングの接続が切れました。もう一度お試しください");
      backToTitle();
    }
  });
}

// ---------------------------------------------------------------------------
// 部屋を作る・入る
// ---------------------------------------------------------------------------
export async function createRoom() {
  if (S.busy.create || !requireName()) return;   // 二度押しで部屋が2つできないように
  SFX.submit();
  S.busy.create = true;
  render();
  let r;
  try { r = await postRoom(); } finally { S.busy.create = false; }
  if (S.screen !== "title") return;
  render();
  if (r.code) {
    const code = normalizeCode(r.code);
    if (isRoomCode(code)) { connectRoom(code); return; }
  }
  if (r.maintenance) { showPaused(null); return; }
  if (!r.rate && r.status !== 400 && await goDownIfUnavailable()) return;
  SFX.buzzer();
  showToast(r.rate || r.status === 429 ? "部屋を作る回数が多すぎます。1分ほど待ってからお試しください" : r.error);
}

// 部屋コードの入力を確かめる。問題が無ければ ""、あれば画面に出す文。
export function codeProblem(raw) {
  const code = normalizeCode(raw);
  if (!code) return "部屋コードを入れてください";
  const bad = badCodeChars(code);
  if (bad.length) {
    return "部屋コードに「" + bad.join("・") + "」は使いません（読み間違えやすい 0・O・1・I・L は使わない決まりです）。もう一度見比べてください";
  }
  if (code.length !== 5) return "部屋コードは5文字です（いま" + code.length + "文字）";
  return "";
}

export function joinRoom() {
  if (!requireName()) return;
  const problem = codeProblem(S.joinCode);
  S.codeError = problem;
  if (problem) {
    SFX.buzzer();
    showToast(problem);
    render();
    const el = document.getElementById("code-input");
    if (el) el.focus();
    return;
  }
  SFX.submit();
  connectRoom(normalizeCode(S.joinCode));
}

export function connectRoom(code) {
  clearTimeout(retryTimer);
  stopped = false;
  if (S.code !== code) resetReconn();
  S.code = code;
  S.screen = "room";
  S.codeError = "";
  if (!S.view || S.view.code !== code) { S.view = null; S.lastStatus = null; S.lastRound = 0; }
  if (S.connState !== "reconnecting") S.connState = "connecting";
  render();
  let heard = false;   // この接続でサーバーから何か届いたか
  net.connect("/api/rooms/" + code + "/ws", "room", {
    onOpen() {
      const token = getToken(code);
      net.send(token ? { type: "hello", token, name: S.name } : { type: "hello", name: S.name });
    },
    onMessage(m) { heard = true; onRoomMessage(code, m); },
    onClose(ev) { onRoomClose(code, ev, heard); }
  });
}

function onRoomMessage(code, m) {
  if (stopped || S.code !== code) return;
  if (m.type === "joined") {
    if (typeof m.token === "string") setToken(code, m.token);
    joinedCodes.add(code);
    try { history.replaceState(null, "", "?r=" + code); } catch (e) { /* noop */ }
  } else if (m.type === "state") {
    onState(m);
  } else if (m.type === "error") {
    SFX.buzzer();
    showToast(String(m.message || ""));
    S.pending = {};
    S.deckSent = null;   // デッキを読み込めなかった：貼った URL は入力欄に残す
    // 直後に 4000（入れない）・4003（外された）・4005（鍵）・4010（停止モード）で閉じられる。理由はいまのトーストで出した。
    // 閉じた番号で行き先を決める（onRoomClose）。閉じられなければ少し待ってタイトルへ
    if (m.fatal) { holdFatal(() => { if (S.code === code) leaveToTitle(null); }); return; }
    render();
  }
}

// 致命的な error の後、閉じられるのを待つ（FATAL_WAIT_MS で閉じられなければ fallback）
const FATAL_WAIT_MS = 2000;
let fatalTimer = null;
function holdFatal(fallback) {
  clearTimeout(fatalTimer);
  fatalTimer = setTimeout(fallback, FATAL_WAIT_MS);
}

function onRoomClose(code, ev, heard) {
  if (stopped || S.code !== code) return;
  clearTimeout(fatalTimer);
  switch (ev.code) {
    case 4010:   // 停止モード（運営者がオンライン版を止めた）
      showPaused(code);
      return;
    case 4000:   // 入れない（理由は直前の error で出している）
      leaveToTitle(heard ? null : "部屋に入れませんでした");
      return;
    case 4005:   // ホストが鍵をかけていて、新しい人は入れない（理由はタイトルでも出す）
      leaveToTitle(LOCKED_TEXT);
      return;
    case 4003:   // ホストに外された（外された人が同じ合言葉で入り直そうとしたときも）
      leaveToTitle(heard ? null : "ホストに外されたため、この部屋には入れません");
      return;
    case 4002:   // 部屋から抜けた
      leaveToTitle("部屋から抜けました");
      return;
    case 4004:   // 部屋が無くなった
      roomGone(code);
      return;
    case 4001:   // 同じ人が別のタブ・端末でつないだ
      clearTimeout(retryTimer);
      S.connState = "replaced";
      announce("このゲームは別のタブで開いています。続けるには「このタブで続ける」を押してください");
      render();
      return;
    case 4009:   // メッセージが大きすぎる（画面の不具合）
      clearTimeout(retryTimer);
      S.connState = "failed";
      render();
      return;
    case 4008:   // 送りすぎ
      scheduleReconnect(RATE_RETRY_MS);
      return;
    default:     // 4408（hello が届かなかった）・回線断・サーバーの再起動・半開き
      if (!joinedCodes.has(code) && !heard) { checkRoomThenRetry(code); return; }
      scheduleReconnect(0);
  }
}

// 一度も入れないまま切れた：部屋があるかを確かめる（無ければタイトルへ、確かめられなければつなぎ直す）
async function checkRoomThenRetry(code) {
  S.connState = "reconnecting";
  render();
  const r = await roomExists(code);
  if (stopped || S.code !== code) return;
  if (r === "no") { roomGone(code); return; }
  if (r === "maintenance") { showPaused(code); return; }
  scheduleReconnect(r === "rate" ? RATE_RETRY_MS : 0);
}

function roomGone(code) {
  S.joinCode = code;
  leaveToTitle("部屋が見つかりません（コードが違うか、時間がたって片付きました）");
}

function scheduleReconnect(minDelay) {
  clearTimeout(retryTimer);
  const tries = S.reconn.tries++;
  const base = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * Math.pow(2, tries));
  const delay = Math.max(minDelay, Math.round(base * (0.8 + Math.random() * 0.4)));
  if (S.connState !== "reconnecting") announce("接続が切れました。自動でつなぎ直しています");
  S.connState = "reconnecting";
  S.reconn.nextAt = Date.now() + delay;
  if (navigator.onLine === false) S.reconn.reason = "offline";
  else if (tries <= 1 || tries % 4 === 3) updateReason();   // 停止モード（WebSocket では 503 の中身が見えない）もここで分かる
  render();
  retryTimer = setTimeout(() => { if (!stopped && S.code) connectRoom(S.code); }, delay);
}

// 帯の文言を選ぶためだけに稼働を確かめる（画面は移さない）
async function updateReason() {
  const r = await checkOnline();
  if (S.connState !== "reconnecting") return;
  if (r.maintenance) { showPaused(S.code); return; }   // 停止モード：つなぎ直しをやめる
  S.reconn.reason = navigator.onLine === false ? "offline" : r.ok ? null : r.rate ? "rate" : r.limited ? "limited" : "server";
  render();
}

// 帯の「今すぐつなぐ」・別のタブの「このタブで続ける」・4009 のあとの「もう一度つなぐ」
export function reconnectNow() {
  if (!S.code) return;
  SFX.select();
  resetReconn();
  if (S.connState === "replaced" || S.connState === "failed") S.connState = "connecting";
  connectRoom(S.code);
}

// 回線が戻った・画面が前に戻ってきた：待たずにつなぎ直す（別のタブに渡したとき・止めたときは除く）
function wake(probe) {
  if (stopped || !S.code || S.screen !== "room") return;
  if (S.connState === "replaced" || S.connState === "failed") return;
  if (net.isOpen()) { if (probe) net.probeNow(5000); return; }
  resetReconn();
  connectRoom(S.code);
}

// ---------------------------------------------------------------------------
// タイトルへ戻る・部屋から抜ける
// ---------------------------------------------------------------------------
function leaveToTitle(toast) {
  backToTitle();
  if (toast) showToast(toast);
}

export function backToTitle() {
  stopAll();
  closeCutins();
  clearTimeout(downTimer);
  clearTimeout(fatalTimer);
  dropDraft();
  S.pending = {};
  S.deckSent = null;
  S.deckInput = "";
  S.screen = "title";
  S.view = null;
  S.code = null;
  S.queue = null;
  S.connState = "ok";
  S.down = null;
  resetReconn();
  releaseBack(() => { try { history.replaceState(null, "", location.pathname); } catch (e) { /* noop */ } });
  render();
  scrollTop();
}

// 対戦の途中（自作カード〜開票）か。退出・戻る・閉じる の前に確かめる
function inGame() { return S.screen === "room" && !!S.view && ["custom", "select", "vote", "tally"].includes(S.view.status); }
const LEAVE_MSG = "対戦の途中です。退出しますか？\n抜けたままだと、あなたの番は書きかけ（下書き）があればそれを、無ければ CPU が代わりに出します。同じ端末で招待 URL を開くと、この対戦に戻れます。";

export function leaveRoom() {
  if (inGame()) { openConfirm(LEAVE_MSG, "退出する", doLeave); return; }
  doLeave();
}
function doLeave() {
  if (S.view && S.view.status === "lobby") net.send({ type: "leave" });
  SFX.deselect();
  backToTitle();
}

// ---------------------------------------------------------------------------
// サーバーから届いた状態
// ---------------------------------------------------------------------------
function onState(v) {
  const wasReconnecting = S.connState === "reconnecting" && S.reconn.tries > 0;
  const prev = S.lastStatus;
  const prevRound = S.lastRound;
  S.offset = Number(v.now) - Date.now() || 0;
  S.view = v;
  S.connState = "ok";
  S.pending = {};
  if (S.deckSent && v.deck && v.deck.shared) { S.deckInput = ""; S.deckSent = null; }   // 読み込めたので入力欄を空にする
  resetReconn();
  const changed = prev !== v.status || prevRound !== v.round;
  let cutin = 0;     // カットインを出す残りの時間（0 = 出さない）
  let reveal = 0;    // N長2短の短所②をめくる演出の残りの時間（0 = 出さない）
  if (changed) {
    announce(phaseText(v, prev));
    if (v.status === "select") { S.sel = []; S.jokerText = ""; }
    if (v.status === "vote") S.votePick = null;
    S.revealHold = 0;
    closeCutins();
    cutin = v.status === "select" ? introLeft(v, prev === "custom" || prev === "tally") : 0;
    reveal = v.status === "vote" && v.flaws && v.flaws.hasHidden ? introLeft(v, prev === "select") : 0;
    if (v.status === "custom") S.custom = blankCustom();
    if (v.status === "lobby" || v.status === "custom") S.barsShown = "";
    // 投票の段に入った瞬間：JOKER を含む回答のきらきらを、その段の始め（めくる演出の後）の少しのあいだだけ付けて描く
    if (v.status === "vote" && prev === "select") {
      S.jokerUntil = hasJokerAnswer(v) ? Date.now() + reveal + JOKER_GLOW_MS : 0;
      // 動きの印（joker-reveal）を、終わったあとの描き直しで外す（次の state が来なくても）
      const later = S.jokerUntil - Date.now();
      if (later > 0) setTimeout(() => { if (S.view && S.view.status === "vote") render(); }, later + 50);
    }
    // めくる演出のあいだは、上の段の短所②を裏のまま描く（views/parts.js の gameTop）
    if (reveal) S.revealHold = v.round;
    // 前の段階の下書きは送らない。サーバーに下書きがあれば（読み込み直した直後など）入力欄と選択へ戻す
    dropDraft();
    restoreDraft(v);
    if (inGame()) guardBack(); else releaseBack();
    if (!cutin) playPhaseFx(v, prev, reveal);   // カットイン・めくる演出を出すときは、演出が音を鳴らす
    scrollTop();
  }
  S.lastStatus = v.status;
  S.lastRound = v.round;
  render();
  if (cutin) playRoundCutins(v, prev === "custom" || Number(v.round) === 1, cutin);
  if (reveal) {
    const round = v.round;
    playReveal(v, reveal, () => { if (S.revealHold === round) { S.revealHold = 0; render(); } });
  }
  // 招待 URL から入った人には、名前を入れて部屋に入った後（ロビー）で遊び方ガイドを1回だけ出す
  if (S.cameByInvite && v.status === "lobby") { S.cameByInvite = false; openGuideIfFirstTime(); }
  if (wasReconnecting) showToast("つながりました");
}

// 段階の始めの演出（テーマ・回戦のカットイン、N長2短の短所②をめくる演出）を出すか。出すなら残りの時間（ミリ秒）、出さないなら 0。
// サーバーは演出の終わり（state の introUntil）まで締め切りの時計を止めている。その時刻より前に、このページで
// 前の段階から見ていた人（fromPrev）にだけ出す。途中から入り直した人・開き直した人（前の段階を見ていない）には出さない。
// 同じ段階で二度は出さない（つなぎ直しで同じ state がもう一度届いても）
const INTRO_MIN_MS = 300;
const introShown = new Set();
function introLeft(v, fromPrev) {
  if (!fromPrev) return 0;
  const left = Number(v.introUntil) - serverNow();
  if (!v.introUntil || left < INTRO_MIN_MS) return 0;
  const key = v.code + "/" + v.round + "/" + v.status + "/" + v.introUntil;
  if (introShown.has(key)) return 0;
  introShown.add(key);
  return left;
}

// 投票の段の回答に JOKER のカードがあるか
const JOKER_GLOW_MS = 2400;
function hasJokerAnswer(v) { return (v.players || []).some(p => (p.selected || []).some(c => c && c.j)); }

// 段階が変わったときの読み上げ（画面の見出しと同じ内容＋その段階でやること）
function phaseText(v, prev) {
  const r = "第" + Number(v.round) + "回戦。";
  switch (v.status) {
    case "lobby": return prev ? "ロビーに戻りました" : "部屋に入りました。部屋コード " + Array.from(String(v.code || "")).join(" ");
    case "custom": return "自作カードを入れる時間です";
    case "select": {
      const theme = v.position ? v.position.name : "";
      return (prev === "custom" || Number(v.round) === 1 ? "今回のテーマは" + theme + "。この人を「" + theme + "」として許せるかで選びます。全" + Number(v.maxRounds) + "回戦。" : "") +
        r + "テーマは" + theme + "。短所は「" + (v.flaws ? v.flaws.visible : "") + "」。手札から長所を選んでください";
    }
    case "vote": return r + "全員が出しました。" + (v.flaws && v.flaws.hasHidden ? "2枚目の短所は「" + v.flaws.hidden + "」。" : "") + "一番「" + (v.position ? v.position.name : "") + "として」許せる回答を選んで、投票してください";
    case "tally": return r + "開票結果。" + (v.voting ? v.voting.summary : "");
    case "final": return "最終結果。総合優勝は " + winnersOf(v.ranking || []).map(x => x.name).join("、");
  }
  return "";
}

function playPhaseFx(v, prev, reveal) {
  try {
    if (v.status === "custom") SFX.select();
    else if (v.status === "select") SFX.submit();
    else if (v.status === "vote") {
      const joker = prev === "select" && hasJokerAnswer(v);
      if (!reveal && !joker) SFX.select();   // めくる演出を出すときは、演出が音を鳴らす
      // JOKER は選んだ瞬間には音も演出も出さない（同じ部屋の人に分かってしまうため。actions.js）。全員の回答が並んだここで出す（めくる演出の後）
      if (joker) setTimeout(() => { SFX.joker(); FX.sparkleJoker(document.querySelector(".vote-pick .chipg.joker")); }, reveal || 0);
    } else if (v.status === "tally") {
      if (v.voting && v.voting.winnerId === v.youId) { SFX.roundWin(); FX.confetti(70); }
      else if (v.voting && v.voting.winnerId) SFX.roundWin();
      else SFX.gong();
    } else if (v.status === "final") { SFX.grandWin(); FX.confetti(140); }
    else if (v.status === "lobby" && prev) SFX.select();
  } catch (e) { /* 音が鳴らない環境でも続ける */ }
}

// 対戦の途中にブラウザの「戻る」を押したら、確かめてから抜ける（同じ URL の履歴を1つ足しておき、戻されたら足し直して尋ねる）。
// 対戦が終わった・部屋を出たときは、足した分を自分で戻して片付ける（「戻る」を2回押させない）
let backGuarded = false;
let afterPop = null;
function guardBack() {
  if (!inGame() || backGuarded) return;
  try {
    if (history.state && history.state.n1onGuard) backGuarded = true;   // 読み込み直した：足した履歴の上にいる
    else { history.pushState({ n1onGuard: 1 }, "", location.href); backGuarded = true; }
  } catch (e) { /* noop */ }
}
function releaseBack(then) {
  if (!backGuarded) { if (then) then(); return; }
  backGuarded = false;
  afterPop = then || null;
  try { history.back(); } catch (e) { runAfterPop(); }
}
function runAfterPop() { const f = afterPop; afterPop = null; if (f) f(); }
function onPopState() {
  if (afterPop) { runAfterPop(); return; }   // releaseBack が戻した
  if (!backGuarded) return;
  backGuarded = false;
  if (!inGame()) return;   // 対戦が終わっていれば、そのまま戻る
  guardBack();
  openConfirm(LEAVE_MSG, "退出する", doLeave);
}

// 起動時に1回だけ
export function initSession() {
  resetReconn();
  window.addEventListener("popstate", onPopState);
  // 対戦の途中にタブを閉じる・読み込み直すときは、ブラウザの確認を出す
  window.addEventListener("beforeunload", ev => { if (inGame() && S.connState === "ok") { ev.preventDefault(); ev.returnValue = ""; } });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") wake(true); else flushDraftNow(); });
  window.addEventListener("pagehide", flushDraftNow);
  window.addEventListener("online", () => {
    if (S.screen === "down") { if (!S.down.maintenance) { clearTimeout(downTimer); downTimer = null; retryOnline(); } return; }
    wake(false);
  });
  window.addEventListener("offline", () => {
    if (stopped || !S.code || S.screen !== "room") return;
    if (net.isOpen()) net.abandon("offline");
    else { S.reconn.reason = "offline"; render(); }
  });
}
