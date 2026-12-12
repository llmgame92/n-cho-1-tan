// N長1短 online の画面。状態はすべてサーバーが持ち、ここは表示と操作の送信だけを受け持つ。
"use strict";

const APP_VERSION = "v0.0.1";
const OFFLINE_URL = "https://n-cho-1-tan.pages.dev/";
const SELFHOST_URL = "selfhost.html";
const TERMS_URL = "terms.html";
const OFFICIAL_HOST = "n-cho-1-tan-online.pages.dev";
const OFFICIAL_URL = "https://" + OFFICIAL_HOST + "/";
// 公式サーバーか（自分で立てたサーバーではバナーを出さず、有志のサーバーである旨を出す）
const IS_OFFICIAL = location.hostname === OFFICIAL_HOST || location.hostname.endsWith("." + OFFICIAL_HOST);
const BANNER_KEY = "n1on.banner.closedAt";
const BANNER_HIDE_MS = 3 * 60 * 60 * 1000; // × を押したら、そのプレー中（3時間）は出さない
const NAME_KEY = "n1on.name";
const TOKEN_KEY = code => "n1on.tok." + code;

const S = {
  screen: "title",          // title | queue | room | down
  down: null,               // { limited: bool } つながらない理由
  name: loadName(),
  joinCode: "",
  ws: null,
  wsKind: null,             // match | room
  code: null,
  view: null,
  offset: 0,                // サーバー時刻 - 手元の時刻
  queue: null,
  sel: [],
  jokerText: "",
  custom: [{ kind: "strength", text: "" }, { kind: "strength", text: "" }, { kind: "flaw", text: "" }],
  lastStatus: null,
  lastRound: 0,
  reconnectTries: 0,
  reconnectTimer: null,
  leaving: false,
  connState: "ok",          // ok | reconnecting
  composing: false,
  renderPending: false,
  pingTimer: null
};

function loadName() {
  try { return localStorage.getItem(NAME_KEY) || ""; } catch (e) { return ""; }
}
function saveName() {
  try { localStorage.setItem(NAME_KEY, S.name); } catch (e) { /* noop */ }
}
function getToken(code) {
  try { return localStorage.getItem(TOKEN_KEY(code)) || ""; } catch (e) { return ""; }
}
function setToken(code, token) {
  try { localStorage.setItem(TOKEN_KEY(code), token); } catch (e) { /* noop */ }
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

function openRuleModal() { SFX.select(); document.getElementById("rule-modal").classList.add("show"); }
function closeRuleModal() { SFX.deselect(); document.getElementById("rule-modal").classList.remove("show"); }

function toggleSound() {
  SFX.enabled = !SFX.enabled;
  if (SFX.enabled) SFX.select();
  render();
}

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

function send(obj) {
  if (!S.ws || S.ws.readyState !== 1) { showToast("接続が切れています。再接続中…"); return false; }
  S.ws.send(JSON.stringify(obj));
  return true;
}

function requireName() {
  const v = (document.getElementById("name-input") || {}).value;
  if (typeof v === "string") S.name = v.trim();
  if (!S.name) { SFX.buzzer(); showToast("名前を入れてください"); return false; }
  saveName();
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

async function retryOnline() {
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

// 無料枠は毎日 UTC 0時（日本時間 午前9時）に戻る
function resetHint() {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const min = Math.max(1, Math.round((next - now.getTime()) / 60000));
  return "あと約" + (min >= 60 ? Math.floor(min / 60) + "時間" : "") + (min % 60) + "分";
}

// ---------------------------------------------------------------------------
// みんなのサーバー（servers.json は運営者が承認したものだけ。稼働は各サーバーの /api/health で確かめる）
// ---------------------------------------------------------------------------
const Servers = { list: null, status: {}, loading: false, open: false };

async function loadServers() {
  if (Servers.loading || Servers.list) return;
  Servers.loading = true;
  try {
    const res = await fetch(OFFICIAL_URL + "servers.json", { cache: "no-store" });
    const data = await res.json();
    Servers.list = Array.isArray(data) ? data.filter(x => x && typeof x.url === "string" && /^https:\/\/[^/]+$/.test(x.url)) : [];
  } catch (e) {
    Servers.list = [];
  }
  Servers.loading = false;
  render();
  Servers.list.forEach(async x => {
    Servers.status[x.url] = "checking";
    try {
      const res = await fetch(x.url + "/api/health", { cache: "no-store", signal: AbortSignal.timeout(6000) });
      const d = await res.json();
      Servers.status[x.url] = d && d.ok && d.app === "n-cho-1-tan-online" ? "up" : "down";
    } catch (e) {
      Servers.status[x.url] = "down";
    }
    render();
  });
}

function toggleServers() {
  Servers.open = !Servers.open;
  SFX.select();
  if (Servers.open) loadServers();
  render();
}

function serversHtml() {
  if (!Servers.list) return '<p class="muted" style="margin:0;">読み込んでいます…</p>';
  const others = Servers.list.filter(x => new URL(x.url).host !== location.host);
  if (!others.length) {
    return '<p class="muted" style="margin:0;">まだ掲載されたサーバーはありません。自分で立てたら<a href="' + SELFHOST_URL + '#apply" style="color:inherit;text-decoration:underline">掲載を申し込めます</a>。</p>';
  }
  const label = { up: '<span class="srv-up">● 稼働中</span>', down: '<span class="srv-down">● 停止中</span>', checking: '<span class="muted">確認中…</span>' };
  return (
    '<ul class="srv-list">' +
      others.map(x => (
        '<li class="srv-item">' +
          '<div><strong>' + esc(x.name || new URL(x.url).host) + '</strong> ' + (label[Servers.status[x.url]] || "") +
            '<div class="muted" style="font-size:12px;">' + esc(new URL(x.url).host) + (x.note ? '｜' + esc(x.note) : '') + '</div></div>' +
          '<a class="btn subtle mini" href="' + esc(x.url) + '/" target="_blank" rel="noopener noreferrer nofollow">開く ↗</a>' +
        '</li>'
      )).join("") +
    '</ul>' +
    '<p class="muted" style="margin:6px 0 0; font-size:12px;">有志が運営する外部のサーバーです。内容・安全性・データの扱いは各運営者の責任で、このサイトは保証しません（<a href="' + TERMS_URL + '#servers" style="color:inherit;text-decoration:underline">免責事項</a>）。</p>'
  );
}

// ---------------------------------------------------------------------------
// 画面下のバナー（公式サーバーだけ）。× を押したら、そのプレー中は出さない：
// 押した時刻をブラウザに保存し、3時間は別のタブ・読み込み直し・再接続でも出さない。
// 保存できないブラウザでも、開いているページの中では出さない。
// ---------------------------------------------------------------------------
let bannerClosedInPage = false;
function bannerClosed() {
  if (bannerClosedInPage) return true;
  try {
    const at = Number(localStorage.getItem(BANNER_KEY) || 0);
    return at > 0 && Date.now() - at < BANNER_HIDE_MS;
  } catch (e) { return false; }
}
function closeBanner() {
  bannerClosedInPage = true;
  try { localStorage.setItem(BANNER_KEY, String(Date.now())); } catch (e) { /* noop */ }
  renderBanner();
}
function renderBanner() {
  let el = document.getElementById("pr-banner");
  const show = IS_OFFICIAL && !bannerClosed();
  document.body.classList.toggle("has-banner", show);
  if (!show) { if (el) el.remove(); document.body.style.removeProperty("--banner-h"); return; }
  if (el) return;
  el = document.createElement("aside");
  el.id = "pr-banner";
  el.className = "pr-banner";
  el.setAttribute("aria-label", "お知らせ（PR）");
  el.innerHTML =
    '<a class="pr-link" href="https://www.youtube.com/channel/UCxLYtjFKjr1uy1T6suXTkOA" target="_blank" rel="noopener noreferrer">' +
      '<span class="pr-tag">PR</span>' +
      '<span class="pr-badge">LLM実験ノート</span>' +
      '<span class="pr-text"><strong>こんなゲーム、AI で作りたい人へ</strong><small>YouTube「LLM実験ノート」で AI を試そう</small></span>' +
      '<span class="pr-cta">見る ▶</span>' +
    '</a>' +
    '<button type="button" class="pr-close" aria-label="このお知らせを閉じる" onclick="closeBanner()">×</button>';
  document.body.appendChild(el);
  // 端末ごとに文字の幅が違うので、実際の高さを測って下の決定ボタンなどをその上に置く
  const fit = () => { if (el.isConnected) document.body.style.setProperty("--banner-h", el.offsetHeight + "px"); };
  fit();
  if (window.ResizeObserver) new ResizeObserver(fit).observe(el);
  else window.addEventListener("resize", fit);
}

function startMatch() {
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

async function createRoom() {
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

function joinRoom() {
  if (!requireName()) return;
  const raw = ((document.getElementById("code-input") || {}).value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.length !== 5) { SFX.buzzer(); showToast("部屋コードは5文字です"); return; }
  SFX.submit();
  connectRoom(raw);
}

function connectRoom(code) {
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

function backToTitle() {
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

function leaveRoom() {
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

// ---------------------------------------------------------------------------
// 操作
// ---------------------------------------------------------------------------
function me() { return S.view && S.view.players.find(p => p.id === S.view.youId); }
function isHost() { return S.view && S.view.hostId === S.view.youId; }

function setSetting(key, value) { SFX.select(); send({ type: "settings", [key]: value }); }
function loadDeck() {
  const raw = ((document.getElementById("deck-input") || {}).value || "").trim();
  if (!raw) { SFX.buzzer(); showToast("共有デッキの URL かコードを貼り付けてください"); return; }
  SFX.submit();
  if (send({ type: "deck", code: raw })) { S.deckInput = ""; }
}
function resetDeck() { SFX.deselect(); send({ type: "deck", code: "" }); }
function addCpu() { SFX.select(); send({ type: "addCpu" }); }
function kick(pid) { SFX.deselect(); send({ type: "kick", pid }); }
function startGame() { SFX.submit(); send({ type: "start" }); }

function inviteUrl() { return location.origin + location.pathname + "?r=" + S.code; }
function copyInvite() {
  const url = inviteUrl();
  if (navigator.share) {
    navigator.share({ title: "N長1短 online", text: "N長1短 で対戦しよう！ 部屋コード " + S.code, url }).catch(() => {});
    return;
  }
  copyText(url, "招待 URL をコピーしました");
}
function copyText(text, msg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(msg)).catch(() => showToast(text));
  } else showToast(text);
}

function setCustomKind(i, kind) { S.custom[i].kind = kind; SFX.select(); render(); }
function submitCustom(skip) {
  const cards = skip ? [] : S.custom.filter(c => c.text.trim()).map(c => ({ kind: c.kind, text: c.text.trim() }));
  SFX.submit();
  send({ type: "custom", cards });
}

function toggleCard(i) {
  const v = S.view;
  const p = me();
  if (!v || v.status !== "select" || !p || p.submitted) return;
  const c = v.you.hand[i];
  if (!c) return;
  if (c.contra) { SFX.buzzer(); showToast("短所と矛盾するため選べません"); return; }
  const pos = S.sel.indexOf(i);
  if (pos >= 0) { S.sel.splice(pos, 1); SFX.deselect(); }
  else {
    S.sel.push(i);
    if (c.j) { SFX.joker(); FX.sparkleJoker(); } else SFX.select();
  }
  render();
}

const JOKER_IDEAS = [
  "短所すら愛嬌に見える圧倒的な人柄", "どんな失敗も笑いに変える天性の明るさ",
  "困った時に必ず一番に駆けつけて助けてくれる", "一緒にいるだけで不思議と毎日が楽しくなる",
  "初対面で誰からも好かれる無敵のオーラ", "圧倒的な実績で周囲の誰も文句を言えない"
];
function summonJoker() {
  S.jokerText = JOKER_IDEAS[Math.floor(Math.random() * JOKER_IDEAS.length)];
  SFX.joker();
  render();
}

function submitSelection() {
  const v = S.view;
  const usable = v.you.hand.filter(c => !c.contra).length;
  if (usable > 0 && S.sel.length === 0) { SFX.buzzer(); showToast("長所カードを1枚以上選んでください"); return; }
  if (S.sel.some(i => v.you.hand[i] && v.you.hand[i].j) && !S.jokerText.trim()) { SFX.buzzer(); showToast("JOKER の長所を入力してください"); return; }
  SFX.submit();
  send({ type: "select", indices: S.sel.slice(), jokerText: S.jokerText });
}

function vote(pid) { SFX.vote(); send({ type: "vote", target: pid }); }
function ready() { SFX.select(); send({ type: "ready" }); }

// ---------------------------------------------------------------------------
// 表示
// ---------------------------------------------------------------------------
function secondsLeft(deadline) {
  if (!deadline) return null;
  return Math.max(0, Math.ceil((deadline - (Date.now() + S.offset)) / 1000));
}
function timerHtml(deadline, label) {
  if (!deadline) return "";
  return '<span class="pill timer-pill" data-deadline="' + deadline + '">' + esc(label || "残り") + ' <strong class="timer-num">' + secondsLeft(deadline) + '</strong>秒</span>';
}
setInterval(() => {
  document.querySelectorAll("[data-deadline]").forEach(el => {
    const n = secondsLeft(Number(el.getAttribute("data-deadline")));
    const num = el.querySelector(".timer-num");
    if (num) num.textContent = n;
    el.classList.toggle("timer-urgent", n !== null && n <= 10);
  });
  const q = document.getElementById("queue-countdown");
  if (q && S.queue) q.textContent = Math.max(0, Math.ceil((S.queue.startAt - (Date.now() + S.offset)) / 1000));
}, 250);

function renderTopbar() {
  const bar = document.getElementById("topbar");
  const v = S.view;
  const inGame = S.screen === "room" && v && v.status !== "lobby";
  bar.innerHTML =
    '<div class="topbar-inner">' +
      '<div class="topbar-left">' +
        (S.screen !== "title" ? '<button type="button" class="btn subtle" onclick="leaveRoom()">← 退出</button>' : '') +
        '<span class="brand-mini">◆ N長1短 online</span>' +
        (inGame && v.round ? '<span class="pill">Round ' + v.round + ' / ' + v.maxRounds + '</span>' : '') +
        (S.connState === "reconnecting" ? '<span class="pill conn-bad">再接続中…</span>' : '') +
      '</div>' +
      '<div class="topbar-right">' +
        '<button type="button" class="btn subtle" onclick="openRuleModal()">📖 ルール</button>' +
        '<button type="button" class="sound-btn ' + (SFX.enabled ? '' : 'off') + '" onclick="toggleSound()">' + (SFX.enabled ? '🔊 音 ON' : '🔇 音 OFF') + '</button>' +
      '</div>' +
    '</div>';
}

function renderStickyBar() {
  const bar = document.getElementById("sticky-bar");
  const v = S.view;
  const p = me();
  if (S.screen === "room" && v && v.status === "select" && p && !p.submitted) {
    bar.style.display = "block";
    bar.innerHTML =
      '<div class="sticky-bar-inner">' +
        '<span class="pill">選択中：' + S.sel.length + '枚</span>' +
        '<button type="button" class="btn primary" style="flex:1; max-width:340px;" onclick="submitSelection()">この' + S.sel.length + '枚で決定する</button>' +
      '</div>';
  } else {
    bar.style.display = "none";
    bar.innerHTML = "";
  }
}

// 入力中に書き換えるとフォーカスと変換が消えるので、入力欄の状態を残して描き直す
function render() {
  if (S.composing) { S.renderPending = true; return; }
  const active = document.activeElement;
  const focusId = active && active.id && (active.tagName === "INPUT" || active.tagName === "TEXTAREA") ? active.id : null;
  const selStart = focusId ? active.selectionStart : null;
  const selEnd = focusId ? active.selectionEnd : null;

  renderTopbar();
  renderStickyBar();
  const app = document.getElementById("app");
  if (S.screen === "title") app.innerHTML = viewTitle();
  else if (S.screen === "queue") app.innerHTML = viewQueue();
  else if (S.screen === "down") app.innerHTML = viewDown();
  else app.innerHTML = viewRoom();
  document.querySelectorAll(".app-version").forEach(el => { el.textContent = APP_VERSION; });
  renderBanner();
  animateBars();

  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) { el.focus(); try { el.setSelectionRange(selStart, selEnd); } catch (e) { /* noop */ } }
  }
}
document.addEventListener("compositionstart", () => { S.composing = true; });
document.addEventListener("compositionend", () => {
  S.composing = false;
  if (S.renderPending) { S.renderPending = false; setTimeout(render, 0); }
});

function animateBars() {
  requestAnimationFrame(() => {
    document.querySelectorAll(".bar-fill[data-pct]").forEach(el => { el.style.width = el.getAttribute("data-pct") + "%"; });
  });
}

function creditLine() {
  return '<p class="hero-sub" style="font-size:12px;opacity:.85;margin-top:6px"><span class="app-version"></span>｜非公式ファンメイド版｜原案：たむらかえさん（<a href="https://www.youtube.com/watch?v=XOJwDgUwL_M" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline">どんじゃす #16</a>）</p>';
}

function viewTitle() {
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ ONLINE TABLETOP CARD GAME ◆</div>' +
      '<h1 class="hero-title">N長1短 online</h1>' +
      '<p class="hero-sub">それぞれのスマホ・PCから同時に参加。<br>強烈な「短所」を、手札の「長所」で「これなら許せる」に変えた人の勝ち。</p>' +
      creditLine() +
      '<div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">' +
        '<button type="button" class="btn subtle" onclick="openRuleModal()">📖 ルール説明</button>' +
        '<a class="btn subtle" href="' + OFFLINE_URL + '">📱 1台で遊ぶ版はこちら</a>' +
        '<a class="btn subtle" href="' + SELFHOST_URL + '">🛠 自分でホストする</a>' +
      '</div>' +
    '</div>' +
    (IS_OFFICIAL ? '' :
      '<div class="panel community-note">これは有志が立てたサーバーです。運営は公式とは別で、このサーバーの運営者が責任を持ちます。公式サーバーは <a href="' + OFFICIAL_URL + '">' + OFFICIAL_HOST + '</a> です。</div>') +

    '<div class="panel">' +
      '<div class="setting-group">' +
        '<label class="setting-label" for="name-input">あなたの名前（12文字まで・ほかの人に表示されます）</label>' +
        '<input id="name-input" type="text" maxlength="12" autocomplete="nickname" value="' + esc(S.name) + '" oninput="S.name=this.value" placeholder="例：たろう" />' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">🎲 ランダムマッチ</div>' +
      '<p class="muted" style="margin:0 0 10px;">いま待っている人と自動で組みます。20秒で誰も来なければ CPU を入れて始まります。</p>' +
      '<button type="button" class="btn primary block" onclick="startMatch()">ランダムマッチを始める</button>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">🏠 部屋を立てて友だちと遊ぶ（2〜4人）</div>' +
      '<p class="muted" style="margin:0 0 10px;">部屋コードか招待 URL を送って入ってもらいます。足りない席は CPU で埋められます。</p>' +
      '<button type="button" class="btn primary block" onclick="createRoom()">部屋を作る</button>' +
      '<div class="join-row">' +
        '<input id="code-input" type="text" maxlength="5" autocomplete="off" autocapitalize="characters" value="' + esc(S.joinCode) + '" oninput="S.joinCode=this.value" placeholder="部屋コード（5文字）" />' +
        '<button type="button" class="btn" onclick="joinRoom()">部屋に入る</button>' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<button type="button" class="srv-toggle" onclick="toggleServers()" aria-expanded="' + Servers.open + '">🌐 みんなのサーバー（有志が立てたサーバー） ' + (Servers.open ? '▲' : '▼') + '</button>' +
      (Servers.open ? '<div style="margin-top:10px;">' + serversHtml() + '</div>' : '') +
    '</div>' +
    footerHtml()
  );
}

function footerHtml() {
  return (
    '<footer class="site-footer">' +
      '<a href="' + TERMS_URL + '">免責事項・データの扱い</a>｜<a href="' + TERMS_URL + '#contact">お問い合わせ</a>｜<a href="' + SELFHOST_URL + '">自分でホストする</a>' +
      '<div>非公式ファンメイド版｜原案：たむらかえさん（どんじゃす #16）｜<span class="app-version"></span></div>' +
    '</footer>'
  );
}

function viewDown() {
  const limited = S.down && S.down.limited;
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ ONLINE UNAVAILABLE ◆</div>' +
      '<h2 class="hero-title" style="font-size:24px; line-height:1.35;">オンライン対戦が<br>いま使えません</h2>' +
      (limited
        ? '<p class="hero-sub">今日遊べる回数の上限（無料のサーバー枠）に達しました。<br>上限は毎日 <strong>午前9時（日本時間）</strong>に戻ります（' + resetHint() + '）。</p>'
        : '<p class="hero-sub">サーバーにつながりません。無料のサーバー枠の上限か、一時的な障害の可能性があります。<br>少し時間をおいてお試しください。</p>') +
      '<button type="button" class="btn subtle" onclick="retryOnline()">🔄 もう一度つないでみる</button>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">📱 いますぐ遊ぶなら：1台で遊ぶ版</div>' +
      '<p class="muted" style="margin:0 0 10px;">サーバーを使わないので、上限に関係なく遊べます。</p>' +
      '<ul class="down-list">' +
        '<li><strong>ソロモード</strong>：1人でお題に答えて、結果を画像で SNS にシェア</li>' +
        '<li><strong>対戦モード</strong>：1台のスマホを回して 2〜4人で対戦（CPU も入れられます）</li>' +
      '</ul>' +
      '<a class="btn primary block" href="' + OFFLINE_URL + '">1台で遊ぶ版を開く</a>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">🛠 オンラインで遊びたいなら：自分でサーバーを立てる</div>' +
      '<p class="muted" style="margin:0 0 10px;">家の PC で立てれば同じ Wi-Fi の人と、自分の Cloudflare（無料）に置けばどこからでも、上限を気にせず遊べます。</p>' +
      '<a class="btn block" href="' + SELFHOST_URL + '">自分でホストする方法を見る</a>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="setting-label">🌐 みんなのサーバー（有志が立てたサーバー）</div>' +
      serversHtml() +
    '</div>' +
    '<div style="text-align:center;"><button type="button" class="btn subtle" onclick="backToTitle()">タイトルへ戻る</button></div>'
  );
}

function viewQueue() {
  const q = S.queue || { waiting: 1, startAt: Date.now() };
  const sec = Math.max(0, Math.ceil((q.startAt - (Date.now() + S.offset)) / 1000));
  return (
    '<div class="hero">' +
      '<div class="hero-emblem">◆ MATCHING ◆</div>' +
      '<h2 class="hero-title" style="font-size:30px;">対戦相手を探しています</h2>' +
      '<div class="queue-dots"><span></span><span></span><span></span></div>' +
      '<p class="hero-sub">待っている人：<strong>' + q.waiting + '人</strong>（4人そろうとすぐ始まります）<br>' +
        'あと <strong id="queue-countdown">' + sec + '</strong> 秒で始まります（' + (q.waiting >= 2 ? '集まった人数＋CPU' : 'CPU を加えて') + '）</p>' +
      '<button type="button" class="btn" onclick="backToTitle()">やめる</button>' +
    '</div>'
  );
}

function viewRoom() {
  const v = S.view;
  if (!v) {
    return '<div class="hero"><div class="hero-emblem">◆ CONNECTING ◆</div><h2 class="hero-title" style="font-size:28px;">部屋に接続しています…</h2>' +
      '<button type="button" class="btn" onclick="backToTitle()">タイトルへ</button></div>';
  }
  switch (v.status) {
    case "lobby": return viewLobby(v);
    case "custom": return viewCustom(v);
    case "select": return viewSelect(v);
    case "vote": return viewVote(v);
    case "tally": return viewTally(v);
    case "final": return viewFinal(v);
  }
  return "";
}

function playerBadges(p, v) {
  return (
    (p.id === v.hostId ? '<span class="pill gold-mini">ホスト</span>' : '') +
    (p.isAI ? '<span class="pill">CPU</span>' : '') +
    (p.id === v.youId ? '<span class="pill">あなた</span>' : '') +
    (!p.isAI && !p.connected ? '<span class="pill conn-bad">切断中</span>' : '')
  );
}

function viewLobby(v) {
  const host = isHost();
  const s = v.settings;
  return (
    '<div class="hero" style="padding-bottom:6px;">' +
      '<div class="hero-emblem">◆ ROOM ◆</div>' +
      '<div class="room-code" aria-label="部屋コード">' + esc(v.code) + '</div>' +
      '<p class="hero-sub" style="margin-bottom:10px;">このコードか招待 URL を友だちに送ってください</p>' +
      '<div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap;">' +
        '<button type="button" class="btn primary" onclick="copyInvite()">🔗 招待 URL を送る</button>' +
        '<button type="button" class="btn subtle" onclick="copyText(S.code, \'部屋コードをコピーしました\')">コードをコピー</button>' +
      '</div>' +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-label">参加者（' + v.players.length + ' / 4）</div>' +
      '<div class="lobby-list">' +
        v.players.map(p => (
          '<div class="lobby-row">' +
            '<span class="conn-dot ' + (p.connected ? 'on' : '') + '"></span>' +
            '<strong>' + esc(p.name) + '</strong>' + playerBadges(p, v) +
            (host && p.id !== v.youId ? '<button type="button" class="btn subtle mini" onclick="kick(\'' + esc(p.id) + '\')">外す</button>' : '') +
          '</div>'
        )).join("") +
      '</div>' +
      (host && v.players.length < 4 ? '<button type="button" class="btn subtle block" style="margin-top:10px;" onclick="addCpu()">＋ CPU を入れる</button>' : '') +
    '</div>' +

    '<div class="panel">' +
      '<div class="setting-group">' +
        '<span class="setting-label">ルール' + (host ? '' : '（ホストが決めます）') + '</span>' +
        '<div class="seg-grid">' +
          segBtn(host, s.rule === "normal", "setSetting('rule','normal')", "N長1短（通常）") +
          segBtn(host, s.rule === "blackjack", "setSetting('rule','blackjack')", "N長2短（ブラックジャック）") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">ジョーカー（自由記述の長所を全員の手札に1枚）</span>' +
        '<div class="seg-grid">' +
          segBtn(host, !s.joker, "setSetting('joker',false)", "OFF") +
          segBtn(host, s.joker, "setSetting('joker',true)", "ON") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">長所を選ぶ時間</span>' +
        '<div class="seg-row">' +
          [60, 90, 120].map(n => segBtn(host, s.selectSec === n, "setSetting('selectSec'," + n + ")", n + "秒")).join("") +
        '</div>' +
      '</div>' +
      '<div class="setting-group">' +
        '<span class="setting-label">デッキ</span>' +
        '<div class="deck-now">' + (v.deck.shared ? '🃏 共有デッキ' : '標準デッキ') + '（短所' + v.deck.flaws + '・長所' + v.deck.strengths + '）' +
          (host && v.deck.shared ? '<button type="button" class="btn subtle mini" onclick="resetDeck()">標準に戻す</button>' : '') +
        '</div>' +
        (host
          ? '<div class="join-row deck-row">' +
              '<input id="deck-input" type="text" autocomplete="off" value="' + esc(S.deckInput || "") + '" oninput="S.deckInput=this.value" placeholder="共有デッキの URL を貼り付け" />' +
              '<button type="button" class="btn" onclick="loadDeck()">読み込む</button>' +
            '</div>' +
            '<p class="muted" style="margin:6px 0 0; font-size:12px;">デッキは<a href="' + OFFLINE_URL + '" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">1台版</a>の「デッキ編集」→「このデッキを共有」で作れます。</p>'
          : '') +
        (v.deck.shortage ? '<p class="deck-warn">' + esc(v.deck.shortage) + '</p>' : '') +
      '</div>' +
      (host
        ? '<button type="button" class="btn primary block" onclick="startGame()">対戦をはじめる（3回戦）</button>' +
          (v.players.length < 2 ? '<p class="muted" style="margin:8px 0 0;">2人以上で始められます。CPU を入れても始められます。</p>' : '')
        : '<p class="muted" style="margin:0; text-align:center;">ホストが始めるのを待っています…</p>') +
    '</div>'
  );
}

function segBtn(enabled, active, onclick, label) {
  return '<button type="button" class="seg-btn ' + (active ? 'active' : '') + '"' + (enabled ? ' onclick="' + onclick + '"' : ' disabled') + '>' + esc(label) + '</button>';
}

function viewCustom(v) {
  const p = me();
  const done = p && p.customDone;
  const waiting = v.players.filter(q => !q.isAI && !q.customDone && q.connected).map(q => q.name);
  return (
    '<div class="hero" style="padding-bottom:4px;">' +
      '<div class="hero-emblem">◆ CUSTOM CARDS ◆</div>' +
      '<h2 class="hero-title" style="font-size:28px;">自作カードを入れよう</h2>' +
      '<p class="hero-sub">3枚まで。<strong>長所</strong>は誰かの手札に、<strong>短所</strong>はこの対戦のお題に必ず出ます。</p>' +
      timerHtml(v.deadline, "締め切りまで") +
    '</div>' +
    (done
      ? '<div class="panel" style="text-align:center;">' +
          '<div style="font-weight:900; color:var(--gold-light); margin-bottom:6px;">✅ 提出しました</div>' +
          (p.custom && p.custom.length
            ? '<div class="chip-list" style="justify-content:center;">' + p.custom.map(c => '<span class="chip">' + (c.kind === "flaw" ? "短所：" : "長所：") + esc(c.t) + '</span>').join("") + '</div>'
            : '<div class="muted">自作カードなしで参加します</div>') +
          (waiting.length ? '<p class="muted" style="margin:10px 0 0;">待っている人：' + waiting.map(esc).join("、") + '</p>' : '') +
        '</div>'
      : '<div class="panel">' +
          S.custom.map((c, i) => (
            '<div class="custom-row">' +
              '<div class="seg-grid custom-kind">' +
                '<button type="button" class="seg-btn ' + (c.kind === "strength" ? "active" : "") + '" onclick="setCustomKind(' + i + ',\'strength\')">長所</button>' +
                '<button type="button" class="seg-btn ' + (c.kind === "flaw" ? "active" : "") + '" onclick="setCustomKind(' + i + ',\'flaw\')">短所</button>' +
              '</div>' +
              '<input id="custom-' + i + '" type="text" maxlength="30" value="' + esc(c.text) + '" oninput="S.custom[' + i + '].text=this.value" placeholder="' + (c.kind === "flaw" ? "例：靴下を裏返しで脱ぐ" : "例：毎朝パンを焼いてくれる") + '" />' +
            '</div>'
          )).join("") +
          '<div class="btn-grid" style="margin-top:10px;">' +
            '<button type="button" class="btn primary" onclick="submitCustom(false)">これで決定</button>' +
            '<button type="button" class="btn" onclick="submitCustom(true)">入れずに進む</button>' +
          '</div>' +
          '<p class="muted" style="margin:8px 0 0; font-size:12px;">ほかの参加者に表示されます。人を傷つける言葉や個人情報は書かないでください。</p>' +
        '</div>')
  );
}

function positionBanner(pos) {
  if (!pos) return "";
  return (
    '<section class="position-banner ' + esc(pos.cls) + '" aria-label="ポジション">' +
      '<div class="position-icon">' + esc(pos.icon) + '</div>' +
      '<div class="position-body">' +
        '<div class="position-kicker">POSITION / 許容ライン</div>' +
        '<div class="position-name">' + esc(pos.name) + '</div>' +
        '<div class="position-sub">' + esc(pos.desc) + '</div>' +
      '</div>' +
    '</section>'
  );
}

function byTag(by) { return by ? '<span class="by-tag">✍️ ' + esc(by) + ' 作</span>' : ''; }

function flawsHtml(v) {
  const bj = v.settings.rule === "blackjack";
  return (
    '<div class="flaw-grid">' +
      '<div class="flaw-card">' +
        '<div class="flaw-kicker">短所 ' + (bj ? '①' : '') + '</div>' +
        '<div class="flaw-text">' + esc(v.flaws.visible) + '</div>' + byTag(v.flaws.visibleBy) +
      '</div>' +
      (bj ? (
        '<div class="flip-wrap">' +
          '<div class="flip-inner ' + (v.flaws.hidden ? 'flipped' : '') + '">' +
            '<div class="flip-face flip-front">' +
              '<div style="font-size:11px; font-weight:900; letter-spacing:0.12em;">◆ 短所 ②（裏向き） ◆</div>' +
              '<div style="font-size:12px; margin-top:4px; opacity:0.85;">全員の提出後にオープン</div>' +
            '</div>' +
            '<div class="flip-face flip-back">' +
              '<div class="flaw-kicker">短所 ②（オープン）</div>' +
              '<div class="flaw-text">' + esc(v.flaws.hidden || "") + '</div>' + byTag(v.flaws.hiddenBy) +
            '</div>' +
          '</div>' +
        '</div>'
      ) : '') +
    '</div>'
  );
}

function scoreStrip(v, flagFn) {
  return (
    '<div class="score-strip">' +
      v.players.map(p => (
        '<div class="score-chip ' + (p.id === v.youId ? 'active' : '') + '">' +
          '<span><strong>' + esc(p.name) + '</strong> ' + (flagFn ? flagFn(p) : '') + (!p.isAI && !p.connected ? ' <span class="muted">（切断中）</span>' : '') + '</span>' +
          '<strong style="color:var(--gold-light);">' + p.score + 'pt</strong>' +
        '</div>'
      )).join("") +
    '</div>'
  );
}

function viewSelect(v) {
  const p = me();
  const rem = v.maxRounds - v.round + 1;
  const flag = q => q.submitted ? '<span class="ok-mark">✓</span>' : '<span class="muted">考え中</span>';
  if (p && p.submitted) {
    return (
      positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
      '<div class="panel" style="text-align:center;">' +
        '<div style="font-weight:900; color:var(--gold-light); margin-bottom:8px;">✅ 提出しました</div>' +
        '<div class="chip-list" style="justify-content:center;">' + (p.selected || []).map(chipHtml).join("") + '</div>' +
        '<p class="muted" style="margin:10px 0 6px;">ほかの人の提出を待っています</p>' + timerHtml(v.deadline) +
      '</div>'
    );
  }
  const hasJoker = S.sel.some(i => v.you.hand[i] && v.you.hand[i].j);
  return (
    positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
    '<div class="panel" style="padding:12px 15px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
      '<div><strong>あなたの手札</strong> <span class="muted">（残り' + rem + '回戦で配分）</span></div>' +
      timerHtml(v.deadline) +
    '</div>' +
    '<div class="hand-grid">' +
      v.you.hand.map((c, i) => {
        const order = S.sel.indexOf(i);
        const sel = order >= 0;
        return (
          '<button type="button" class="card-btn ' + (c.j ? 'joker ' : '') + (sel ? 'selected ' : '') + (c.contra ? 'blocked' : '') + '" onclick="toggleCard(' + i + ')">' +
            '<div class="card-top"><span>' + (c.j ? '👑 JOKER' : '長所') + '</span>' + (sel ? '<span class="order-badge">' + (order + 1) + '</span>' : '') + '</div>' +
            '<div class="card-text">' + (c.j ? '自由入力の切り札' : esc(c.t)) + '</div>' +
            byTag(c.by) +
            (c.contra ? '<span class="contra-stamp">矛盾NG</span>' : '') +
          '</button>'
        );
      }).join("") +
    '</div>' +
    (hasJoker ? (
      '<div class="panel" style="border-color:var(--gold); background:rgba(36,21,56,0.86);">' +
        '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">' +
          '<label class="setting-label" for="joker-input" style="margin:0;">👑 JOKER：オリジナル長所を入力</label>' +
          '<button type="button" class="btn subtle" onclick="summonJoker()">🎲 切り札アイデアを召喚</button>' +
        '</div>' +
        '<input id="joker-input" type="text" maxlength="30" value="' + esc(S.jokerText) + '" oninput="S.jokerText=this.value" placeholder="例：短所すら愛嬌に見える圧倒的な人柄" />' +
      '</div>'
    ) : '')
  );
}

function chipHtml(c) {
  return '<span class="chip ' + (c.j ? 'joker' : '') + '">' + (c.j ? '👑 ' : '') + esc(c.t) + (c.by ? ' <small class="by-inline">✍️' + esc(c.by) + '</small>' : '') + '</span>';
}

function presCard(p, v, extra) {
  const hasContra = (p.selected || []).some(c => c.contra);
  return (
    '<div>' +
      '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:9px; gap:6px;">' +
        '<strong style="font-size:15px;">' + esc(p.name) + (p.id === v.youId ? ' <span class="muted">（自分）</span>' : '') + '</strong>' +
        '<span class="pill ivory">' + (p.selected || []).length + '枚</span>' +
      '</div>' +
      '<div class="chip-list">' + ((p.selected || []).length ? p.selected.map(chipHtml).join("") : '<span class="muted-dark">カードなし</span>') + '</div>' +
      (p.timedOut ? '<span class="muted-dark" style="display:block; margin-top:6px;">⏱ 時間切れ（CPU が代わりに選びました）</span>' : '') +
      (hasContra ? '<span class="contra-stamp">⚠️ 矛盾発生！</span>' : '') +
      (extra || '') +
    '</div>'
  );
}

function viewVote(v) {
  const p = me();
  const voted = p && p.voted;
  const flag = q => q.voted ? '<span class="ok-mark">投票済</span>' : '<span class="muted">投票中</span>';
  return (
    positionBanner(v.position) + scoreStrip(v, flag) + flawsHtml(v) +
    '<div class="panel" style="padding:13px 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
      '<span>' + (voted ? '✅ 投票しました。ほかの人を待っています' : '一番「これなら許せる」と思う回答に1票（自分にも入れられます）') + '</span>' +
      timerHtml(v.deadline) +
    '</div>' +
    '<div class="pres-grid">' +
      v.players.map(q => (
        '<div class="pres-card ' + (!voted ? 'votable' : '') + (v.you.vote === q.id ? ' my-vote' : '') + '"' + (!voted ? ' onclick="vote(\'' + esc(q.id) + '\')"' : '') + '>' +
          presCard(q, v, !voted
            ? '<button type="button" class="btn primary block" style="margin-top:8px;">' + esc(q.name) + ' に投票する</button>'
            : (v.you.vote === q.id ? '<div class="pill gold-mini" style="margin-top:8px;">あなたの1票</div>' : '')) +
        '</div>'
      )).join("") +
    '</div>'
  );
}

function viewTally(v) {
  const t = v.voting;
  const total = t.votes.filter(x => x.to).length || 1;
  const name = id => { const p = v.players.find(q => q.id === id); return p ? p.name : "?"; };
  const p = me();
  return (
    positionBanner(v.position) + flawsHtml(v) +
    '<div class="brass-banner">' + esc(t.summary) + '</div>' +
    '<div class="panel">' +
      '<h2 style="margin:0 0 14px; font-size:18px; color:var(--gold-light);">◆ 開票結果（全' + t.votes.filter(x => x.to).length + '票）</h2>' +
      v.players.map(q => {
        const c = t.counts[q.id] || 0;
        const win = t.winnerId === q.id;
        return (
          '<div style="margin-bottom:13px; padding:' + (win ? '10px 12px' : '0') + '; border-radius:10px; ' + (win ? 'background:rgba(212,175,55,0.16); border:1.5px solid var(--gold);' : '') + '">' +
            '<div style="display:flex; justify-content:space-between; font-size:14px;">' +
              '<span>' + (win ? '👑 ' : '') + '<strong>' + esc(q.name) + '</strong> <span class="muted">（' + (q.selected || []).length + '枚）</span></span>' +
              '<strong style="color:var(--gold-light);">' + c + '票</strong>' +
            '</div>' +
            '<div class="bar-track"><div class="bar-fill" data-pct="' + Math.round(c / total * 100) + '"></div></div>' +
            '<div class="chip-list" style="margin-top:6px;">' + (q.selected || []).map(chipHtml).join("") + '</div>' +
          '</div>'
        );
      }).join("") +
      '<div style="margin-top:16px; padding-top:12px; border-top:1px solid rgba(212,175,55,0.3);">' +
        '<div class="setting-label" style="margin-bottom:8px;">投票内訳</div>' +
        '<div class="vote-list">' +
          t.votes.map(x => '<div class="vote-item">' + esc(name(x.from)) + ' → ' + (x.to ? '<strong style="color:var(--gold-light);">' + esc(name(x.to)) + '</strong>' : '<span class="muted">棄権（時間切れ）</span>') + '</div>').join("") +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="panel" style="text-align:center;">' +
      (p && p.ready
        ? '<p class="muted" style="margin:0 0 6px;">ほかの人を待っています</p>'
        : '<button type="button" class="btn primary block" onclick="ready()">' + (v.round < v.maxRounds ? '第' + (v.round + 1) + '回戦へ進む' : '最終結果を見る') + '</button>') +
      '<div style="margin-top:8px;">' + timerHtml(v.deadline, "自動で進むまで") + '</div>' +
    '</div>'
  );
}

function shareText(v) {
  const r = v.ranking || [];
  const max = r.length ? r[0].score : 0;
  const winners = r.filter(x => x.score === max).map(x => x.name).join("・");
  return "【N長1短 online 3回戦の結果】\nポジション：" + (v.position ? v.position.name : "") + "\n優勝：" + winners + "\n" +
    r.map(x => x.name + "：" + x.score + "pt").join(" / ") + "\n#N長1短ゲーム\n" + location.origin + location.pathname;
}

function viewFinal(v) {
  const r = v.ranking || [];
  const max = r.length ? r[0].score : 0;
  const winners = r.filter(x => x.score === max).map(x => x.name).join("・");
  const host = isHost();
  const text = shareText(v);
  return (
    positionBanner(v.position) +
    '<div class="brass-banner" style="font-size:21px; padding:18px;">👑 総合優勝：' + esc(winners) + ' 👑</div>' +
    '<div class="panel">' +
      '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(135px, 1fr)); gap:9px;">' +
        r.map((x, i) => (
          '<div class="pres-card ' + (x.score === max ? 'winner-glow' : '') + '" style="text-align:center; padding:12px; gap:4px;">' +
            '<div class="muted-dark" style="font-weight:800;">' + (x.score === max ? '👑 ' : '') + (i + 1) + '位</div>' +
            '<div style="font-weight:900; font-size:15px;">' + esc(x.name) + (x.id === v.youId ? '（あなた）' : '') + '</div>' +
            '<div style="font-size:22px; font-weight:900; color:var(--emerald);">' + x.score + 'pt</div>' +
          '</div>'
        )).join("") +
      '</div>' +
    '</div>' +
    '<div class="panel">' +
      '<h3 style="margin:0 0 4px; font-size:17px; color:var(--gold-light);">◆ 余った手札で誕生した謎の人物像</h3>' +
      '<div class="pres-grid" style="margin-bottom:0;">' +
        v.players.map(p => (
          '<div class="pres-card" style="padding:13px;">' +
            '<div style="font-weight:900; margin-bottom:7px;">' + esc(p.name) + ' の余り手札（' + (p.leftover || []).length + '枚）</div>' +
            ((p.leftover || []).length === 0
              ? '<div class="muted-dark">すべて使い切りました！</div>'
              : '<div class="chip-list">' + p.leftover.map(c => '<span class="chip ' + (c.j ? 'joker' : '') + '">' + (c.j ? '👑 未使用JOKER' : esc(c.t)) + '</span>').join("") + '</div>') +
          '</div>'
        )).join("") +
      '</div>' +
    '</div>' +
    '<div class="panel">' +
      '<div class="btn-grid">' +
        '<a class="btn primary" target="_blank" rel="noopener noreferrer" href="https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '">𝕏 に結果を投稿</a>' +
        (v.mode === "room"
          ? (host ? '<button type="button" class="btn navy" onclick="startGame()">もう一度（同じ部屋で）</button>' : '<span class="muted" style="align-self:center;">もう一度遊ぶかはホストが決めます</span>')
          : '<button type="button" class="btn navy" onclick="startMatch()">もう一度ランダムマッチ</button>') +
        '<button type="button" class="btn" onclick="backToTitle()">タイトルに戻る</button>' +
      '</div>' +
    '</div>'
  );
}

// ---------------------------------------------------------------------------
// 起動
// ---------------------------------------------------------------------------
(function init() {
  const params = new URLSearchParams(location.search);
  const code = (params.get("r") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length === 5) {
    S.joinCode = code;
    if (getToken(code) && S.name) { connectRoom(code); return; }  // 一度入った部屋へは自動で戻る
  }
  render();
  if (code.length === 5) {
    const el = document.getElementById(S.name ? "code-input" : "name-input");
    if (el) el.focus();
    showToast(S.name ? "「部屋に入る」を押してください" : "名前を入れて「部屋に入る」を押してください");
  }
})();
