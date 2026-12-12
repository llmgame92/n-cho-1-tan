// 結合試験の道具：手元に wrangler dev（core/wrangler.test.jsonc）を立て、本物の WebSocket でつなぐ。
//   ・ポートは 8791（環境変数 IT_PORT で変えられる。ほかの試験と同時に動かすとき）、保存先（--persist-to）は毎回作る一時フォルダ。試験が終わったら必ず止めて消す
//   ・本番（n-cho-1-tan-online.pages.dev）には何も送らない（BASE は 127.0.0.1 だけ）
//   ・core/.dev.vars（運営者用の本物の合言葉）は読まない：一時フォルダに設定を写し、試験用の合言葉だけの .dev.vars を置く
//   ・ストレージへの書き込みの回数は、wrangler dev の観測の口（/cdn-cgi/local/explorer/.../observability）から数える
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ONLINE = path.resolve(HERE, "../..");
const CORE = path.join(ONLINE, "core");
const WRANGLER = path.join(ONLINE, "node_modules/.bin/wrangler");

export const PORT = Number(process.env.IT_PORT) || 8791;
export const BASE = "http://127.0.0.1:" + PORT;
export const WSB = "ws://127.0.0.1:" + PORT;
export const ADMIN_TOKEN = "integration-test-admin-token";
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// core/wrangler.test.jsonc の TEST_TIMING（試験の待ち時間はこれに合わせる）
function readConfig() {
  const text = fs.readFileSync(path.join(CORE, "wrangler.test.jsonc"), "utf8");
  return JSON.parse(text.split("\n").filter(l => !/^\s*\/\//.test(l)).join("\n"));
}
export const CONFIG = readConfig();
export const TIMING = JSON.parse(CONFIG.vars.TEST_TIMING);

async function up() {
  try { const r = await fetch(BASE + "/api/health"); return r.status === 200; } catch (e) { return false; }
}

function spawnWrangler(dir, log) {
  return spawn(WRANGLER, ["dev", "-c", path.join(dir, "wrangler.jsonc"), "--port", String(PORT), "--ip", "127.0.0.1",
    "--persist-to", path.join(dir, "state"), "--show-interactive-dev-session=false"], {
    cwd: dir,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, WRANGLER_SEND_METRICS: "false", CI: "1" },
    stdio: ["ignore", log, log],
    detached: true // プロセスの組ごと止められるように
  });
}

async function waitUp(server) {
  for (let i = 0; i < 160; i++) { if (await up()) return; await sleep(250); }
  throw new Error("wrangler dev が立ち上がりません:\n" + server.log().slice(-2000));
}

// timing：この試験だけ TEST_TIMING の一部を変える（例：再起動の試験は段階を長くする）
export async function startServer({ timing } = {}) {
  if (await up()) throw new Error("ポート " + PORT + " で別のサーバーが動いています。止めてから試験してください");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "n1tan-it-"));
  const cfg = { ...CONFIG, main: path.join(CORE, "src/index.js") };
  if (timing) cfg.vars = { ...cfg.vars, TEST_TIMING: JSON.stringify({ ...TIMING, ...timing }) };
  fs.writeFileSync(path.join(dir, "wrangler.jsonc"), JSON.stringify(cfg, null, 2));
  fs.writeFileSync(path.join(dir, ".dev.vars"), "ADMIN_TOKEN=" + ADMIN_TOKEN + "\n");
  const logPath = path.join(dir, "wrangler.log");
  const log = fs.openSync(logPath, "w");
  const server = {
    dir,
    logPath,
    child: spawnWrangler(dir, log),
    log: () => fs.readFileSync(logPath, "utf8").replace(/\x1b\[[0-9;]*m/g, ""),
    // プロセスの組を止め、ポートが空くまで待つ
    async kill() {
      try { process.kill(-server.child.pid, "SIGTERM"); } catch (e) { /* もう止まっている */ }
      for (let i = 0; i < 100 && (await up()); i++) await sleep(100);
      await sleep(300);
      try { process.kill(-server.child.pid, "SIGKILL"); } catch (e) { /* noop */ }
    },
    // 再起動（保存先はそのまま）：⑪ 対戦の途中で落ちても戻ること
    async restart() {
      await server.kill();
      server.child = spawnWrangler(dir, log);
      await waitUp(server);
    },
    // 設定の vars を書き換える（wrangler dev が読み直す。つながっている WebSocket はすべて切れる）
    setVars(vars) {
      const file = path.join(dir, "wrangler.jsonc");
      const c = JSON.parse(fs.readFileSync(file, "utf8"));
      c.vars = { ...c.vars, ...vars };
      fs.writeFileSync(file, JSON.stringify(c, null, 2));
    },
    // 止めて、一時フォルダごと消す
    async cleanup() {
      await server.kill();
      try { fs.closeSync(log); } catch (e) { /* noop */ }
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
  try { await waitUp(server); } catch (e) { await server.cleanup(); throw e; }
  return server;
}

// --- HTTP ----------------------------------------------------------------------------
export async function api(pathname, init = {}) {
  const r = await fetch(BASE + pathname, init);
  let body = null;
  const text = await r.text();
  try { body = JSON.parse(text); } catch (e) { body = text; }
  return { status: r.status, body, headers: r.headers };
}

export async function newRoom() {
  const r = await api("/api/rooms", { method: "POST" });
  if (r.status !== 200) throw new Error("部屋を作れません: " + r.status + " " + JSON.stringify(r.body));
  return r.body.code;
}

// --- WebSocket ---------------------------------------------------------------------------
// つないで、届いたものを全部ためる
export function connect(pathname, label = "") {
  const ws = new WebSocket(WSB + pathname);
  const c = { ws, label, msgs: [], states: [], errors: [], closed: null, opened: false, token: null, pid: null, code: null };
  c.open = new Promise(res => {
    ws.onopen = () => { c.opened = true; res(c); };
    ws.onerror = () => { if (!c.opened) res(c); };
  });
  c.closedP = new Promise(res => {
    ws.onclose = ev => { c.closed = { code: ev.code, reason: ev.reason, at: Date.now() }; res(c.closed); };
  });
  ws.onmessage = ev => {
    let m;
    try { m = JSON.parse(ev.data); } catch (e) { m = { raw: ev.data }; }
    c.msgs.push(m);
    if (m.type === "state") c.states.push(m);
    if (m.type === "error") c.errors.push(m);
    if (m.type === "joined") { c.token = m.token; c.pid = m.pid; c.code = m.code; }
  };
  c.send = o => ws.send(typeof o === "string" ? o : JSON.stringify(o));
  c.last = () => c.states[c.states.length - 1];
  c.waitFor = async (pred, ms = 8000, what = "") => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const s = c.last();
      if (s && pred(s)) return s;
      if (c.closed) break;
      await sleep(15);
    }
    const s = c.last();
    throw new Error(`${label} waitFor(${what}) timeout; last status=${s && s.status} closed=${JSON.stringify(c.closed)}`);
  };
  c.waitMsg = async (pred, ms = 8000, what = "") => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const m = c.msgs.find(pred);
      if (m) return m;
      if (c.closed) break;
      await sleep(15);
    }
    throw new Error(`${label} waitMsg(${what}) timeout; msgs=${JSON.stringify(c.msgs.map(m => m.type))} closed=${JSON.stringify(c.closed)}`);
  };
  // 閉じるのを待つ（手元の wrangler dev では、サーバーが閉じてから node 側に届くまで最大10秒ほどかかる）
  c.waitClose = async (ms = 20000) => {
    const r = await Promise.race([c.closedP, sleep(ms).then(() => null)]);
    if (!r) throw new Error(label + " waitClose timeout");
    return r;
  };
  c.close = () => { try { ws.close(); } catch (e) { /* noop */ } };
  return c;
}

// 部屋につないで hello を送り、state が届くまで待つ
export async function join(code, { name = "x", token, label } = {}) {
  const c = connect(`/api/rooms/${code}/ws`, label || name);
  await c.open;
  if (!c.opened) throw new Error((label || name) + ": つなげません");
  c.send(token ? { type: "hello", token, name } : { type: "hello", name });
  await c.waitMsg(m => m.type === "joined" || m.type === "error", 8000, "joined");
  if (c.pid) await c.waitFor(() => true, 8000, "first state");
  return c;
}

export async function match(name) {
  const c = connect("/api/match", name);
  await c.open;
  c.send({ type: "hello", name });
  return c;
}

// --- 書き込みの回数（wrangler dev の観測の口） -----------------------------------------------
const OBS = BASE + "/cdn-cgi/local/explorer/api/local/observability/";
export async function obsClear() {
  await fetch(OBS + "clear", { method: "POST" });
}
export async function obsCount() {
  const r = await fetch(OBS + "query", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sql: "SELECT name, count(*) AS n FROM spans GROUP BY name ORDER BY n DESC" })
  });
  const j = await r.json();
  const out = {};
  for (const [name, n] of (j.result && j.result.rows) || []) out[name] = n;
  return out;
}
// 行の書き込みになる操作の回数
export function writes(c) {
  return (c.durable_object_storage_put || 0) + (c.durable_object_storage_setAlarm || 0) +
    (c.durable_object_storage_deleteAll || 0) + (c.durable_object_storage_delete || 0) +
    (c.durable_object_storage_deleteAlarm || 0);
}

// 試験で例外が出ていないか（wrangler の記録から）
export function uncaught(server, since = 0) {
  const text = server.log().slice(since);
  return Array.from(text.matchAll(/(Uncaught [^\n]*|処理を取り消しました[^\n]*|viewFor で例外[^\n]*|組み分けで例外[^\n]*)/g), m => m[1]);
}
