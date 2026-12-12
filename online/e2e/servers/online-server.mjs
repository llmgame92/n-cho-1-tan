// オンライン版の試験用サーバー。core を wrangler dev（wrangler.e2e.jsonc：wrangler.dev.jsonc と同じく画面の site/public も同じ Worker から配り、IP ごとの回数の上限だけ大きくしたもの）で起動する。
// playwright.config.js の webServer から起動され、試験が終わると SIGTERM で止められる。
// Durable Objects の保存先は毎回新しい一時フォルダにし、止まったときに消す（前回の部屋や受付箱を持ち越さない）。
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { E2E_ADMIN_TOKEN, ONLINE_PORT } from "../support/urls.js";

const onlineDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const persistTo = mkdtempSync(join(tmpdir(), "n1tan-e2e-state-"));
const wrangler = join(onlineDir, "node_modules", ".bin", process.platform === "win32" ? "wrangler.cmd" : "wrangler");

const child = spawn(wrangler, [
  "dev", "-c", "wrangler.e2e.jsonc",
  "--ip", "127.0.0.1", "--port", String(ONLINE_PORT),
  "--persist-to", persistTo,
  "--var", "ADMIN_TOKEN:" + E2E_ADMIN_TOKEN,
  "--log-level", "warn"
], {
  cwd: join(onlineDir, "core"),
  stdio: "inherit",
  env: { ...process.env, WRANGLER_SEND_METRICS: "false" }
});

let stopping = false;
function stop(signal) {
  if (stopping) return;
  stopping = true;
  child.kill(signal);
  // wrangler が止まらないときの保険
  setTimeout(() => { try { child.kill("SIGKILL"); } catch (e) { /* noop */ } }, 4000).unref();
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => stop(sig));

child.on("exit", (code, signal) => {
  try { rmSync(persistTo, { recursive: true, force: true }); } catch (e) { /* noop */ }
  process.exit(stopping ? 0 : (code ?? (signal ? 1 : 0)));
});
