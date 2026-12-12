// N長1短 online の画面: サーバーとの通信。使うのは同じサーバーの /api/health・/api/rooms・/api/rooms/<コード>/ws・/api/match だけ。
// （みんなのサーバーの稼働確認だけは servers.js が外のサーバーの /api/health を読む）

import { getToken, saveName, setToken } from "./storage.js";
import { S } from "./state.js";
import { showToast } from "./util.js";
import { loadServers } from "./servers.js";
import { render } from "./render.js";

// ---------------------------------------------------------------------------
// 通信
// ---------------------------------------------------------------------------
function wsUrl(path) {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return proto + "//" + location.host + path;
}

function closeSocket() {
  S.leaving = true;
  clearTimeout(S.reconnectTimer);
  clearInterval(S.pingTimer);
  if (S.ws) { try { S.ws.close(1000, "leave"); } catch (e) { /* noop */ } }
  S.ws = null;
  S.wsKind = null;
}

function startPing(ws) {
  clearInterval(S.pingTimer);
  S.pingTimer = setInterval(() => {
    if (ws.readyState === 1) ws.send('{"type":"ping"}');
  }, 30000);
}

export function send(obj) {
  if (!S.ws || S.ws.readyState !== 1) { showToast("接続が切れています。再接続中…"); return false; }
  S.ws.send(JSON.stringify(obj));
  return true;
}

function requireName() {
  const v = (document.getElementById("name-input") || {}).value;
  if (typeof v === "string") S.name = v.trim();
  if (!S.name) { SFX.buzzer(); showToast("名前を入れてください"); return false; }
  saveName(S.name);
  return true;
}

// オンライン対戦のサーバーが使えるか。使えなければ { ok:false, limited }。
// limited = 無料枠の上限（429 / Cloudflare の 1027 / 503 capacity）とみられる。
async function checkOnline() {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { /* HTML が返るのは上限超えのとき */ }
    if (res.ok && data && data.ok) return { ok: true };
    const limited = res.status === 429 || /1027|rate limit|capacity/i.test(text) || (data && data.error === "capacity") || (!data && res.status < 500);
    return { ok: false, limited };
  } catch (e) {
    return { ok: false, limited: false };
  }
}

async function goDownIfUnavailable() {
  const r = await checkOnline();
  if (r.ok) return false;
  showDown(r.limited);
  return true;
}

function showDown(limited) {
  closeSocket();
  S.screen = "down";
  S.down = { limited: !!limited };
  loadServers();
  S.view = null;
  SFX.buzzer();
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export async function retryOnline() {
  SFX.select();
  const r = await checkOnline();
  if (r.ok) {
    showToast("つながりました！");
    const code = S.code;
    if (code) connectRoom(code); else backToTitle();
  } else {
    S.down = { limited: r.limited };
    render();
    showToast("まだつながりません");
  }
}


export function startMatch() {
  if (!requireName()) return;
  SFX.submit();
  closeSocket();
  S.leaving = false;
  S.screen = "queue";
  S.queue = { waiting: 1, startAt: Date.now() + 20000 };
  render();
  const ws = new WebSocket(wsUrl("/api/match?name=" + encodeURIComponent(S.name)));
  S.ws = ws; S.wsKind = "match";
  let opened = false;
  ws.onopen = () => { opened = true; startPing(ws); };
  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.type === "queue") {
      S.offset = m.now - Date.now();
      S.queue = { waiting: m.waiting, startAt: m.startAt };
      render();
    } else if (m.type === "matched") {
      setToken(m.code, m.token);
      S.ws = null;
      SFX.roundWin();
      connectRoom(m.code);
    } else if (m.type === "error") {
      showToast(m.message);
      backToTitle();
    }
  };
  ws.onclose = async () => {
    if (S.ws !== ws || S.leaving) return;
    if (!opened && await goDownIfUnavailable()) return;
    showToast("マッチングの接続が切れました。もう一度お試しください");
    backToTitle();
  };
}

export async function createRoom() {
  if (!requireName()) return;
  SFX.submit();
  try {
    const res = await fetch("/api/rooms", { method: "POST" });
    let data = null;
    try { data = await res.json(); } catch (e) { /* JSON でないのは上限超えのとき */ }
    if (!res.ok || !data) { if (await goDownIfUnavailable()) return; }
    data = data || {};
    if (!res.ok || !data.code) throw new Error(data.error || "部屋を作れませんでした");
    connectRoom(data.code);
  } catch (e) {
    if (await goDownIfUnavailable()) return;
    SFX.buzzer();
    showToast(e.message || "部屋を作れませんでした");
  }
}

export function joinRoom() {
  if (!requireName()) return;
  const raw = ((document.getElementById("code-input") || {}).value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.length !== 5) { SFX.buzzer(); showToast("部屋コードは5文字です"); return; }
  SFX.submit();
  connectRoom(raw);
}

export function connectRoom(code) {
  closeSocket();
  S.leaving = false;
  S.code = code;
  S.screen = "room";
  if (!S.view || S.view.code !== code) { S.view = null; S.lastStatus = null; }
  render();
  const token = getToken(code);
  const ws = new WebSocket(wsUrl("/api/rooms/" + code + "/ws?token=" + encodeURIComponent(token) + "&name=" + encodeURIComponent(S.name)));
  S.ws = ws; S.wsKind = "room";
  let opened = false;
  ws.onopen = () => { opened = true; S.reconnectTries = 0; S.connState = "ok"; startPing(ws); };
  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.type === "joined") {
      if (m.token) setToken(code, m.token);
      try { history.replaceState(null, "", "?r=" + code); } catch (e) { /* noop */ }
    } else if (m.type === "state") {
      onState(m);
    } else if (m.type === "error") {
      if (m.fatal) {
        S.leaving = true;
        SFX.buzzer();
        showToast(m.message);
        backToTitle();
      } else {
        SFX.buzzer();
        showToast(m.message);
      }
    }
  };
  ws.onclose = async ev => {
    if (S.ws !== ws || S.leaving) return;
    if (ev.code >= 4000 && ev.code < 4100) return; // 拒否・置き換え・退出は再接続しない
    if (!opened && (S.reconnectTries === 0 || S.reconnectTries % 3 === 2) && await goDownIfUnavailable()) return;
    scheduleReconnect();
  };
}

function scheduleReconnect() {
  S.connState = "reconnecting";
  render();
  if (S.reconnectTries >= 12) {
    showToast("サーバーにつながりません。時間をおいて開き直してください");
    return;
  }
  const delay = Math.min(8000, 700 * Math.pow(1.6, S.reconnectTries++));
  clearTimeout(S.reconnectTimer);
  S.reconnectTimer = setTimeout(() => { if (S.screen === "room" && S.code) connectRoom(S.code); }, delay);
}

// 画面が戻ってきたら、切れていればすぐつなぎ直す（スマホのスリープ明けなど）
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && S.screen === "room" && S.code && (!S.ws || S.ws.readyState > 1)) {
    S.reconnectTries = 0;
    connectRoom(S.code);
  }
});

export function backToTitle() {
  closeSocket();
  S.screen = "title";
  S.view = null;
  S.code = null;
  S.queue = null;
  S.connState = "ok";
  S.down = null;
  try { history.replaceState(null, "", location.pathname); } catch (e) { /* noop */ }
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export function leaveRoom() {
  if (S.view && S.view.status === "lobby") send({ type: "leave" });
  SFX.deselect();
  backToTitle();
}

function onState(v) {
  const prev = S.lastStatus;
  const prevRound = S.lastRound;
  S.offset = v.now - Date.now();
  S.view = v;
  S.connState = "ok";
  const changed = prev !== v.status || prevRound !== v.round;
  if (changed) {
    if (v.status === "select") { S.sel = []; S.jokerText = ""; }
    if (v.status === "custom") { S.custom = [{ kind: "strength", text: "" }, { kind: "strength", text: "" }, { kind: "flaw", text: "" }]; }
    playPhaseFx(v, prev);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  S.lastStatus = v.status;
  S.lastRound = v.round;
  render();
}

function playPhaseFx(v, prev) {
  try {
    if (v.status === "custom") SFX.select();
    else if (v.status === "select") SFX.submit();
    else if (v.status === "vote") {
      if (v.flaws.hasHidden) { SFX.revealImpact(); FX.flash("crimson"); FX.shakeScreen(); }
      else SFX.select();
    } else if (v.status === "tally") {
      if (v.voting && v.voting.winnerId === v.youId) { SFX.roundWin(); FX.confetti(70); }
      else if (v.voting && v.voting.winnerId) SFX.roundWin();
      else SFX.gong();
    } else if (v.status === "final") { SFX.grandWin(); FX.confetti(140); }
    else if (v.status === "lobby" && prev) SFX.select();
  } catch (e) { /* 音が鳴らない環境でも続ける */ }
}
