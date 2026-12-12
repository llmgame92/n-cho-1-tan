// N長1短 online の画面: 画面の流れ（タイトル・マッチング・部屋・つながらない画面）の切り替えと、
// サーバーから届いたメッセージの受け取り。通信そのものは net.js / api.js、描画は render.js。

import { S, blankCustom } from "./state.js";
import { getToken, saveName, setToken } from "./storage.js";
import { showToast } from "./util.js";
import { SFX } from "./sfx.js";
import { FX } from "./fx.js";
import * as net from "./net.js";
import { checkOnline, postRoom } from "./api.js";
import { render } from "./render.js";

let reconnectTimer = null;
let reconnectTries = 0;
let leaving = false;

function scrollTop() { window.scrollTo({ top: 0, behavior: "smooth" }); }

function closeSocket() {
  leaving = true;
  clearTimeout(reconnectTimer);
  net.disconnect();
}

function requireName() {
  S.name = String(S.name || "").trim();
  if (!S.name) { SFX.buzzer(); showToast("名前を入れてください"); return false; }
  saveName(S.name);
  return true;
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
  S.view = null;
  SFX.buzzer();
  render();
  scrollTop();
}

export async function retryOnline() {
  SFX.select();
  const r = await checkOnline();
  if (r.ok) {
    showToast("つながりました！");
    if (S.code) connectRoom(S.code); else backToTitle();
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
  leaving = false;
  S.screen = "queue";
  S.queue = { waiting: 1, startAt: Date.now() + 20000 };
  render();
  net.connect("/api/match?name=" + encodeURIComponent(S.name), "match", {
    onMessage(m) {
      if (m.type === "queue") {
        S.offset = Number(m.now) - Date.now() || 0;
        S.queue = { waiting: Number(m.waiting) || 1, startAt: Number(m.startAt) || Date.now() };
        render();
      } else if (m.type === "matched") {
        setToken(m.code, m.token);
        SFX.roundWin();
        connectRoom(m.code);
      } else if (m.type === "error") {
        showToast(String(m.message || ""));
        backToTitle();
      }
    },
    async onClose(ev) {
      if (leaving || S.screen !== "queue") return;
      if (!ev.opened && await goDownIfUnavailable()) return;
      showToast("マッチングの接続が切れました。もう一度お試しください");
      backToTitle();
    }
  });
}

export async function createRoom() {
  if (!requireName()) return;
  SFX.submit();
  const r = await postRoom();
  if (r.code) { connectRoom(r.code); return; }
  if (await goDownIfUnavailable()) return;
  SFX.buzzer();
  showToast(r.error);
}

export function joinRoom() {
  if (!requireName()) return;
  const raw = String(S.joinCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.length !== 5) { SFX.buzzer(); showToast("部屋コードは5文字です"); return; }
  SFX.submit();
  connectRoom(raw);
}

export function connectRoom(code) {
  closeSocket();
  leaving = false;
  S.code = code;
  S.screen = "room";
  if (!S.view || S.view.code !== code) { S.view = null; S.lastStatus = null; }
  render();
  const token = getToken(code);
  net.connect("/api/rooms/" + code + "/ws?token=" + encodeURIComponent(token) + "&name=" + encodeURIComponent(S.name), "room", {
    onOpen() { reconnectTries = 0; S.connState = "ok"; },
    onMessage(m) {
      if (m.type === "joined") {
        if (m.token) setToken(code, m.token);
        try { history.replaceState(null, "", "?r=" + code); } catch (e) { /* noop */ }
      } else if (m.type === "state") {
        onState(m);
      } else if (m.type === "error") {
        SFX.buzzer();
        showToast(String(m.message || ""));
        if (m.fatal) { leaving = true; backToTitle(); }
      }
    },
    async onClose(ev) {
      if (leaving) return;
      if (ev.code >= 4000 && ev.code < 4100) return; // 拒否・置き換え・退出は再接続しない
      if (!ev.opened && (reconnectTries === 0 || reconnectTries % 3 === 2) && await goDownIfUnavailable()) return;
      scheduleReconnect();
    }
  });
}

function scheduleReconnect() {
  S.connState = "reconnecting";
  render();
  if (reconnectTries >= 12) {
    showToast("サーバーにつながりません。時間をおいて開き直してください");
    return;
  }
  const delay = Math.min(8000, 700 * Math.pow(1.6, reconnectTries++));
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => { if (S.screen === "room" && S.code) connectRoom(S.code); }, delay);
}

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
  scrollTop();
}

export function leaveRoom() {
  if (S.view && S.view.status === "lobby") net.send({ type: "leave" });
  SFX.deselect();
  backToTitle();
}

function onState(v) {
  const prev = S.lastStatus;
  const prevRound = S.lastRound;
  S.offset = Number(v.now) - Date.now() || 0;
  S.view = v;
  S.connState = "ok";
  const changed = prev !== v.status || prevRound !== v.round;
  if (changed) {
    if (v.status === "select") { S.sel = []; S.jokerText = ""; }
    if (v.status === "custom") S.custom = blankCustom();
    playPhaseFx(v, prev);
    scrollTop();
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

// 起動時に1回だけ：画面が戻ってきたら、切れていればすぐつなぎ直す（スマホのスリープ明けなど）
export function initSession() {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && S.screen === "room" && S.code && !net.isOpen()) {
      reconnectTries = 0;
      connectRoom(S.code);
    }
  });
}
